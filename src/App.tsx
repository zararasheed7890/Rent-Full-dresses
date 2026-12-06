import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DRESS_NAME, POSES } from './data/looks';
import { processStudioCutout, type BBox, type MattedAsset } from './lib/matte';

interface AssetState {
  src: string;
  width: number;
  height: number;
  box: BBox;
}

interface FigGeom {
  imgW: number;
  imgH: number;
  imgLeft: number;
  imgTop: number;
  subjW: number;
  subjH: number;
  subjLeft: number;
  subjTop: number;
  feetX: number;
  feetY: number;
}

const EASE = 'cubic-bezier(0.77, 0, 0.18, 1)';
const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EXIT = 'cubic-bezier(0.7, 0, 0.84, 0)';
const TRANSITION_MS = 1150;

function computeFigureGeometry(
  vw: number,
  vh: number,
  natW: number,
  natH: number,
  box: BBox
): FigGeom {
  const isPhone = vw < 640;
  const [x0, y0, x1, y1] = box;
  const boxHFrac = Math.max(0.15, y1 - y0);
  const boxWFrac = Math.max(0.1, x1 - x0);
  const ratio = natW / natH;

  let subjH = vh * (isPhone ? 0.6 : 0.8);
  let imgH = subjH / boxHFrac;
  let imgW = imgH * ratio;
  let subjW = imgW * boxWFrac;

  const maxSubjW = vw * (isPhone ? 0.62 : 0.5);
  if (subjW > maxSubjW) {
    const scale = maxSubjW / subjW;
    imgH *= scale;
    imgW *= scale;
    subjH *= scale;
    subjW *= scale;
  }

  const feetY = vh * (isPhone ? 0.78 : 0.905);
  const imgTop = feetY - y1 * imgH;
  const centerXFrac = (x0 + x1) / 2;
  const feetX = vw * 0.5;
  const imgLeft = feetX - centerXFrac * imgW;

  return {
    imgW,
    imgH,
    imgLeft,
    imgTop,
    subjW,
    subjH,
    subjLeft: imgLeft + x0 * imgW,
    subjTop: imgTop + y0 * imgH,
    feetX,
    feetY,
  };
}

