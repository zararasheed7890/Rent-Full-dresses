import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DRESSES, type DressCollectionItem, type DressPose } from './data/looks';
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

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EXIT = 'cubic-bezier(0.7, 0, 0.84, 0)';
const TRANSITION_MS = 480;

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

  // Support optional ?dress=<id> query param
  const initialDressIdx = useMemo(() => {
    if (typeof window === 'undefined') return 0;
    const id = new URLSearchParams(window.location.search).get('dress');
    if (!id) return 0;
    const found = DRESSES.findIndex((d) => d.id === id);
    return found >= 0 ? found : 0;
  }, []);

  // Preloaded & matted pose assets keyed by pose.id
  const [assets, setAssets] = useState<Record<string, AssetState>>(() => {
    const initial: Record<string, AssetState> = {};
    DRESSES.forEach((dress) => {
      dress.poses.forEach((pose) => {
        initial[pose.id] = {
          src: pose.rawImg,
          width: 1050,
          height: 1400,
          box: pose.fallbackBox,
        };
      });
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

  // Active dress & pose state (transitioning between any { dressIdx, poseIdx } pair)
  const [currTarget, setCurrTarget] = useState<{ dressIdx: number; poseIdx: number }>({
    dressIdx: initialDressIdx,
    poseIdx: 0,
  });
  const [prevTarget, setPrevTarget] = useState<{ dressIdx: number; poseIdx: number } | null>(
    null
  );
  const [wordmarkDressIdx, setWordmarkDressIdx] = useState(initialDressIdx);
  const [infoDressIdx, setInfoDressIdx] = useState(initialDressIdx);
  const [isBusy, setIsBusy] = useState(false);

  // Overlays: Dress Collection ("Dresses") vs Current Dress Poses ("Poses") & quick dropdown
  const [dressesOpen, setDressesOpen] = useState(false);
  const [posesOpen, setPosesOpen] = useState(false);
  const [dressMenuOpen, setDressMenuOpen] = useState(false);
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
  const markRef = useRef<HTMLButtonElement | null>(null);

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

  // Preload & alpha-matte all poses across all 7 dresses + run intro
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
            { duration: 950, delay: idx * 28, easing: OUT, fill: 'both' }
          );
        });
      }

      navRefs.current.forEach((el, idx) => {
        if (!el) return;
        el.animate(
          [{ transform: 'translateY(-120%)' }, { transform: 'translateY(0)' }],
          { duration: 780, delay: idx * 45, easing: OUT, fill: 'both' }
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
      const allPoses = DRESSES.flatMap((d) => d.poses);
      const results = await Promise.all(
        allPoses.map((pose) =>
          processStudioCutout(pose.rawImg, pose.fallbackBox, pose.matteMode).then((res) => ({
            id: pose.id,
            res,
          }))
        )
      );
      if (cancelled) return;

      const map: Record<string, AssetState> = {};
      results.forEach(({ id, res }: { id: string; res: MattedAsset }) => {
        if (res.src.startsWith('blob:')) objectUrls.push(res.src);
        map[id] = res;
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
    const baseSize = Math.max(64, Math.min(400, vp.vw * 0.21));
    el.style.fontSize = `${baseSize}px`;
    const maxW = vp.vw * (isFs ? 1.25 : 0.94);
    const measured = el.scrollWidth;
    if (measured > maxW && measured > 0) {
      el.style.fontSize = `${Math.floor(baseSize * (maxW / measured))}px`;
    }
  }, [vp.vw, isFs]);

  useEffect(() => {
    fitWordmark();
  }, [fitWordmark, wordmarkDressIdx]);

  // Unified transition: go to any { dressIdx, poseIdx }
  const navigateTo = useCallback(
    (nextDressIdx: number, nextPoseIdx: number, explicitDir?: 1 | -1) => {
      if (isBusy) return;
      const dIdx = ((nextDressIdx % DRESSES.length) + DRESSES.length) % DRESSES.length;
      const poseCount = DRESSES[dIdx].poses.length;
      const pIdx = ((nextPoseIdx % poseCount) + poseCount) % poseCount;

      if (dIdx === currTarget.dressIdx && pIdx === currTarget.poseIdx) return;

      const dressChanged = dIdx !== currTarget.dressIdx;
      const dir: 1 | -1 =
        explicitDir ??
        (dressChanged
          ? dIdx > currTarget.dressIdx
            ? 1
            : -1
          : pIdx > currTarget.poseIdx
          ? 1
          : -1);

      setIsBusy(true);
      setDressMenuOpen(false);
      setPrevTarget(currTarget);
      setCurrTarget({ dressIdx: dIdx, poseIdx: pIdx });

      // Wordmark roll (full swap when dress changes, gentle pulse when pose changes)
      if (wordmarkRef.current) {
        const chars = wordmarkRef.current.querySelectorAll<HTMLElement>('.ch > i');
        chars.forEach((el, idx) => {
          el.animate(
            [
              { transform: 'translateY(0)' },
              { transform: `translateY(${dir === 1 ? -105 : 105}%)` },
            ],
            { duration: 220, delay: idx * 6, easing: EXIT, fill: 'both' }
          );
        });
        window.setTimeout(() => {
          if (dressChanged) setWordmarkDressIdx(dIdx);
          requestAnimationFrame(() => {
            if (!wordmarkRef.current) return;
            const newChars = wordmarkRef.current.querySelectorAll<HTMLElement>('.ch > i');
            newChars.forEach((el, idx) => {
              el.animate(
                [
                  { transform: `translateY(${dir === 1 ? 105 : -105}%)` },
                  { transform: 'translateY(0)' },
                ],
                { duration: 380, delay: idx * 8, easing: OUT, fill: 'both' }
              );
            });
          });
        }, 200);
      } else if (dressChanged) {
        setWordmarkDressIdx(dIdx);
      }

      // Bottom-left title + bottom-right card swap when switching dresses
      if (dressChanged) {
        if (infoTitleRef.current) {
          infoTitleRef.current.animate(
            [
              { transform: 'translateY(0)' },
              { transform: `translateY(${dir === 1 ? -110 : 110}%)` },
            ],
            { duration: 200, easing: EXIT, fill: 'both' }
          );
          window.setTimeout(() => {
            setInfoDressIdx(dIdx);
            requestAnimationFrame(() => {
              infoTitleRef.current?.animate(
                [
                  { transform: `translateY(${dir === 1 ? 110 : -110}%)` },
                  { transform: 'translateY(0)' },
                ],
                { duration: 360, easing: OUT, fill: 'both' }
              );
            });
          }, 210);
        } else {
          setInfoDressIdx(dIdx);
        }

        if (markRef.current) {
          markRef.current.animate(
            [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }],
            { duration: 200, easing: EXIT, fill: 'both' }
          ).onfinish = () => {
            if (markRef.current) {
              markRef.current.animate(
                [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
                { duration: 360, easing: OUT, fill: 'both' }
              );
            }
          };
        }
      }

      requestAnimationFrame(() => {
        if (currLayerRef.current) {
          const fromClip = dir === 1 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
          currLayerRef.current.animate(
            [{ clipPath: fromClip }, { clipPath: 'inset(0 0 0 0)' }],
            { duration: TRANSITION_MS, easing: OUT, fill: 'both' }
          );
        }
        if (prevLayerRef.current) {
          const toClip = dir === 1 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)';
          prevLayerRef.current.animate(
            [
              { clipPath: 'inset(0 0 0 0)', opacity: 1 },
              { clipPath: toClip, opacity: 0 },
            ],
            { duration: Math.round(TRANSITION_MS * 0.72), easing: OUT, fill: 'both' }
          );
        }
        if (currFigRef.current) {
          currFigRef.current.animate(
            [
              {
                transform: `translateX(${dir * 6}vw) scale(1.02)`,
              },
              { transform: 'translateX(0) scale(1)' },
            ],
            { duration: TRANSITION_MS, easing: OUT, fill: 'both' }
          );
        }
        if (prevFigRef.current) {
          prevFigRef.current.animate(
            [
              { transform: 'translateX(0) scale(1)', opacity: 1 },
              {
                transform: `translateX(${-dir * 8}vw) scale(0.97)`,
                opacity: 0,
              },
            ],
            { duration: Math.round(TRANSITION_MS * 0.65), easing: EXIT, fill: 'both' }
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
            { duration: TRANSITION_MS, easing: OUT, fill: 'both' }
          );
        }
      });

      window.setTimeout(() => {
        setPrevTarget(null);
        setIsBusy(false);
        currLayerRef.current?.getAnimations().forEach((a) => a.cancel());
        currFigRef.current?.getAnimations().forEach((a) => a.cancel());
      }, TRANSITION_MS + 20);
    },
    [currTarget, isBusy]
  );

  const goPose = useCallback(
    (targetPoseIdx: number, explicitDir?: 1 | -1) => {
      navigateTo(currTarget.dressIdx, targetPoseIdx, explicitDir);
    },
    [currTarget.dressIdx, navigateTo]
  );

  const selectDress = useCallback(
    (dressIdx: number) => {
      setDressesOpen(false);
      setPosesOpen(false);
      navigateTo(dressIdx, 0, dressIdx >= currTarget.dressIdx ? 1 : -1);
    },
    [currTarget.dressIdx, navigateTo]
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

  const closeAllOverlays = useCallback(() => {
    setDressesOpen(false);
    setPosesOpen(false);
    setDressMenuOpen(false);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAllOverlays();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goPose(currTarget.poseIdx + 1, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPose(currTarget.poseIdx - 1, -1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currTarget.poseIdx, goPose, toggleFullscreen, closeAllOverlays]);

  // Wheel navigation across poses of current dress
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (dressesOpen || posesOpen) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) <= 18) return;
      const now = Date.now();
      if (now < wheelLockRef.current) return;
      wheelLockRef.current = now + 540;
      if (delta > 0) goPose(currTarget.poseIdx + 1, 1);
      else goPose(currTarget.poseIdx - 1, -1);
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, [currTarget.poseIdx, goPose, dressesOpen, posesOpen]);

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
      if (target?.closest('button, a, .index-overlay, .cur-menu')) return;
      if (dressMenuOpen) setDressMenuOpen(false);
      if (dressesOpen || posesOpen) return;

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
    [dressMenuOpen, dressesOpen, posesOpen]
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
          if (dx < 0) goPose(currTarget.poseIdx + 1, 1);
          else goPose(currTarget.poseIdx - 1, -1);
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
    [lens.active, currTarget.poseIdx, goPose]
  );

  const currDress: DressCollectionItem = DRESSES[currTarget.dressIdx];
  const currPose: DressPose = currDress.poses[currTarget.poseIdx];
  const nextDressIdx = (currTarget.dressIdx + 1) % DRESSES.length;
  const nextDress: DressCollectionItem = DRESSES[nextDressIdx];
  const nextDressCover = nextDress.poses[0];
  const wordmarkDress = DRESSES[wordmarkDressIdx];
  const infoDress = DRESSES[infoDressIdx];

  const getGeom = useCallback(
    (pose: DressPose) => {
      const asset = assets[pose.id];
      return computeFigureGeometry(vp.vw, vp.vh, asset.width, asset.height, asset.box);
    },
    [assets, vp.vw, vp.vh]
  );

  // Background wordmark characters for the selected dress occasion
  const wordChars = useMemo(() => {
    return wordmarkDress.occasion.split('').map((ch, i) => ({
      key: `wm-${wordmarkDress.id}-${i}-${ch}`,
      ch: ch === ' ' ? '\u00A0' : ch,
    }));
  }, [wordmarkDress]);

  // Render a figure layer
  const renderLayer = (target: { dressIdx: number; poseIdx: number }, isCurrent: boolean) => {
    const dress = DRESSES[target.dressIdx];
    const pose = dress.poses[target.poseIdx];
    const asset = assets[pose.id];
    const geom = getGeom(pose);
    const shadowW = geom.subjW * 1.25;
    const shadowH = shadowW * 0.16;

    return (
      <div
        key={`layer-${pose.id}-${isCurrent ? 'curr' : 'prev'}`}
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
              alt={`${dress.name} — ${pose.poseTitle}`}
              referrerPolicy="no-referrer"
              className={`fig-img ${pose.matteMode === 'none' ? 'framed' : ''}`}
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

  // Counter reel digits for current dress's poses
  const digit0 = Number(currPose.num[0]);
  const digit1 = Number(currPose.num[1]);
  const totalPosesStr = String(currDress.poses.length).padStart(2, '0');

  // Magnifier lens geometry
  const activeGeom = getGeom(currPose);
  const activeAsset = assets[currPose.id];
  const lensZoom = 2.4;

  const anyOverlayOpen = dressesOpen || posesOpen;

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
          {prevTarget !== null && renderLayer(prevTarget, false)}
          {renderLayer(currTarget, true)}
        </div>

        {/* Transition seam hairline */}
        {prevTarget !== null && (
          <div ref={seamRef} className="seam" aria-hidden="true">
            <span className="seam-label">
              {currPose.num} — {currPose.poseTitle.toUpperCase()}
            </span>
          </div>
        )}

        {/* Top Navigation */}
        <nav className="nav" aria-label="Primary">
          <div className="brand-box">
            <span className="nav-mask">
              <button
                ref={(el) => {
                  navRefs.current[0] = el;
                }}
                type="button"
                className="brand"
                onClick={() => navigateTo(0, 0, currTarget.dressIdx === 0 ? -1 : -1)}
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
                aria-label="Open all poses for this dress"
                data-cursor="Poses"
                onClick={() => {
                  setDressMenuOpen(false);
                  setDressesOpen(false);
                  setPosesOpen(true);
                }}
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

          {/* Right group: Quick Dress Picker + All Dresses Gallery */}
          <div className="nav-right">
            <div className="cur-wrap">
              <span className="nav-mask">
                <button
                  ref={(el) => {
                    navRefs.current[3] = el;
                  }}
                  type="button"
                  className="u-link"
                  data-cursor="Choose dress"
                  onClick={() => setDressMenuOpen((o) => !o)}
                  aria-expanded={dressMenuOpen}
                >
                  <span>
                    Dresses ({currDress.num}/0{DRESSES.length})
                  </span>
                  <span className={`cur-caret ${dressMenuOpen ? 'open' : ''}`}>▾</span>
                </button>
              </span>
              <div
                className={`cur-menu ${dressMenuOpen ? 'open' : ''}`}
                style={{ minWidth: '275px' }}
              >
                {DRESSES.map((d, i) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`cur-opt ${i === currTarget.dressIdx ? 'active' : ''}`}
                    onClick={() => selectDress(i)}
                  >
                    <span className="truncate pr-3">
                      {d.num} · {d.occasion} ({d.name})
                    </span>
                    <span className="text-[#8b8b8b] text-[10.5px] shrink-0">
                      {d.poses.length}p
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <span className="nav-mask">
              <button
                ref={(el) => {
                  navRefs.current[4] = el;
                }}
                type="button"
                className="u-link"
                data-cursor="All dresses"
                onClick={() => {
                  setDressMenuOpen(false);
                  setPosesOpen(false);
                  setDressesOpen(true);
                }}
              >
                Collection
              </button>
            </span>
          </div>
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
            <span className="counter-total">/{totalPosesStr}</span>
          </div>
          <div ref={progTrackRef} className="prog-track">
            <div
              className="prog-fill"
              style={{
                transform: `scaleX(${(currTarget.poseIdx + 1) / currDress.poses.length})`,
              }}
            />
          </div>
        </div>

        {/* Left / Right Arrows */}
        <button
          ref={prevArrowRef}
          type="button"
          className="arrow-btn prev"
          aria-label="Previous pose"
          onClick={() => goPose(currTarget.poseIdx - 1, -1)}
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
          onClick={() => goPose(currTarget.poseIdx + 1, 1)}
        >
          <svg width="7" height="10" viewBox="0 0 7 10" fill="currentColor">
            <polygon points="0,0 7,5 0,10" />
          </svg>
        </button>

        {/* Bottom-left Dress Title Only */}
        <div className="info">
          <div className="info-title">
            <span className="line-mask">
              <span ref={infoTitleRef}>{infoDress.name}</span>
            </span>
          </div>
        </div>

        {/* Bottom-right Animated Next Dress Preview */}
        <button
          ref={markRef}
          type="button"
          className="next-dress-btn"
          data-cursor="Next dress"
          aria-label={`Switch to next dress: ${nextDress.occasion} (${nextDress.name})`}
          onClick={() => selectDress(nextDressIdx)}
        >
          <div className="next-dress-meta">
            <span className="next-dress-kicker">
              NEXT · {nextDress.num}
              <span className="next-dress-arrow" aria-hidden="true">
                ↗
              </span>
            </span>
            <span className="next-dress-name">{nextDress.occasion}</span>
            <span className="next-dress-poses">{nextDress.poses.length} poses</span>
          </div>
          <div className="next-dress-thumb">
            <div key={nextDress.id} className="next-dress-thumb-wipe">
              <img
                src={assets[nextDressCover.id].src}
                alt={`Next dress: ${nextDress.name}`}
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </button>

        {/* Bottom-center Hint & Dots for all poses of selected dress */}
        <div ref={hintRef} className="hint">
          <span className="hint-drag">
            <strong>DRAG</strong> TO BROWSE
          </span>
          <div className="dots">
            {currDress.poses.map((p, i) => (
              <button
                key={p.id}
                type="button"
                className={`dot-btn ${i === currTarget.poseIdx ? 'active' : ''}`}
                aria-label={`Jump to pose ${p.num}`}
                data-cursor={p.num}
                onClick={() =>
                  goPose(i, i > currTarget.poseIdx ? 1 : -1)
                }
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
                alt="Macro dress detail zoom"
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
        className={`scrim ${anyOverlayOpen ? 'open' : ''}`}
        onClick={closeAllOverlays}
      />

      {/* Current Dress Poses Index Overlay */}
      <section
        className={`index-overlay ${posesOpen ? 'open' : ''}`}
        aria-label="Current dress poses"
      >
        <div
          className="flex items-center justify-between py-6 flex-shrink-0"
          style={{ paddingLeft: 'var(--pad)', paddingRight: 'var(--pad)' }}
        >
          <div className="flex items-center gap-6">
            <span className="text-[12px] font-medium tracking-[0.06em] uppercase text-[#0d0d0d]">
              {currDress.name} — {currDress.poses.length} Studio Poses
            </span>
            <button
              type="button"
              onClick={() => {
                setPosesOpen(false);
                setDressesOpen(true);
              }}
              className="u-link text-[12px] text-[#8b8b8b]"
            >
              Switch dress ({DRESSES.length}) →
            </button>
          </div>
          <button
            type="button"
            className="close-round"
            aria-label="Close poses view"
            onClick={() => setPosesOpen(false)}
          >
            ×
          </button>
        </div>

        <div
          className="flex-1 min-h-0 flex flex-col pb-8"
          style={{ paddingLeft: 'var(--pad)', paddingRight: 'var(--pad)' }}
        >
          <div className="index-grid">
            {currDress.poses.map((pose, i) => {
              const active = i === currTarget.poseIdx;
              return (
                <button
                  key={pose.id}
                  type="button"
                  data-cursor="View pose"
                  onClick={() => {
                    setPosesOpen(false);
                    if (i !== currTarget.poseIdx) {
                      goPose(i, i > currTarget.poseIdx ? 1 : -1);
                    }
                  }}
                  className={`index-card text-left flex flex-col min-h-0 p-2 transition-opacity duration-300 ${
                    active ? 'opacity-100' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="index-card-media w-full">
                    <img
                      src={assets[pose.id].src}
                      alt={`${currDress.name} — ${pose.poseTitle}`}
                      referrerPolicy="no-referrer"
                      style={{ animationDelay: `${i * 45}ms` }}
                    />
                  </div>
                  <div className={`mt-3 pt-2 flex items-baseline justify-between gap-2 border-t ${active ? 'border-[#0d0d0d]' : 'border-black/10'}`}>
                    <span className="text-[28px] font-extralight tracking-[-0.04em] leading-none">
                      {pose.num}
                    </span>
                    <div className="text-right">
                      <div className="text-[12.5px] font-medium text-[#0d0d0d]">
                        {pose.poseTitle}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* All 7 Dresses Collection Overlay */}
      <section
        className={`index-overlay ${dressesOpen ? 'open' : ''}`}
        aria-label="All dresses collection"
      >
        <div
          className="flex items-center justify-between py-6 flex-shrink-0"
          style={{ paddingLeft: 'var(--pad)', paddingRight: 'var(--pad)' }}
        >
          <span className="text-[12px] font-medium tracking-[0.06em] uppercase text-[#0d0d0d]">
            Libas o Lawn — Choose a dress to view all poses ({DRESSES.length})
          </span>
          <button
            type="button"
            className="close-round"
            aria-label="Close collection"
            onClick={() => setDressesOpen(false)}
          >
            ×
          </button>
        </div>

        <div
          className="flex-1 min-h-0 flex flex-col pb-8"
          style={{ paddingLeft: 'var(--pad)', paddingRight: 'var(--pad)' }}
        >
          <div className="index-grid">
            {DRESSES.map((dress, i) => {
              const active = i === currTarget.dressIdx;
              const coverPose = dress.poses[0];
              return (
                <button
                  key={dress.id}
                  type="button"
                  data-cursor={`${dress.poses.length} poses`}
                  onClick={() => selectDress(i)}
                  className={`index-card text-left flex flex-col min-h-0 p-2 transition-opacity duration-300 ${
                    active ? 'opacity-100' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="index-card-media w-full">
                    <img
                      src={assets[coverPose.id].src}
                      alt={dress.name}
                      referrerPolicy="no-referrer"
                      style={{ animationDelay: `${i * 40}ms` }}
                    />
                  </div>
                  <div className={`mt-3 pt-2 flex items-baseline justify-between gap-2 border-t ${active ? 'border-[#0d0d0d]' : 'border-black/10'}`}>
                    <span className="text-[26px] font-extralight tracking-[-0.04em] leading-none">
                      {dress.num}
                    </span>
                    <div className="text-right min-w-0">
                      <div className="text-[12.5px] font-medium text-[#0d0d0d] truncate">
                        {dress.occasion}
                      </div>
                      <div className="text-[11px] text-[#8b8b8b] truncate">
                        {dress.name} · {dress.poses.length}p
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
