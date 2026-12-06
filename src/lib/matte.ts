export type BBox = [number, number, number, number];

export interface MattedAsset {
  src: string;
  width: number;
  height: number;
  box: BBox;
}

/**
 * Loads an image and converts its uniform light studio background into true alpha
 * transparency via border-connected flood fill + boundary feathering, returning
 * an object URL and the exact tight subject bounding box [x0, y0, x1, y1].
 */
export async function processStudioCutout(url: string, fallbackBox: BBox): Promise<MattedAsset> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    el.src = url;
  });

  const w = img.naturalWidth || 1050;
  const h = img.naturalHeight || 1400;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { src: url, width: w, height: h, box: fallbackBox };
    }

    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const total = w * h;

    // 0 = unvisited/foreground, 1 = transparent background
    const bgMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isNeutralWhite = (idx: number, minLum: number, maxChroma: number) => {
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
      const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
      const chroma = mx - mn;
      const lum = (r + g + b) / 3;
      return lum >= minLum && chroma <= maxChroma;
    };

    const seed = (idx: number) => {
      if (bgMask[idx] === 0 && isNeutralWhite(idx, 212, 16)) {
        bgMask[idx] = 1;
        queue[tail++] = idx;
      }
    };

    // Seed all 4 edges
    for (let x = 0; x < w; x++) {
      seed(x);
      seed((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y++) {
      seed(y * w);
      seed(y * w + (w - 1));
    }

    // Border-connected BFS flood fill
    while (head < tail) {
      const curr = queue[head++];
      const x = curr % w;
      const y = (curr - x) / w;

      if (x > 0) {
        const n = curr - 1;
        if (bgMask[n] === 0 && isNeutralWhite(n, 224, 15)) {
          bgMask[n] = 1;
          queue[tail++] = n;
        }
      }
      if (x < w - 1) {
        const n = curr + 1;
        if (bgMask[n] === 0 && isNeutralWhite(n, 224, 15)) {
          bgMask[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = curr - w;
        if (bgMask[n] === 0 && isNeutralWhite(n, 224, 15)) {
          bgMask[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y < h - 1) {
        const n = curr + w;
        if (bgMask[n] === 0 && isNeutralWhite(n, 224, 15)) {
          bgMask[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    // Also clear subtle studio floor shadow pixels below 88% height that touch bg
    const floorStartY = Math.floor(h * 0.88);
    for (let y = floorStartY; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (bgMask[idx] === 0 && isNeutralWhite(idx, 214, 10)) {
          const hasBgNeighbor =
            (x > 0 && bgMask[idx - 1] === 1) ||
            (x < w - 1 && bgMask[idx + 1] === 1) ||
            (y > 0 && bgMask[idx - w] === 1);
          if (hasBgNeighbor) {
            bgMask[idx] = 1;
          }
        }
      }
    }

    // Apply alpha + soft 1px anti-aliased edge ramp & compute tight bbox
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (bgMask[idx] === 1) {
          data[p + 3] = 0;
          continue;
        }

        // Check if on silhouette boundary (adjacent to bgMask === 1)
        const onEdge =
          (x > 0 && bgMask[idx - 1] === 1) ||
          (x < w - 1 && bgMask[idx + 1] === 1) ||
          (y > 0 && bgMask[idx - w] === 1) ||
          (y < h - 1 && bgMask[idx + w] === 1);

        if (onEdge) {
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
          const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
          const chroma = mx - mn;
          const lum = (r + g + b) / 3;
          if (chroma < 24 && lum > 195) {
            const alpha = Math.max(0, Math.min(255, Math.round(((244 - lum) / 48) * 255)));
            data[p + 3] = alpha;
          }
        }

        if (data[p + 3] > 36) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    const box: BBox =
      maxX > minX && maxY > minY
        ? [minX / w, minY / h, maxX / w, maxY / h]
        : fallbackBox;

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) {
      return { src: url, width: w, height: h, box };
    }
    const objectUrl = URL.createObjectURL(blob);
    return { src: objectUrl, width: w, height: h, box };
  } catch {
    return { src: url, width: w, height: h, box: fallbackBox };
  }
}