export default function App() {
  const isRec = useMemo(
    () => typeof window !== 'undefined' && window.location.search.includes('rec'),
    []
  );

  // Preloaded & matted pose assets
  const [assets, setAssets] = useState<Record<number, AssetState>>(() => {
    const initial: Record<number, AssetState> = {};
    POSES.forEach((pose, i) => {
      initial[i] = {
        src: pose.rawImg,
        width: 1050,
        height: 1400,
        box: pose.fallbackBox,
      };
    });
    return initial;
  });

  // Viewport size
  const [vp, setVp] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1440,
    vh: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  // Intro & loader state
  const [loaderPct, setLoaderPct] = useState(0);
  const [loaderWiping, setLoaderWiping] = useState(isRec);
  const [loaderDone, setLoaderDone] = useState(isRec);
  const [introStarted, setIntroStarted] = useState(isRec);

  // Slide state
  const [currIdx, setCurrIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Index overlay & fullscreen
  const [indexOpen, setIndexOpen] = useState(false);
  const [isFs, setIsFs] = useState(false);
  const fsSpanRef = useRef<HTMLSpanElement | null>(null);

  // Hold-to-zoom lens
  const [lens, setLens] = useState<{
    active: boolean;
    x: number;
    y: number;
  }>({ active: false, x: 0, y: 0 });

  // Custom cursor refs
  const cursorDotRef = useRef<HTMLDivElement | null>(null);
  const cursorLabelRef = useRef<HTMLDivElement | null>(null);
  const cursorLabelTextRef = useRef<string>('');
  const cursorStateRef = useRef({
    x: -100,
    y: -100,
    tx: -100,
    ty: -100,
    hover: false,
    down: false,
    label: '',
  });

  // Parallax & drag refs
  const pointerNormRef = useRef({ tx: 0, ty: 0, sx: 0, sy: 0 });
  const dragRef = useRef({
    active: false,
    dragging: false,
    startX: 0,
    startY: 0,
    dx: 0,
    pointerId: -1,
    holdTimer: null as number | null,
    springing: false,
  });
  const activeFigInRef = useRef<HTMLDivElement | null>(null);
  const wordmarkWrapRef = useRef<HTMLDivElement | null>(null);
  const wordmarkRef = useRef<HTMLHeadingElement | null>(null);

  // Layer & transition refs
  const currLayerRef = useRef<HTMLDivElement | null>(null);
  const prevLayerRef = useRef<HTMLDivElement | null>(null);
  const currFigRef = useRef<HTMLDivElement | null>(null);
  const prevFigRef = useRef<HTMLDivElement | null>(null);
  const seamRef = useRef<HTMLDivElement | null>(null);

  // Text swap refs
  const infoTitleRef = useRef<HTMLSpanElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);

  // Intro refs
  const loaderWordRef = useRef<HTMLDivElement | null>(null);
  const navRefs = useRef<(HTMLElement | null)[]>([]);
  const counterWrapRef = useRef<HTMLDivElement | null>(null);
  const progTrackRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const prevArrowRef = useRef<HTMLButtonElement | null>(null);
  const nextArrowRef = useRef<HTMLButtonElement | null>(null);

  const wheelLockRef = useRef(0);

  // Sync body classes for fs & rec
  useEffect(() => {
    document.body.classList.toggle('rec', isRec);
  }, [isRec]);

  useEffect(() => {
    document.body.classList.toggle('fs', isFs);
  }, [isFs]);

  // Resize listener
  useEffect(() => {
    const onResize = () => setVp({ vw: window.innerWidth, vh: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Preload & alpha-matte all 5 pose images + run intro
  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    const runReveal = () => {
      if (cancelled) return;
      setIntroStarted(true);

      if (currLayerRef.current && currFigRef.current) {
        currLayerRef.current.animate(
          [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
          { duration: 1500, easing: EASE, fill: 'both' }
        );
        currFigRef.current.animate(
          [
            { transform: 'translateY(14vh) scale(1.08)' },
            { transform: 'translateY(0) scale(1)' },
          ],
          { duration: 1500, easing: EASE, fill: 'both' }
        );
      }

      if (wordmarkRef.current) {
        const inners = wordmarkRef.current.querySelectorAll<HTMLElement>('.ch > i');
        inners.forEach((el, idx) => {
          el.animate(
            [{ transform: 'translateY(108%)' }, { transform: 'translateY(0)' }],
            { duration: 950, delay: idx * 30, easing: OUT, fill: 'both' }
          );
        });
      }

      navRefs.current.forEach((el, idx) => {
        if (!el) return;
        el.animate(
          [{ transform: 'translateY(-120%)' }, { transform: 'translateY(0)' }],
          { duration: 780, delay: idx * 50, easing: OUT, fill: 'both' }
        );
      });

      if (infoTitleRef.current) {
        infoTitleRef.current.animate(
          [{ transform: 'translateY(115%)' }, { transform: 'translateY(0)' }],
          { duration: 850, delay: 140, easing: OUT, fill: 'both' }
        );
      }

      if (markRef.current) {
        markRef.current.animate(
          [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
          { duration: 900, delay: 240, easing: EASE, fill: 'both' }
        );
      }
      if (progTrackRef.current) {
        progTrackRef.current.animate(
          [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
          { duration: 900, delay: 200, easing: EASE, fill: 'both' }
        );
      }
      if (hintRef.current) {
        hintRef.current.animate(
          [
            { clipPath: 'inset(100% 0 0 0)', opacity: 0 },
            { clipPath: 'inset(0 0 0 0)', opacity: 1 },
          ],
          { duration: 850, delay: 300, easing: OUT, fill: 'both' }
        );
      }
      [prevArrowRef.current, nextArrowRef.current].forEach((el) => {
        if (!el) return;
        el.animate(
          [
            { opacity: 0, transform: 'translateY(-50%) scale(0.8)' },
            { opacity: 1, transform: 'translateY(-50%) scale(1)' },
          ],
          { duration: 750, delay: 320, easing: OUT, fill: 'both' }
        );
      });
    };

    const loadAll = async () => {
      const results = await Promise.all(
        POSES.map((pose, idx) =>
          processStudioCutout(pose.rawImg, pose.fallbackBox).then((res) => ({
            idx,
            res,
          }))
        )
      );
      if (cancelled) return;

      const map: Record<number, AssetState> = {};
      results.forEach(({ idx, res }: { idx: number; res: MattedAsset }) => {
        if (res.src.startsWith('blob:')) objectUrls.push(res.src);
        map[idx] = res;
      });
      setAssets(map);
    };

    if (isRec) {
      loadAll().then(runReveal);
      return () => {
        cancelled = true;
        objectUrls.forEach((u) => URL.revokeObjectURL(u));
      };
    }

    if (loaderWordRef.current) {
      const chs = loaderWordRef.current.querySelectorAll<HTMLElement>('.loader-ch > i');
      chs.forEach((el, idx) => {
        el.animate(
          [{ transform: 'translateY(115%)' }, { transform: 'translateY(0)' }],
          { duration: 760, delay: idx * 38, easing: OUT, fill: 'both' }
        );
      });
    }

    const counterPromise = new Promise<void>((resolve) => {
      const start = performance.now();
      const dur = 1100;
      const step = (now: number) => {
        if (cancelled) return;
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        setLoaderPct(Math.round(eased * 100));
        if (p < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });

    Promise.all([loadAll(), counterPromise]).then(() => {
      if (cancelled) return;
      if (loaderWordRef.current) {
        const chs = loaderWordRef.current.querySelectorAll<HTMLElement>('.loader-ch > i');
        chs.forEach((el, idx) => {
          el.animate(
            [{ transform: 'translateY(0)' }, { transform: 'translateY(-115%)' }],
            { duration: 480, delay: idx * 22, easing: EXIT, fill: 'both' }
          );
        });
      }
      window.setTimeout(() => {
        if (cancelled) return;
        setLoaderWiping(true);
        window.setTimeout(() => {
          if (!cancelled) runReveal();
        }, 450);
        window.setTimeout(() => {
          if (!cancelled) setLoaderDone(true);
        }, 1050);
      }, 360);
    });

    return () => {
      cancelled = true;
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [isRec]);

  // Fit background wordmark to 94% (or 125% in fullscreen) with NO font-size transition
  const fitWordmark = useCallback(() => {
    const el = wordmarkRef.current;
    if (!el) return;
    const baseSize = Math.max(120, Math.min(420, vp.vw * 0.21));
    el.style.fontSize = `${baseSize}px`;
    const maxW = vp.vw * (isFs ? 1.25 : 0.94);
    const measured = el.scrollWidth;
    if (measured > maxW && measured > 0) {
      el.style.fontSize = `${Math.floor(baseSize * (maxW / measured))}px`;
    }
  }, [vp.vw, isFs]);

  useEffect(() => {
    fitWordmark();
  }, [fitWordmark]);

  // Slide transition go(nextIdx, explicitDir)
  const go = useCallback(
    (targetIdx: number, explicitDir?: 1 | -1) => {
      if (isBusy) return;
      const total = POSES.length;
      const next = ((targetIdx % total) + total) % total;
      if (next === currIdx) return;

      const dir: 1 | -1 = explicitDir ?? (next > currIdx ? 1 : -1);

      setIsBusy(true);
      setPrevIdx(currIdx);
      setCurrIdx(next);

      // Subtle rolling wave on background wordmark letters
      if (wordmarkRef.current) {
        const chars = wordmarkRef.current.querySelectorAll<HTMLElement>('.ch > i');
        chars.forEach((el, idx) => {
          el.animate(
            [
              { transform: 'translateY(0)' },
              { transform: `translateY(${dir === 1 ? -105 : 105}%)` },
            ],
            { duration: 480, delay: idx * 12, easing: EXIT, fill: 'both' }
          ).onfinish = () => {
            el.animate(
              [
                { transform: `translateY(${dir === 1 ? 105 : -105}%)` },
                { transform: 'translateY(0)' },
              ],
              { duration: 820, delay: idx * 16, easing: OUT, fill: 'both' }
            );
          };
        });
      }

      // Bottom-right pose mark wipe
      if (markRef.current) {
        markRef.current.animate(
          [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }],
          { duration: 450, easing: EXIT, fill: 'both' }
        ).onfinish = () => {
          if (markRef.current) {
            markRef.current.animate(
              [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
              { duration: 650, easing: OUT, fill: 'both' }
            );
          }
        };
      }

      requestAnimationFrame(() => {
        if (currLayerRef.current) {
          const fromClip = dir === 1 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
          currLayerRef.current.animate(
            [{ clipPath: fromClip }, { clipPath: 'inset(0 0 0 0)' }],
            { duration: TRANSITION_MS, easing: EASE, fill: 'both' }
          );
        }
        if (prevLayerRef.current) {
          const toClip = dir === 1 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
          prevLayerRef.current.animate(
            [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: toClip }],
            { duration: TRANSITION_MS, easing: EASE, fill: 'both' }
          );
        }
        if (currFigRef.current) {
          currFigRef.current.animate(
            [
              {
                transform: `translateX(${dir * 16}vw) scale(1.06)`,
                filter: 'blur(6px)',
              },
              { transform: 'translateX(0) scale(1)', filter: 'blur(0px)' },
            ],
            { duration: TRANSITION_MS + 150, easing: EASE, fill: 'both' }
          );
        }
        if (prevFigRef.current) {
          prevFigRef.current.animate(
            [
              { transform: 'translateX(0) scale(1)', filter: 'blur(0px)' },
              {
                transform: `translateX(${-dir * 22}vw) scale(0.94)`,
                filter: 'blur(4px)',
              },
            ],
            { duration: TRANSITION_MS, easing: EASE, fill: 'both' }
          );
        }
        if (seamRef.current) {
          const startX = dir === 1 ? '100vw' : '0vw';
          const endX = dir === 1 ? '0vw' : '100vw';
          seamRef.current.animate(
            [
              { transform: `translateX(${startX})` },
              { transform: `translateX(${endX})` },
            ],
            { duration: TRANSITION_MS, easing: EASE, fill: 'both' }
          );
        }
      });

      window.setTimeout(() => {
        setPrevIdx(null);
        setIsBusy(false);
        currLayerRef.current?.getAnimations().forEach((a) => a.cancel());
        currFigRef.current?.getAnimations().forEach((a) => a.cancel());
      }, TRANSITION_MS + 170);
    },
    [currIdx, isBusy]
  );

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    setIsFs((prev) => {
      const next = !prev;
      if (fsSpanRef.current) {
        fsSpanRef.current.animate(
          [{ transform: 'translateY(0)' }, { transform: 'translateY(-110%)' }],
          { duration: 220, easing: EXIT, fill: 'forwards' }
        ).onfinish = () => {
          if (fsSpanRef.current) {
            fsSpanRef.current.animate(
              [{ transform: 'translateY(110%)' }, { transform: 'translateY(0)' }],
              { duration: 420, easing: OUT, fill: 'forwards' }
            );
          }
        };
      }
      return next;
    });
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIndexOpen(false);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(currIdx + 1, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(currIdx - 1, -1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currIdx, go, toggleFullscreen]);

  // Wheel navigation
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (indexOpen) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) <= 18) return;
      const now = Date.now();
      if (now < wheelLockRef.current) return;
      wheelLockRef.current = now + 1300;
      if (delta > 0) go(currIdx + 1, 1);
      else go(currIdx - 1, -1);
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, [currIdx, go, indexOpen]);

  // Parallax + custom cursor rAF loop
  useEffect(() => {
    let rafId = 0;

    const onMouseMove = (e: MouseEvent) => {
      pointerNormRef.current.tx = e.clientX / window.innerWidth - 0.5;
      pointerNormRef.current.ty = e.clientY / window.innerHeight - 0.5;

      const cs = cursorStateRef.current;
      cs.tx = e.clientX;
      cs.ty = e.clientY;

      if (dragRef.current.dragging) {
        const dx = dragRef.current.dx;
        cs.label = dx < 0 ? 'Next →' : '← Prev';
        cs.hover = false;
      } else {
        const target = e.target as HTMLElement | null;
        const labelEl = target?.closest<HTMLElement>('[data-cursor]');
        const interactiveEl = target?.closest<HTMLElement>(
          'button, a, [data-interactive]'
        );
        cs.hover = Boolean(interactiveEl);
        cs.label = labelEl?.dataset.cursor || '';
      }
    };

    const onMouseDown = () => {
      cursorStateRef.current.down = true;
    };
    const onMouseUp = () => {
      cursorStateRef.current.down = false;
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mousedown', onMouseDown, { passive: true });
    window.addEventListener('mouseup', onMouseUp, { passive: true });

    const tick = () => {
      const p = pointerNormRef.current;
      p.sx += (p.tx - p.sx) * 0.06;
      p.sy += (p.ty - p.sy) * 0.06;

      if (activeFigInRef.current && !dragRef.current.springing) {
        const dragDx = dragRef.current.dragging ? dragRef.current.dx : 0;
        const tx = p.sx * -18 + dragDx * 0.35;
        const ty = p.sy * -10;
        const ry = p.sx * 4;
        const rz = dragDx * 0.004;
        activeFigInRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0) perspective(1400px) rotateY(${ry}deg) rotate(${rz}deg)`;
      }

      if (wordmarkWrapRef.current) {
        const dragDx = dragRef.current.dragging ? dragRef.current.dx : 0;
        const wx = p.sx * 46 + dragDx * -0.08;
        const wy = p.sy * 22;
        wordmarkWrapRef.current.style.transform = `translate(-50%, -50%) translate3d(${wx}px, ${wy}px, 0)`;
      }

      const cs = cursorStateRef.current;
      cs.x += (cs.tx - cs.x) * 0.35;
      cs.y += (cs.ty - cs.y) * 0.35;

      if (cursorDotRef.current) {
        cursorDotRef.current.style.left = `${cs.x}px`;
        cursorDotRef.current.style.top = `${cs.y}px`;
        cursorDotRef.current.classList.toggle('hover', cs.hover);
        cursorDotRef.current.classList.toggle('down', cs.down);
      }

      if (cursorLabelRef.current) {
        const offX = isRec ? 36 : 16;
        const offY = isRec ? 26 : 12;
        cursorLabelRef.current.style.left = `${cs.x + offX}px`;
        cursorLabelRef.current.style.top = `${cs.y + offY}px`;
        cursorLabelRef.current.classList.toggle('visible', Boolean(cs.label));
        if (cs.label && cursorLabelTextRef.current !== cs.label) {
          cursorLabelTextRef.current = cs.label;
          cursorLabelRef.current.textContent = cs.label;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isRec]);

  // Stage pointer handlers (drag & hold-to-zoom)
  const onStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, .index-overlay')) return;
      if (indexOpen) return;

      const d = dragRef.current;
      d.active = true;
      d.dragging = false;
      d.startX = e.clientX;
      d.startY = e.clientY;
      d.dx = 0;
      d.pointerId = e.pointerId;
      d.springing = false;

      if (d.holdTimer) window.clearTimeout(d.holdTimer);

      const hitOnFigure = Boolean(target?.closest('.hit'));
      if (hitOnFigure) {
        const px = e.clientX;
        const py = e.clientY;
        d.holdTimer = window.setTimeout(() => {
          if (d.active && !d.dragging) {
            setLens({ active: true, x: px, y: py });
            cursorStateRef.current.label = 'Zoom';
          }
        }, 200);
      }

      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [indexOpen]
  );

  const onStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d.active) return;

      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const dist = Math.hypot(dx, dy);

      if (lens.active) {
        setLens({ active: true, x: e.clientX, y: e.clientY });
        cursorStateRef.current.label = 'Zoom';
        return;
      }

      if (dist > 6 && d.holdTimer) {
        window.clearTimeout(d.holdTimer);
        d.holdTimer = null;
      }

      if (!d.dragging && Math.abs(dx) > 6) {
        d.dragging = true;
      }

      if (d.dragging) {
        d.dx = dx;
        cursorStateRef.current.label = dx < 0 ? 'Next →' : '← Prev';
      }
    },
    [lens.active]
  );

  const onStagePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (d.holdTimer) {
        window.clearTimeout(d.holdTimer);
        d.holdTimer = null;
      }

      if (lens.active) {
        setLens({ active: false, x: 0, y: 0 });
        cursorStateRef.current.label = '';
      }

      if (!d.active) return;
      d.active = false;

      try {
        e.currentTarget.releasePointerCapture?.(d.pointerId);
      } catch {
        // ignore
      }

      if (d.dragging) {
        const dx = d.dx;
        d.dragging = false;
        d.dx = 0;
        cursorStateRef.current.label = '';

        if (Math.abs(dx) > 70) {
          if (dx < 0) go(currIdx + 1, 1);
          else go(currIdx - 1, -1);
        } else if (activeFigInRef.current) {
          d.springing = true;
          const p = pointerNormRef.current;
          const targetT = `translate3d(${p.sx * -18}px, ${p.sy * -10}px, 0) perspective(1400px) rotateY(${p.sx * 4}deg)`;
          activeFigInRef.current.animate(
            [
              { transform: activeFigInRef.current.style.transform },
              { transform: targetT },
            ],
            { duration: 700, easing: OUT, fill: 'forwards' }
          ).onfinish = () => {
            d.springing = false;
          };
        }
      }
    },
    [lens.active, currIdx, go]
  );

  const currPose = POSES[currIdx];

  const getGeom = useCallback(
    (idx: number) => {
      const asset = assets[idx];
      return computeFigureGeometry(vp.vw, vp.vh, asset.width, asset.height, asset.box);
    },
    [assets, vp.vw, vp.vh]
  );

  // Background wordmark characters: "Mint Green Lace Maxi"
  const wordChars = useMemo(() => {
    return DRESS_NAME.split('').map((ch, i) => ({
      key: `wm-${i}-${ch}`,
      ch: ch === ' ' ? '\u00A0' : ch,
    }));
  }, []);

  // Render a figure layer (no hotspot tabs on the model)
  const renderLayer = (idx: number, isCurrent: boolean) => {
    const pose = POSES[idx];
    const asset = assets[idx];
    const geom = getGeom(idx);
    const shadowW = geom.subjW * 1.25;
    const shadowH = shadowW * 0.16;

    return (
      <div
        key={`layer-${idx}-${isCurrent ? 'curr' : 'prev'}`}
        ref={isCurrent ? currLayerRef : prevLayerRef}
        className="layer"
        style={{ zIndex: isCurrent ? 2 : 1 }}
      >
        <div ref={isCurrent ? currFigRef : prevFigRef} className="fig">
          <div ref={isCurrent ? activeFigInRef : undefined} className="fig-in">
            <div
              className="fig-shadow"
              style={{
                left: `${geom.feetX}px`,
                top: `${geom.feetY}px`,
                width: `${shadowW}px`,
                height: `${shadowH}px`,
              }}
            />

            <img
              src={asset.src}
              alt={`${DRESS_NAME} — ${pose.poseTitle}`}
              referrerPolicy="no-referrer"
              className="fig-img"
              style={{
                left: `${geom.imgLeft}px`,
                top: `${geom.imgTop}px`,
                width: `${geom.imgW}px`,
                height: `${geom.imgH}px`,
              }}
            />

            {isCurrent && (
              <div
                className="hit"
                data-cursor="Hold · Zoom"
                style={{
                  left: `${geom.subjLeft}px`,
                  top: `${geom.subjTop}px`,
                  width: `${geom.subjW}px`,
                  height: `${geom.subjH}px`,
                }}
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  // Counter reel digits
  const digit0 = Number(currPose.num[0]);
  const digit1 = Number(currPose.num[1]);

  // Magnifier lens geometry
  const activeGeom = getGeom(currIdx);
  const activeAsset = assets[currIdx];
  const lensZoom = 2.4;

  return (
    <>
      {/* STAGE */}
      <div
        className="stage"
        data-cursor="Drag"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
      >
        {/* Background giant pale wordmark */}
        <div ref={wordmarkWrapRef} className="wordmark-wrap" aria-hidden="true">
          <h1 ref={wordmarkRef} className="wordmark">
            {wordChars.map((c) => (
              <span key={c.key} className="ch">
                <i
                  style={introStarted ? undefined : { transform: 'translateY(108%)' }}
                >
                  {c.ch}
                </i>
              </span>
            ))}
          </h1>
        </div>

        {/* Dress Pose Layers */}
        <div className="layers-wrap">
          {prevIdx !== null && renderLayer(prevIdx, false)}
          {renderLayer(currIdx, true)}
        </div>

        {/* Transition seam hairline */}
        {prevIdx !== null && (
          <div ref={seamRef} className="seam" aria-hidden="true">
            <span className="seam-label">
              {currPose.num} — {currPose.poseTitle.toUpperCase()}
            </span>
          </div>
        )}

        {/* Minimal Top Navigation: only Libas o Lawn, Pose Index, and Fullscreen */}
        <nav className="nav" aria-label="Primary">
          <div className="brand-box">
            <span className="nav-mask">
              <button
                ref={(el) => {
                  navRefs.current[0] = el;
                }}
                type="button"
                className="brand"
                onClick={() => go(0, currIdx === 0 ? 1 : -1)}
              >
                LIBAS O LAWN
              </button>
            </span>
          </div>

          <div className="nav-tools">
            <span className="nav-mask">
              <button
                ref={(el) => {
                  navRefs.current[1] = el;
                }}
                type="button"
                className="icon-btn"
                aria-label="Open all poses"
                data-cursor="Poses"
                onClick={() => setIndexOpen(true)}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
                  {[1, 5.5, 10].map((cy) =>
                    [1, 5.5, 10].map((cx) => (
                      <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.15" />
                    ))
                  )}
                </svg>
              </button>
            </span>
          </div>

          <span className="nav-mask fs-btn">
            <button
              ref={(el) => {
                navRefs.current[2] = el;
              }}
              type="button"
              className="u-link"
              onClick={toggleFullscreen}
            >
              <span className="cur-code-clip">
                <span ref={fsSpanRef} className="inline-block">
                  {isFs ? 'Exit fullscreen' : 'Fullscreen'}
                </span>
              </span>
            </button>
          </span>
        </nav>

        {/* Top-left Slide Counter */}
        <div ref={counterWrapRef} className="counter-wrap" aria-live="polite">
          <div className="counter">
            <span className="reel">
              <span
                className="reel-col"
                style={{
                  transform: `translateY(${-digit0}em)`,
                }}
              >
                {Array.from({ length: 10 }, (_, d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
            <span className="reel">
              <span
                className="reel-col"
                style={{
                  transform: `translateY(${-digit1}em)`,
                  transitionDelay: '70ms',
                }}
              >
                {Array.from({ length: 10 }, (_, d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
            <span className="counter-total">/0{POSES.length}</span>
          </div>
          <div ref={progTrackRef} className="prog-track">
            <div
              className="prog-fill"
              style={{ transform: `scaleX(${(currIdx + 1) / POSES.length})` }}
            />
          </div>
        </div>

        {/* Left / Right Arrows */}
        <button
          ref={prevArrowRef}
          type="button"
          className="arrow-btn prev"
          aria-label="Previous pose"
          onClick={() => go(currIdx - 1, -1)}
        >
          <svg width="7" height="10" viewBox="0 0 7 10" fill="currentColor">
            <polygon points="7,0 0,5 7,10" />
          </svg>
        </button>

        <button
          ref={nextArrowRef}
          type="button"
          className="arrow-btn next"
          aria-label="Next pose"
          onClick={() => go(currIdx + 1, 1)}
        >
          <svg width="7" height="10" viewBox="0 0 7 10" fill="currentColor">
            <polygon points="0,0 7,5 0,10" />
          </svg>
        </button>

        {/* Bottom-left Dress Title Only */}
        <div className="info">
          <div className="info-title">
            <span className="line-mask">
              <span ref={infoTitleRef}>{DRESS_NAME}</span>
            </span>
          </div>
        </div>

        {/* Bottom-right Pose Mark */}
        <div ref={markRef} className="collab-mark">
          <div>MINT</div>
          <div>GREEN</div>
          <div>MAXI</div>
        </div>

        {/* Bottom-center Hint & Dots */}
        <div ref={hintRef} className="hint">
          <span className="hint-drag">
            <strong>DRAG</strong> TO BROWSE
          </span>
          <div className="dots">
            {POSES.map((p, i) => (
              <button
                key={p.id}
                type="button"
                className={`dot-btn ${i === currIdx ? 'active' : ''}`}
                aria-label={`Jump to pose ${p.num}`}
                data-cursor={p.num}
                onClick={() => go(i, i > currIdx ? 1 : -1)}
              >
                <span className="dot-bar" />
              </button>
            ))}
          </div>
          <span className="hint-zoom">
            <strong>HOLD</strong> TO ZOOM
          </span>
        </div>

        {/* Hold-to-zoom Magnifier Lens */}
        {lens.active && (
          <div
            className="lens-wrap"
            style={{ left: `${lens.x}px`, top: `${lens.y}px` }}
          >
            <div className="lens-circle">
              <img
                src={activeAsset.src}
                alt="Macro lace detail zoom"
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  maxWidth: 'none',
                  width: `${activeGeom.imgW * lensZoom}px`,
                  height: `${activeGeom.imgH * lensZoom}px`,
                  left: `${115 - (lens.x - activeGeom.imgLeft) * lensZoom}px`,
                  top: `${115 - (lens.y - activeGeom.imgTop) * lensZoom}px`,
                  pointerEvents: 'none',
                }}
              />
              <span className="lens-chip">2.4×</span>
            </div>
          </div>
        )}
      </div>

      {/* Scrim */}
      <div
        className={`scrim ${indexOpen ? 'open' : ''}`}
        onClick={() => setIndexOpen(false)}
      />

      {/* Pose Index Overlay */}
      <section
        className={`index-overlay ${indexOpen ? 'open' : ''}`}
        aria-label="Dress poses index"
      >
        <div
          className="flex items-center justify-between py-6 flex-shrink-0"
          style={{ paddingLeft: 'var(--pad)', paddingRight: 'var(--pad)' }}
        >
          <span className="text-[12px] font-medium tracking-[0.06em] uppercase text-[#0d0d0d]">
            {DRESS_NAME} — Five Studio Views
          </span>
          <button
            type="button"
            className="close-round"
            aria-label="Close index"
            onClick={() => setIndexOpen(false)}
          >
            ×
          </button>
        </div>

        <div
          className="flex-1 min-h-0 flex flex-col pb-8"
          style={{ paddingLeft: 'var(--pad)', paddingRight: 'var(--pad)' }}
        >
          <div className="index-grid">
            {POSES.map((pose, i) => {
              const active = i === currIdx;
              return (
                <button
                  key={pose.id}
                  type="button"
                  data-cursor="View"
                  onClick={() => {
                    setIndexOpen(false);
                    if (i !== currIdx) go(i, i > currIdx ? 1 : -1);
                  }}
                  className={`index-card text-left flex flex-col min-h-0 p-2 rounded-[2px] transition-opacity duration-300 ${
                    active ? 'outline outline-1 outline-[#0d0d0d]' : ''
                  }`}
                >
                  <div className="index-card-media w-full">
                    <img
                      src={assets[i].src}
                      alt={`${DRESS_NAME} — ${pose.poseTitle}`}
                      referrerPolicy="no-referrer"
                      style={{ animationDelay: `${i * 70}ms` }}
                    />
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <span className="text-[28px] font-extralight tracking-[-0.04em] leading-none">
                      {pose.num}
                    </span>
                    <div className="text-right">
                      <div className="text-[12.5px] font-medium text-[#0d0d0d]">
                        {pose.poseTitle}
                      </div>
                      <div className="text-[11px] text-[#8b8b8b]">
                        {pose.poseDetail}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Custom Cursor */}
      <div ref={cursorDotRef} className="cursor-dot" aria-hidden="true" />
      <div ref={cursorLabelRef} className="cursor-label" aria-hidden="true" />

      {/* Intro Loader */}
      {!loaderDone && (
        <div className={`loader ${loaderWiping ? 'wipe' : ''}`} aria-hidden="true">
          <div ref={loaderWordRef} className="loader-word">
            {'LIBAS O LAWN'.split('').map((ch, i) => (
              <span key={i} className="loader-ch">
                <i>{ch === ' ' ? '\u00A0' : ch}</i>
              </span>
            ))}
          </div>
          <div className="loader-pct">{String(loaderPct).padStart(3, '0')}</div>
        </div>
      )}
    </>
  );
}
