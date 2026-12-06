export type BBox = [number, number, number, number];

export interface MattedAsset {
  src: string;
  width: number;
  height: number;
  box: BBox;
}

export type MatteMode = 'white' | 'studio' | 'none';

/**
 * Loads an image and removes either a pure white (#FFFFFF) or smooth warm-beige
 * studio backdrop into true alpha transparency, returning an object URL and the
 * tight subject bounding box [x0, y0, x1, y1].
 */
export async function processStudioCutout(
  url: string,
  fallbackBox: BBox,
  mode: MatteMode = 'white'
): Promise<MattedAsset> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    el.src = url;
  });

  const w = img.naturalWidth || 1050;
  const h = img.naturalHeight || 1400;

  if (mode === 'none') {
    return { src: url, width: w, height: h, box: fallbackBox };
  }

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

    const bgMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    // Sample corner background color
    const samplePixel = (x: number, y: number) => {
      const p = (y * w + x) * 4;
      return [data[p], data[p + 1], data[p + 2]];
    };
    const cTL = samplePixel(4, 4);
    const cTR = samplePixel(w - 5, 4);
    const avgTopR = (cTL[0] + cTR[0]) / 2;
    const avgTopG = (cTL[1] + cTR[1]) / 2;
    const avgTopB = (cTL[2] + cTR[2]) / 2;

    const isActuallyWhite =
      mode === 'white' ||
      ((avgTopR + avgTopG + avgTopB) / 3 > 228 &&
        Math.max(avgTopR, avgTopG, avgTopB) - Math.min(avgTopR, avgTopG, avgTopB) < 16);

    if (isActuallyWhite) {
      const isNeutralWhite = (idx: number, minLum: number, maxChroma: number) => {
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
        const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
        return (r + g + b) / 3 >= minLum && mx - mn <= maxChroma;
      };

      const seedWhite = (idx: number) => {
        if (bgMask[idx] === 0 && isNeutralWhite(idx, 212, 16)) {
          bgMask[idx] = 1;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < w; x++) {
        seedWhite(x);
        seedWhite((h - 1) * w + x);
      }
      for (let y = 1; y < h - 1; y++) {
        seedWhite(y * w);
        seedWhite(y * w + (w - 1));
      }

      while (head < tail) {
        const curr = queue[head++];
        const x = curr % w;
        const y = (curr - x) / w;

        if (x > 0 && bgMask[curr - 1] === 0 && isNeutralWhite(curr - 1, 224, 15)) {
          bgMask[curr - 1] = 1;
          queue[tail++] = curr - 1;
        }
        if (x < w - 1 && bgMask[curr + 1] === 0 && isNeutralWhite(curr + 1, 224, 15)) {
          bgMask[curr + 1] = 1;
          queue[tail++] = curr + 1;
        }
        if (y > 0 && bgMask[curr - w] === 0 && isNeutralWhite(curr - w, 224, 15)) {
          bgMask[curr - w] = 1;
          queue[tail++] = curr - w;
        }
        if (y < h - 1 && bgMask[curr + w] === 0 && isNeutralWhite(curr + w, 224, 15)) {
          bgMask[curr + w] = 1;
          queue[tail++] = curr + w;
        }
      }

      const floorStartY = Math.floor(h * 0.88);
      for (let y = floorStartY; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x;
          if (bgMask[idx] === 0 && isNeutralWhite(idx, 214, 10)) {
            const hasBgNeighbor =
              (x > 0 && bgMask[idx - 1] === 1) ||
              (x < w - 1 && bgMask[idx + 1] === 1) ||
              (y > 0 && bgMask[idx - w] === 1);
            if (hasBgNeighbor) bgMask[idx] = 1;
          }
        }
      }
    } else {
      // Adaptive gradient-aware studio backdrop removal (warm tan/beige studio cyclorama)
      const seedRowR = new Float32Array(h);
      const seedRowG = new Float32Array(h);
      const seedRowB = new Float32Array(h);
      for (let y = 0; y < h; y++) {
        const pL = (y * w + 2) * 4;
        const pR = (y * w + (w - 3)) * 4;
        seedRowR[y] = (data[pL] + data[pR]) / 2;
        seedRowG[y] = (data[pL + 1] + data[pR + 1]) / 2;
        seedRowB[y] = (data[pL + 2] + data[pR + 2]) / 2;
      }

      const canFloodStudio = (currIdx: number, nextIdx: number, ny: number) => {
        const pc = currIdx * 4;
        const pn = nextIdx * 4;
        const stepDiff =
          Math.abs(data[pn] - data[pc]) +
          Math.abs(data[pn + 1] - data[pc + 1]) +
          Math.abs(data[pn + 2] - data[pc + 2]);
        if (stepDiff > 16) return false;

        const r = data[pn];
        const g = data[pn + 1];
        const b = data[pn + 2];
        // Stay within smooth warm studio envelope for that horizontal band
        const rowDiff =
          Math.abs(r - seedRowR[ny]) +
          Math.abs(g - seedRowG[ny]) +
          Math.abs(b - seedRowB[ny]);
        const lum = (r + g + b) / 3;
        return rowDiff <= 68 && lum >= 130 && r >= g && g >= b - 4;
      };

      const seedEdge = (idx: number) => {
        if (bgMask[idx] === 0) {
          bgMask[idx] = 1;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < w; x++) {
        seedEdge(x);
        seedEdge((h - 1) * w + x);
      }
      for (let y = 1; y < h - 1; y++) {
        seedEdge(y * w);
        seedEdge(y * w + (w - 1));
      }

      while (head < tail) {
        const curr = queue[head++];
        const x = curr % w;
        const y = (curr - x) / w;

        if (x > 0 && bgMask[curr - 1] === 0 && canFloodStudio(curr, curr - 1, y)) {
          bgMask[curr - 1] = 1;
          queue[tail++] = curr - 1;
        }
        if (x < w - 1 && bgMask[curr + 1] === 0 && canFloodStudio(curr, curr + 1, y)) {
          bgMask[curr + 1] = 1;
          queue[tail++] = curr + 1;
        }
        if (y > 0 && bgMask[curr - w] === 0 && canFloodStudio(curr, curr - w, y - 1)) {
          bgMask[curr - w] = 1;
          queue[tail++] = curr - w;
        }
        if (y < h - 1 && bgMask[curr + w] === 0 && canFloodStudio(curr, curr + w, y + 1)) {
          bgMask[curr + w] = 1;
          queue[tail++] = curr + w;
        }
      }
    }

    // Apply alpha + soft anti-aliased silhouette edge + compute tight bounding box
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

        const onEdge =
          (x > 0 && bgMask[idx - 1] === 1) ||
          (x < w - 1 && bgMask[idx + 1] === 1) ||
          (y > 0 && bgMask[idx - w] === 1) ||
          (y < h - 1 && bgMask[idx + w] === 1);

        if (onEdge) {
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          if (isActuallyWhite) {
            const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
            const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
            const lum = (r + g + b) / 3;
            if (mx - mn < 24 && lum > 195) {
              data[p + 3] = Math.max(0, Math.min(255, Math.round(((244 - lum) / 48) * 255)));
            }
          } else {
            data[p + 3] = 190;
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
