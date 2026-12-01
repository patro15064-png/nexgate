import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

interface LandingPageProps {
  onLaunch: () => void;
}

interface ToastItem {
  id: number;
  title: string;
  subtitle: string;
  ok: boolean;
  closing: boolean;
}

declare global {
  interface Window {
    nxToast?: (title: string, subtitle?: string, ok?: boolean) => void;
  }
}

const SLIDES = [
  { id: 'intro', label: 'Intro' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'built-for', label: 'Built For' },
  { id: 'compare', label: 'Compare' },
  { id: 'how-to-use', label: 'How to Use' },
] as const;

const LOCK_MS = 1000;
const WHEEL_INERTIA_GAP_MS = 120;
const SWIPE_THRESHOLD_PX = 50;
const TARGET_FPS_MS = 1000 / 30;
const TOAST_HOLD_MS = 3800;
const TOAST_EXIT_MS = 320;

const HERO_TAGLINE =
  'Browser-native Digital Logic & 74xx TTL Simulator built for engineering labs.';
const HEADLINE_1 = 'Interactive 74LS00 DIP-14 Schematic';
const HEADLINE_2 = 'Built for University Digital Logic Labs';
const HEADLINE_3 = 'NexGate vs. CircuitVerse';
const HEADLINE_4 = 'Four-Step Lab Simulation Workflow';

const TERM_LINES = [
  { text: 'loading 74LS00 DIP-14 ... OK', delay: '4s' },
  { text: 'VCC +5.00V | GND 0V | pins valid', delay: '8s' },
  { text: 'simulation running | 8 channels armed', delay: '12s' },
] as const;

const ARC_STEP = 9;
const ARC_DOT_SIZE = 7;
const ARC_HEIGHT_FACTOR = 0.7;
const PALETTE_SIZE = 48;

// Precomputed 48-entry Violet-Obsidian palette (baked intensity, zero per-dot string formatting)
const ARC_PALETTE: readonly string[] = Array.from({ length: PALETTE_SIZE }, (_, idx) => {
  const intensity = (idx + 1) / PALETTE_SIZE;
  let r = Math.min(255, 88 * intensity + 115 * intensity * intensity * intensity);
  let g = Math.min(255, 42 * intensity + 70 * intensity * intensity * intensity * intensity);
  let b = Math.min(255, 165 * intensity + 145 * intensity * intensity);

  if (intensity > 0.7) {
    const coreBoost = (intensity - 0.7) * 3.3;
    r = Math.min(255, r + 110 * coreBoost);
    g = Math.min(255, g + 95 * coreBoost);
    b = Math.min(255, b + 120 * coreBoost);
  }

  return `rgb(${Math.floor(r)},${Math.floor(g)},${Math.floor(b)})`;
});

function getInitialSlideIndex(): number {
  if (typeof window === 'undefined') return 0;
  const hash = window.location.hash.replace(/^#/, '');
  const idx = SLIDES.findIndex((s) => s.id === hash);
  return idx >= 0 ? idx : 0;
}

function popStyle(index: number): CSSProperties {
  return { '--pop-i': Math.min(index, 11) } as CSSProperties;
}

function typeCharsStyle(chars: number): CSSProperties {
  return { '--n': chars } as CSSProperties;
}

function CornerSchematics() {
  return (
    <div className="nx-corner-schematics" aria-hidden="true">
      {/* Top-left NAND schematic */}
      <svg
        className="nx-corner-svg nx-corner-svg--tl"
        width="220"
        height="110"
        viewBox="0 0 220 110"
        fill="none"
      >
        <polyline points="8,30 62,30" stroke="var(--lp-border-strong)" strokeWidth="1.5" />
        <polyline
          points="8,30 62,30"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
          className="nx-corner-trace-flow"
        />
        <polyline points="8,70 62,70" stroke="var(--lp-border-strong)" strokeWidth="1.5" />
        <polyline
          points="8,70 62,70"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
          className="nx-corner-trace-flow"
        />
        <path
          d="M 62 20 H 92 C 110 20 120 34 120 50 C 120 66 110 80 92 80 H 62 Z"
          fill="var(--lp-panel)"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
        />
        <circle
          cx="126"
          cy="50"
          r="5"
          fill="var(--lp-bg)"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
        />
        <polyline points="131,50 208,50" stroke="var(--lp-border-strong)" strokeWidth="1.5" />
        <polyline
          points="131,50 208,50"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
          className="nx-corner-trace-flow"
        />
        <text
          x="10"
          y="22"
          fill="var(--lp-accent-tint)"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          NET_A
        </text>
        <text
          x="10"
          y="62"
          fill="var(--lp-accent-tint)"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          NET_B
        </text>
        <text
          x="182"
          y="42"
          fill="var(--lp-accent)"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          1Y
        </text>
      </svg>

      {/* Bottom-right NAND schematic */}
      <svg
        className="nx-corner-svg nx-corner-svg--br"
        width="220"
        height="110"
        viewBox="0 0 220 110"
        fill="none"
      >
        <polyline points="12,30 66,30" stroke="var(--lp-border-strong)" strokeWidth="1.5" />
        <polyline
          points="12,30 66,30"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
          className="nx-corner-trace-flow"
        />
        <polyline points="12,70 66,70" stroke="var(--lp-border-strong)" strokeWidth="1.5" />
        <polyline
          points="12,70 66,70"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
          className="nx-corner-trace-flow"
        />
        <path
          d="M 66 20 H 96 C 114 20 124 34 124 50 C 124 66 114 80 96 80 H 66 Z"
          fill="var(--lp-panel)"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
        />
        <circle
          cx="130"
          cy="50"
          r="5"
          fill="var(--lp-bg)"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
        />
        <polyline points="135,50 210,50" stroke="var(--lp-border-strong)" strokeWidth="1.5" />
        <polyline
          points="135,50 210,50"
          stroke="var(--lp-accent)"
          strokeWidth="1.5"
          className="nx-corner-trace-flow"
        />
        <text
          x="14"
          y="22"
          fill="var(--lp-accent-tint)"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          NET_A
        </text>
        <text
          x="14"
          y="62"
          fill="var(--lp-accent-tint)"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          NET_B
        </text>
        <text
          x="186"
          y="42"
          fill="var(--lp-accent)"
          fontFamily="JetBrains Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          1Y
        </text>
      </svg>
    </div>
  );
}

function PredictiveArcCanvas({
  isActive,
  isTransitioning,
}: {
  isActive: boolean;
  isTransitioning: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isActiveRef = useRef(isActive);
  const isTransitioningRef = useRef(isTransitioning);
  const startLoopRef = useRef<() => void>(() => {});
  const stopLoopRef = useRef<() => void>(() => {});

  useEffect(() => {
    isActiveRef.current = isActive;
    isTransitioningRef.current = isTransitioning;
    if (isActive && !isTransitioning) {
      startLoopRef.current();
    } else {
      stopLoopRef.current();
    }
  }, [isActive, isTransitioning]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;

    let width = 1;
    let height = 1;
    let time = 0;
    let frame = 0;
    let lastDrawTime = 0;
    let disposed = false;

    const resizeCanvas = (nextWidth: number, nextHeight: number) => {
      width = Math.max(1, Math.round(nextWidth));
      height = Math.max(1, Math.round(nextHeight));
      // devicePixelRatio = 1 for smooth 30fps performance
      canvas.width = width;
      canvas.height = height;
    };

    const renderFrame = () => {
      if (disposed) return;

      context.fillStyle = '#09090B';
      context.fillRect(0, 0, width, height);

      time += 0.055;

      const centerX = width * 0.5;
      const archPeakY = height * 0.35;
      const halfArchWidth = width * 0.75;
      const archHeight = height * ARC_HEIGHT_FACTOR;

      context.globalCompositeOperation = 'lighter';

      for (let x = 0; x < width; x += ARC_STEP) {
        const normX = (x - centerX) / halfArchWidth;
        const absNormX = Math.abs(normX);
        const edgeFade = 1 - absNormX * absNormX * Math.sqrt(absNormX);
        if (edgeFade <= 0.02) continue;

        const curveY = archPeakY + normX * normX * archHeight;
        const thickness = 140 + (1 - absNormX) * 80;
        const waveX = Math.sin(x * 0.015 - time * 1.4);

        const yStart = Math.max(0, Math.floor((curveY - thickness) / ARC_STEP) * ARC_STEP);
        const yEnd = Math.min(height, Math.ceil(curveY + thickness));

        for (let y = yStart; y < yEnd; y += ARC_STEP) {
          const distanceToCurve = Math.abs(y - curveY);
          if (distanceToCurve >= thickness) continue;

          let intensity = 1 - distanceToCurve / thickness;
          const waveY = Math.cos(y * 0.02 + time * 1.1);
          intensity =
            (intensity * 0.55 + (0.5 + 0.5 * waveX * waveY) * 0.45 * intensity) *
            edgeFade;

          if (intensity <= 0.03) continue;

          const paletteIdx = Math.min(
            PALETTE_SIZE - 1,
            Math.max(0, (intensity * PALETTE_SIZE) | 0),
          );
          context.fillStyle = ARC_PALETTE[paletteIdx];

          const dot = ARC_DOT_SIZE * intensity;
          context.fillRect(x, y, dot, dot);
        }
      }

      context.globalCompositeOperation = 'source-over';
    };

    const stopLoop = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const tick = (now: number) => {
      if (
        disposed ||
        !isActiveRef.current ||
        isTransitioningRef.current ||
        document.hidden
      ) {
        frame = 0;
        return;
      }
      if (now - lastDrawTime >= TARGET_FPS_MS) {
        lastDrawTime = now;
        renderFrame();
      }
      frame = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (
        !frame &&
        !disposed &&
        isActiveRef.current &&
        !isTransitioningRef.current &&
        !document.hidden
      ) {
        frame = requestAnimationFrame(tick);
      }
    };

    startLoopRef.current = startLoop;
    stopLoopRef.current = stopLoop;

    const handleResize = () => {
      if (disposed || isTransitioningRef.current) return;
      const bounds = host.getBoundingClientRect();
      resizeCanvas(bounds.width, bounds.height);
      renderFrame();
    };

    const observer = new ResizeObserver(handleResize);
    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    observer.observe(host);
    document.addEventListener('visibilitychange', handleVisibility);
    handleResize();
    startLoop();

    return () => {
      disposed = true;
      stopLoop();
      startLoopRef.current = () => {};
      stopLoopRef.current = () => {};
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div className="absolute inset-0 z-0 pointer-events-none" aria-hidden="true">
      <div
        ref={hostRef}
        id="predictive-arc-host"
        className="threeui-background"
        data-mode="dark"
      >
        <canvas ref={canvasRef} id="predictive-arc-canvas" />
      </div>
    </div>
  );
}

export function LandingPage({ onLaunch }: LandingPageProps) {
  const [swA, setSwA] = useState<0 | 1>(1);
  const [swB, setSwB] = useState<0 | 1>(1);

  const [activeIndex, setActiveIndex] = useState<number>(getInitialSlideIndex);
  const [transitionPair, setTransitionPair] = useState<{ from: number; to: number } | null>(
    null,
  );
  const [visibleOverride, setVisibleOverride] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scrollerRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeIndexRef = useRef(activeIndex);
  const isLockedRef = useRef(false);
  const lastWheelTimeRef = useRef(-1000);
  const touchStartYRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const launchTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const toastIdRef = useRef(1);
  const toastTimersRef = useRef<Map<number, number[]>>(new Map());

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  const dismissToast = useCallback((id: number) => {
    const existingTimers = toastTimersRef.current.get(id);
    if (existingTimers) {
      existingTimers.forEach((t) => window.clearTimeout(t));
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, closing: true } : t)));
    const removeTimer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimersRef.current.delete(id);
    }, TOAST_EXIT_MS);
    toastTimersRef.current.set(id, [removeTimer]);
  }, []);

  const pushToast = useCallback(
    (title: string, subtitle = '', ok = true) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, title, subtitle, ok, closing: false }]);

      const closeTimer = window.setTimeout(() => {
        dismissToast(id);
      }, TOAST_HOLD_MS);

      toastTimersRef.current.set(id, [closeTimer]);
    },
    [dismissToast],
  );

  // Expose window.nxToast and show "SIM READY" 1.4s after load
  useEffect(() => {
    window.nxToast = pushToast;
    const readyTimer = window.setTimeout(() => {
      pushToast('SIM READY', '74xx TTL simulator & canvas ready', true);
    }, 1400);

    return () => {
      window.clearTimeout(readyTimer);
      if (window.nxToast === pushToast) {
        delete window.nxToast;
      }
      for (const timers of toastTimersRef.current.values()) {
        timers.forEach((t) => window.clearTimeout(t));
      }
      toastTimersRef.current.clear();
    };
  }, [pushToast]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (launchTimerRef.current !== null) window.clearTimeout(launchTimerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleLaunchClick = useCallback(() => {
    pushToast('LAUNCHING NEXGATE', 'Opening schematic workspace', true);
    if (launchTimerRef.current !== null) window.clearTimeout(launchTimerRef.current);
    launchTimerRef.current = window.setTimeout(() => {
      onLaunch();
    }, 280);
  }, [onLaunch, pushToast]);

  const updateHash = useCallback((index: number) => {
    const slide = SLIDES[index];
    if (!slide) return;
    try {
      window.history.replaceState(null, '', `#${slide.id}`);
    } catch {
      // Ignore restricted history environments
    }
  }, []);

  const goToSlide = useCallback(
    (targetIndex: number, alignScroll: 'top' | 'bottom' = 'top') => {
      const clamped = Math.max(0, Math.min(SLIDES.length - 1, targetIndex));
      const curr = activeIndexRef.current;

      if (clamped === curr || isLockedRef.current) return;

      const targetScroller = scrollerRefs.current[clamped];
      if (targetScroller) {
        targetScroller.scrollTop =
          alignScroll === 'bottom' ? targetScroller.scrollHeight : 0;
      }

      updateHash(clamped);

      isLockedRef.current = true;
      const isAdjacent = Math.abs(clamped - curr) === 1;

      const beginTransition = () => {
        activeIndexRef.current = clamped;
        setTransitionPair({ from: curr, to: clamped });
        setActiveIndex(clamped);

        if (clamped === SLIDES.length - 1) {
          pushToast('END OF TOUR', 'Click LAUNCH to open the simulator', true);
        }

        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          isLockedRef.current = false;
          setTransitionPair(null);
          setVisibleOverride(null);
          timerRef.current = null;
        }, LOCK_MS);
      };

      if (isAdjacent) {
        beginTransition();
      } else {
        setVisibleOverride(clamped);
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = requestAnimationFrame(() => {
            beginTransition();
          });
        });
      }
    },
    [pushToast, updateHash],
  );

  // Non-passive wheel listener on slide viewport (no layout reads during transition)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const now = performance.now();
      const gap = now - lastWheelTimeRef.current;
      lastWheelTimeRef.current = now;

      if (isLockedRef.current) {
        e.preventDefault();
        return;
      }

      const curr = activeIndexRef.current;
      const scroller = scrollerRefs.current[curr];

      if (scroller && scroller.scrollHeight > scroller.clientHeight + 2) {
        const atTop = scroller.scrollTop <= 2;
        const atBottom =
          Math.ceil(scroller.scrollTop + scroller.clientHeight) >=
          scroller.scrollHeight - 2;

        if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) {
          return;
        }
      }

      e.preventDefault();

      if (gap <= WHEEL_INERTIA_GAP_MS) return;
      if (Math.abs(e.deltaY) < 4) return;

      if (e.deltaY > 0) {
        goToSlide(curr + 1, 'top');
      } else {
        goToSlide(curr - 1, 'bottom');
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [goToSlide]);

  // Passive touch swipe listeners (> 50px)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      touchStartYRef.current = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (touchStartYRef.current === null || e.changedTouches.length === 0) return;
      const deltaY = touchStartYRef.current - e.changedTouches[0].clientY;
      touchStartYRef.current = null;

      if (isLockedRef.current || Math.abs(deltaY) <= SWIPE_THRESHOLD_PX) return;

      const curr = activeIndexRef.current;
      const scroller = scrollerRefs.current[curr];
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 2) {
        const atTop = scroller.scrollTop <= 2;
        const atBottom =
          Math.ceil(scroller.scrollTop + scroller.clientHeight) >=
          scroller.scrollHeight - 2;

        if ((deltaY > 0 && !atBottom) || (deltaY < 0 && !atTop)) {
          return;
        }
      }

      if (deltaY > 0) {
        goToSlide(curr + 1, 'top');
      } else {
        goToSlide(curr - 1, 'bottom');
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchend', handleTouchEnd);
    };
  }, [goToSlide]);

  // Keyboard navigation: ArrowUp/Down, PageUp/Down, Space, Home/End
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isLockedRef.current) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const curr = activeIndexRef.current;
      const scroller = scrollerRefs.current[curr];

      const canScrollInner = (dir: 1 | -1): boolean => {
        if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 2) {
          return false;
        }
        if (dir > 0) {
          return (
            Math.ceil(scroller.scrollTop + scroller.clientHeight) <
            scroller.scrollHeight - 2
          );
        }
        return scroller.scrollTop > 2;
      };

      switch (e.key) {
        case 'ArrowDown':
        case 'PageDown':
          if (canScrollInner(1)) return;
          e.preventDefault();
          goToSlide(curr + 1, 'top');
          break;
        case 'ArrowUp':
        case 'PageUp':
          if (canScrollInner(-1)) return;
          e.preventDefault();
          goToSlide(curr - 1, 'bottom');
          break;
        case ' ':
          if (
            target &&
            (target.tagName === 'BUTTON' ||
              target.tagName === 'A' ||
              target.getAttribute('role') === 'button')
          ) {
            return;
          }
          if (canScrollInner(e.shiftKey ? -1 : 1)) return;
          e.preventDefault();
          goToSlide(curr + (e.shiftKey ? -1 : 1), e.shiftKey ? 'bottom' : 'top');
          break;
        case 'Home':
          e.preventDefault();
          goToSlide(0, 'top');
          break;
        case 'End':
          e.preventDefault();
          goToSlide(SLIDES.length - 1, 'top');
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [goToSlide]);

  const getSlideProps = (index: number) => {
    const stateClass =
      index === activeIndex
        ? 'nx-slide--current'
        : index < activeIndex
          ? 'nx-slide--past'
          : 'nx-slide--future';

    const isInActiveTransition =
      transitionPair !== null &&
      (index === transitionPair.from || index === transitionPair.to);

    const isHidden =
      transitionPair !== null
        ? !isInActiveTransition && index !== visibleOverride
        : Math.abs(index - activeIndex) > 1 && index !== visibleOverride;

    return {
      className: `nx-slide ${stateClass}${isInActiveTransition ? ' nx-slide--animated' : ''}`,
      style: {
        zIndex: index + 1,
        visibility: isHidden ? ('hidden' as const) : ('visible' as const),
      },
      inert: isHidden,
      'aria-hidden': index !== activeIndex,
    };
  };

  const nandOut: 0 | 1 = swA === 1 && swB === 1 ? 0 : 1;
  const colorHigh = '#A78BFA';
  const colorLow = '#2E2A42';
  const colorMuted = '#A1A1AA';
  const colorText = '#FAFAFA';

  const swAColor = swA === 1 ? colorHigh : colorLow;
  const swBColor = swB === 1 ? colorHigh : colorLow;
  const outColor = nandOut === 1 ? colorHigh : colorLow;

  const isTransitioning = transitionPair !== null;
  const currentSlideMeta = SLIDES[activeIndex] ?? SLIDES[0];

  return (
    <div
      ref={viewportRef}
      className={`nx-landing-root nx-slides-viewport${
        isTransitioning ? ' nx-slides-viewport--transitioning' : ''
      }`}
    >
      {/* Top Navbar (48px height, 1px bottom border) */}
      <header
        className="w-full h-12 fixed top-0 left-0 right-0 z-40"
        style={{
          backgroundColor: 'var(--lp-bg)',
          borderBottom: '1px solid var(--lp-border)',
        }}
      >
        <div className="max-w-7xl mx-auto h-full px-gutter-md md:px-page-margin flex items-center justify-between gap-gutter-md">
          <a
            href="#intro"
            onClick={(e) => {
              e.preventDefault();
              goToSlide(0, 'top');
            }}
            className="group inline-flex items-center gap-gutter-sm focus-visible:outline focus-visible:outline-1"
            style={{ color: 'var(--lp-text)' }}
          >
            <svg
              className="transition-transform duration-state-change ease-state-change group-hover:scale-105"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <rect x="1" y="1" width="16" height="16" rx="1" stroke="#27272A" strokeWidth="1" />
              <path
                d="M4 5H9C11.7614 5 14 6.79086 14 9C14 11.2091 11.7614 13 9 13H4V5Z"
                stroke="#FAFAFA"
                strokeWidth="1.5"
              />
              <line x1="1" y1="7" x2="4" y2="7" stroke="#A1A1AA" strokeWidth="1" />
              <line x1="1" y1="11" x2="4" y2="11" stroke="#A1A1AA" strokeWidth="1" />
              <line x1="14" y1="9" x2="17" y2="9" stroke="#A78BFA" strokeWidth="1.5" />
            </svg>
            <span className="font-headline text-title-sm tracking-tight" style={{ color: 'var(--lp-text)' }}>
              NexGate
            </span>
          </a>

          <nav aria-label="Primary navigation" className="flex items-center gap-gutter-lg">
            <a
              href="#how-to-use"
              onClick={(e) => {
                e.preventDefault();
                goToSlide(4, 'top');
              }}
              className="hidden sm:inline-block font-mono text-mono-sm uppercase tracking-wider transition-colors duration-state-change ease-state-change hover:text-[#FAFAFA]"
              style={{ color: activeIndex === 4 ? 'var(--lp-accent-tint)' : 'var(--lp-text-muted)' }}
            >
              HOW TO USE
            </a>
            <a
              href="#compare"
              onClick={(e) => {
                e.preventDefault();
                goToSlide(3, 'top');
              }}
              className="hidden sm:inline-block font-mono text-mono-sm uppercase tracking-wider transition-colors duration-state-change ease-state-change hover:text-[#FAFAFA]"
              style={{ color: activeIndex === 3 ? 'var(--lp-accent-tint)' : 'var(--lp-text-muted)' }}
            >
              COMPARE
            </a>
            <button
              type="button"
              onClick={handleLaunchClick}
              className="group inline-flex items-center justify-center gap-gutter-sm px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-[#18181B] hover:border-[#A78BFA]"
              style={{
                backgroundColor: 'var(--lp-panel)',
                color: 'var(--lp-text)',
                border: '1px solid var(--lp-border)',
              }}
            >
              <span>LAUNCH</span>
              <span
                className="inline-block transition-transform duration-state-change ease-state-change group-hover:translate-x-0.5"
                aria-hidden="true"
              >
                →
              </span>
            </button>
          </nav>
        </div>
      </header>

      {/* Toast Notifications Container */}
      <div className="nx-toast-container" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            onClick={() => dismissToast(toast.id)}
            className={`nx-toast-card${!toast.ok ? ' nx-toast-card--warn' : ''}${
              toast.closing ? ' nx-toast-card--closing' : ''
            }`}
          >
            <div className="flex items-start gap-2.5">
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              >
                {toast.ok ? (
                  <>
                    <rect x="1" y="1" width="12" height="12" rx="1" stroke="#A78BFA" strokeWidth="1.2" />
                    <polyline
                      points="4,7.2 6.2,9.4 10.2,4.8"
                      stroke="#A78BFA"
                      strokeWidth="1.4"
                      fill="none"
                    />
                  </>
                ) : (
                  <>
                    <rect x="1" y="1" width="12" height="12" rx="1" stroke="#F59E0B" strokeWidth="1.2" />
                    <line x1="7" y1="3.8" x2="7" y2="7.8" stroke="#F59E0B" strokeWidth="1.4" />
                    <rect x="6.3" y="9.4" width="1.4" height="1.4" fill="#F59E0B" />
                  </>
                )}
              </svg>
              <div className="min-w-0 flex-1">
                <div
                  className="font-semibold tracking-wider uppercase"
                  style={{ color: toast.ok ? 'var(--lp-accent-tint)' : '#F59E0B' }}
                >
                  {toast.title}
                </div>
                {toast.subtitle && (
                  <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--lp-text-muted)' }}>
                    {toast.subtitle}
                  </div>
                )}
              </div>
            </div>
            <div className="nx-toast-progress" aria-hidden="true" />
          </div>
        ))}
      </div>

      {/* Right Side Section Navigation */}
      <nav className="nx-side-nav" aria-label="Section navigation">
        {SLIDES.map((slide, idx) => {
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              aria-label={`Go to ${slide.label}`}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => goToSlide(idx, 'top')}
              className={`nx-side-nav-item ${isCurrent ? 'nx-side-nav-item--active' : ''}`}
            >
              <span className="nx-side-nav-label">{slide.label}</span>
              <span className="nx-side-nav-tick" aria-hidden="true" />
            </button>
          );
        })}
      </nav>

      {/* Fixed Bottom-Left Counter */}
      <div className="nx-slide-counter" aria-live="polite">
        <span className="nx-slide-counter-accent">
          {String(activeIndex + 1).padStart(2, '0')}
        </span>{' '}
        / {String(SLIDES.length).padStart(2, '0')} - {currentSlideMeta.label.toUpperCase()}
      </div>

      {/* First-Slide SCROLL Hint */}
      {activeIndex === 0 && (
        <div className="nx-scroll-hint" aria-hidden="true">
          <span>SCROLL</span>
          <span>↓</span>
        </div>
      )}

      <main id="top" className="relative w-full h-full">
        {/* Slide 0: Intro / Hero Section */}
        <section id="intro" {...getSlideProps(0)}>
          <div className="nx-slide-sweep" aria-hidden="true" />
          <div
            ref={(el) => {
              scrollerRefs.current[0] = el;
            }}
            className="nx-slide-scroller relative flex flex-col justify-between pt-12"
            style={{ backgroundColor: 'var(--lp-bg)' }}
          >
            <PredictiveArcCanvas
              isActive={activeIndex === 0}
              isTransitioning={isTransitioning}
            />

            <div className="flex-1 flex items-center justify-center relative z-10">
              <div className="max-w-7xl w-full mx-auto px-gutter-md md:px-page-margin py-10">
                <div className="max-w-4xl mx-auto text-center flex flex-col items-center gap-gutter-md">
                  <h1
                    className="nx-pop font-display text-display-lg-mobile md:text-display-lg tracking-tight text-balance"
                    style={{ ...popStyle(0), color: 'var(--lp-text)' }}
                  >
                    NexGate
                  </h1>

                  {/* Pure-CSS Typewriter Tagline */}
                  <div className="flex justify-center max-w-full">
                    <span
                      className="nx-type-wrap nx-type-wrap--tagline font-body text-body-lg"
                      style={{ ...typeCharsStyle(HERO_TAGLINE.length), color: 'var(--lp-text-muted)' }}
                    >
                      <span className="nx-type-text">{HERO_TAGLINE}</span>
                    </span>
                  </div>

                  <div className="nx-pop pt-2" style={popStyle(1)}>
                    <button
                      type="button"
                      onClick={handleLaunchClick}
                      className="group inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-sm font-mono text-mono-md font-semibold tracking-wide transition-[colors,transform] duration-state-change ease-state-change hover:-translate-y-px"
                      style={{
                        backgroundColor: 'var(--lp-accent)',
                        color: 'var(--lp-bg)',
                      }}
                    >
                      <span>CONTINUE TO NEXGATE</span>
                      <span
                        className="inline-block transition-transform duration-state-change ease-state-change group-hover:translate-x-1"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </button>
                  </div>

                  {/* Hero Terminal Box (3 stacked lines, 12s loop, delays 4s/8s/12s) */}
                  <div
                    className="nx-pop mt-3 w-full max-w-xl text-left rounded-sm overflow-hidden"
                    style={{
                      ...popStyle(2),
                      backgroundColor: 'rgba(17, 17, 20, 0.92)',
                      border: '1px solid var(--lp-border)',
                    }}
                  >
                    <div
                      className="px-3 py-1.5 flex items-center justify-between font-mono text-mono-sm"
                      style={{
                        backgroundColor: 'var(--lp-bg)',
                        borderBottom: '1px solid var(--lp-border)',
                        color: 'var(--lp-text-muted)',
                      }}
                    >
                      <span style={{ color: 'var(--lp-accent-tint)' }}>NEXGATE • TTL INIT LOG</span>
                      <span>74LS00</span>
                    </div>
                    <div className="p-3 flex flex-col gap-1.5 font-mono text-[12px] leading-5">
                      {TERM_LINES.map((line) => (
                        <div key={line.text} className="flex items-center gap-2 min-w-0">
                          <span style={{ color: 'var(--lp-accent)' }} aria-hidden="true">
                            $
                          </span>
                          <span
                            className="nx-term-line-wrap"
                            style={
                              {
                                '--n': line.text.length,
                                '--term-delay': line.delay,
                                color: 'var(--lp-text)',
                              } as CSSProperties
                            }
                          >
                            <span className="nx-term-line-text">{line.text}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Hero Bottom Spec Chips Row */}
            <div
              className="nx-pop relative z-10 w-full pb-14 px-gutter-md md:px-page-margin"
              style={popStyle(3)}
            >
              <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-center gap-2.5">
                <span
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                    color: 'var(--lp-accent-tint)',
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <rect x="3" y="2" width="8" height="10" stroke="#A78BFA" strokeWidth="1.2" />
                    <line x1="1" y1="4.5" x2="3" y2="4.5" stroke="#A1A1AA" strokeWidth="1.2" />
                    <line x1="1" y1="9.5" x2="3" y2="9.5" stroke="#A1A1AA" strokeWidth="1.2" />
                    <line x1="11" y1="7" x2="13" y2="7" stroke="#A78BFA" strokeWidth="1.2" />
                  </svg>
                  <span>74XX TTL DIP-14/16</span>
                </span>

                <span
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                    color: 'var(--lp-accent-tint)',
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <polyline
                      points="1,10 4,10 4,4 8,4 8,10 13,10"
                      stroke="#A78BFA"
                      strokeWidth="1.2"
                      fill="none"
                    />
                  </svg>
                  <span>8-CH LOGIC ANALYZER</span>
                </span>

                <span
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                    color: 'var(--lp-accent-tint)',
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <polyline
                      points="2,11 7,11 7,3 12,3"
                      stroke="#A78BFA"
                      strokeWidth="1.2"
                      fill="none"
                    />
                  </svg>
                  <span>90° ORTHOGONAL WIRING</span>
                </span>

                <span
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                    color: 'var(--lp-accent-tint)',
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <rect x="2" y="2" width="10" height="10" stroke="#A1A1AA" strokeWidth="1.2" />
                    <rect x="5" y="5" width="4" height="4" fill="#A78BFA" />
                  </svg>
                  <span>ZERO-LOGIN WORKSPACE</span>
                </span>
              </div>
            </div>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>

        {/* Slide 1: Interactive Workspace Preview Frame */}
        <section id="workspace" {...getSlideProps(1)}>
          <div className="nx-slide-sweep" aria-hidden="true" />
          <div
            ref={(el) => {
              scrollerRefs.current[1] = el;
            }}
            className="nx-slide-scroller nx-slide-backdrop flex items-center pt-12"
          >
            <CornerSchematics />

            <div className="nx-slide-content w-full py-10 md:py-12">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <h2
                  className="mb-gutter-md font-headline tracking-tight"
                  style={{
                    fontSize: 'clamp(28px, 3.2vw, 44px)',
                    lineHeight: 1.15,
                    fontWeight: 600,
                    color: 'var(--lp-text)',
                  }}
                >
                  <span
                    className="nx-type-wrap nx-type-wrap--headline"
                    style={typeCharsStyle(HEADLINE_1.length)}
                  >
                    <span className="nx-type-text">
                      Interactive 74LS00{' '}
                      <span style={{ color: 'var(--lp-text-muted)' }}>DIP-14 Schematic</span>
                    </span>
                  </span>
                </h2>

                <div
                  className="nx-pop rounded-sm transition-colors duration-state-change ease-state-change hover:border-[#3F3F46]"
                  style={{
                    ...popStyle(0),
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                  }}
                >
                  {/* Frame Header Bar */}
                  <div
                    className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md"
                    style={{
                      backgroundColor: 'var(--lp-bg)',
                      borderBottom: '1px solid var(--lp-border)',
                    }}
                  >
                    <div className="flex items-center gap-gutter-sm">
                      <span
                        className="inline-block w-2 h-2 rounded-none"
                        style={{ backgroundColor: 'var(--lp-accent)' }}
                        aria-hidden="true"
                      />
                      <span
                        className="font-mono text-mono-sm uppercase tracking-wider"
                        style={{ color: 'var(--lp-accent-tint)' }}
                      >
                        INTERACTIVE WORKSPACE
                      </span>
                    </div>
                    <div
                      className="hidden sm:flex items-center gap-gutter-lg font-mono text-mono-sm tabular-nums"
                      style={{ color: 'var(--lp-text-muted)' }}
                    >
                      <span>IC: 74LS00 DIP-14</span>
                      <span>VCC: +5.00V</span>
                      <span style={{ color: 'var(--lp-accent)' }}>SIM: RUNNING</span>
                    </div>
                  </div>

                  {/* 74LS00 DIP-14 Schematic Preview */}
                  <div className="w-full overflow-x-auto" style={{ backgroundColor: 'var(--lp-bg)' }}>
                    <svg
                      className="w-full min-w-[760px] h-auto block select-none"
                      viewBox="0 0 1120 440"
                      fill="none"
                      role="img"
                      aria-label="Interactive 74LS00 14-pin DIP IC schematic preview with toggleable switches and logic analyzer strip"
                    >
                      <defs>
                        <pattern id="nexgate-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                          <circle cx="10" cy="10" r="1" fill="#27272A" />
                        </pattern>
                      </defs>

                      <rect width="1120" height="340" fill="#09090B" />
                      <rect width="1120" height="340" fill="url(#nexgate-dot-grid)" />

                      {/* Switch A (Click to toggle) */}
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={`Toggle Switch A (currently ${swA === 1 ? 'HIGH' : 'LOW'})`}
                        onClick={() => setSwA((prev) => (prev === 1 ? 0 : 1))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSwA((prev) => (prev === 1 ? 0 : 1));
                          }
                        }}
                        className="cursor-pointer"
                      >
                        <rect
                          x="60"
                          y="90"
                          width="110"
                          height="44"
                          rx="2"
                          fill="#111114"
                          stroke={swA === 1 ? colorHigh : '#3F3F46'}
                          strokeWidth="1"
                        />
                        <text x="74" y="109" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                          KEY [1] SW_A
                        </text>
                        <text
                          x="74"
                          y="125"
                          fill={swA === 1 ? colorHigh : colorMuted}
                          fontFamily="JetBrains Mono, monospace"
                          fontSize="12"
                          fontWeight="600"
                        >
                          {swA === 1 ? 'HIGH (1)' : 'LOW (0)'}
                        </text>
                        <rect x="166" y="108" width="8" height="8" fill={swAColor} />
                      </g>

                      {/* Switch B (Click to toggle) */}
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={`Toggle Switch B (currently ${swB === 1 ? 'HIGH' : 'LOW'})`}
                        onClick={() => setSwB((prev) => (prev === 1 ? 0 : 1))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSwB((prev) => (prev === 1 ? 0 : 1));
                          }
                        }}
                        className="cursor-pointer"
                      >
                        <rect
                          x="60"
                          y="190"
                          width="110"
                          height="44"
                          rx="2"
                          fill="#111114"
                          stroke={swB === 1 ? colorHigh : '#3F3F46'}
                          strokeWidth="1"
                        />
                        <text x="74" y="209" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                          KEY [2] SW_B
                        </text>
                        <text
                          x="74"
                          y="225"
                          fill={swB === 1 ? colorHigh : colorMuted}
                          fontFamily="JetBrains Mono, monospace"
                          fontSize="12"
                          fontWeight="600"
                        >
                          {swB === 1 ? 'HIGH (1)' : 'LOW (0)'}
                        </text>
                        <rect x="166" y="208" width="8" height="8" fill={swBColor} />
                      </g>

                      {/* Power Rail VCC (+5V) */}
                      <rect x="640" y="34" width="96" height="28" rx="2" fill="#111114" stroke="#27272A" strokeWidth="1" />
                      <text x="654" y="52" fill={colorHigh} fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">
                        VCC +5.0V
                      </text>

                      {/* Ground Rail GND (0V) */}
                      <rect x="340" y="276" width="88" height="28" rx="2" fill="#111114" stroke="#27272A" strokeWidth="1" />
                      <text x="356" y="294" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">
                        GND 0V
                      </text>

                      {/* Orthogonal 90-degree Traces */}
                      <polyline
                        points="174,112 290,112 290,260 390,260 390,236"
                        stroke={swAColor}
                        strokeWidth="2"
                        fill="none"
                      />
                      <rect x="287" y="109" width="6" height="6" fill={swAColor} />

                      <polyline
                        points="174,212 330,212 330,270 434,270 434,236"
                        stroke={swBColor}
                        strokeWidth="2"
                        fill="none"
                      />

                      <polyline
                        points="640,48 390,48 390,94"
                        stroke={colorHigh}
                        strokeWidth="1.5"
                        fill="none"
                      />

                      <polyline
                        points="654,236 654,290 428,290"
                        stroke={colorLow}
                        strokeWidth="1.5"
                        fill="none"
                      />

                      <polyline
                        points="478,236 478,262 790,262 790,162 890,162"
                        stroke={outColor}
                        strokeWidth="2"
                        fill="none"
                      />
                      <rect x="787" y="259" width="6" height="6" fill={outColor} />

                      <polyline
                        points="434,94 434,70 760,70 760,112 890,112"
                        stroke={colorLow}
                        strokeWidth="1.5"
                        fill="none"
                      />

                      {/* 14-Pin DIP IC Package (74LS00) */}
                      <g fontFamily="JetBrains Mono, monospace" fontSize="10" fill={colorMuted}>
                        <rect x="383" y="94" width="14" height="16" fill="#111114" stroke={colorHigh} strokeWidth="1" />
                        <text x="384" y="88" fill={colorHigh}>14</text>
                        <rect x="427" y="94" width="14" height="16" fill="#111114" stroke="#3F3F46" strokeWidth="1" />
                        <text x="428" y="88">13</text>
                        <rect x="471" y="94" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="472" y="88">12</text>
                        <rect x="515" y="94" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="516" y="88">11</text>
                        <rect x="559" y="94" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="560" y="88">10</text>
                        <rect x="603" y="94" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="606" y="88">9</text>
                        <rect x="647" y="94" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="650" y="88">8</text>
                      </g>

                      {/* IC Body */}
                      <rect x="366" y="110" width="312" height="110" rx="2" fill="#111114" stroke="#3F3F46" strokeWidth="1.5" />
                      <path d="M 366 150 A 15 15 0 0 1 366 180" fill="#09090B" stroke="#3F3F46" strokeWidth="1.5" />
                      <circle cx="384" cy="204" r="3" fill={colorHigh} />

                      {/* IC Center Silkscreen */}
                      <text x="522" y="156" textAnchor="middle" fill={colorText} fontFamily="JetBrains Mono, monospace" fontSize="16" fontWeight="600">
                        74LS00
                      </text>
                      <text x="522" y="176" textAnchor="middle" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10">
                        QUAD 2-INPUT NAND • DIP-14
                      </text>
                      <text x="390" y="128" textAnchor="middle" fill={colorHigh} fontFamily="JetBrains Mono, monospace" fontSize="9">
                        VCC
                      </text>
                      <text x="654" y="212" textAnchor="middle" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="9">
                        GND
                      </text>
                      <text x="390" y="212" textAnchor="middle" fill={swA === 1 ? colorHigh : colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="9">
                        1A
                      </text>
                      <text x="434" y="212" textAnchor="middle" fill={swB === 1 ? colorHigh : colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="9">
                        1B
                      </text>
                      <text x="478" y="212" textAnchor="middle" fill={nandOut === 1 ? colorHigh : colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="9">
                        1Y
                      </text>

                      {/* Bottom Pins (1 to 7) */}
                      <g fontFamily="JetBrains Mono, monospace" fontSize="10" fill={colorMuted}>
                        <rect x="383" y="220" width="14" height="16" fill="#111114" stroke={swAColor} strokeWidth="1" />
                        <text x="387" y="250" fill={swA === 1 ? colorHigh : colorMuted}>1</text>
                        <rect x="427" y="220" width="14" height="16" fill="#111114" stroke={swBColor} strokeWidth="1" />
                        <text x="431" y="250" fill={swB === 1 ? colorHigh : colorMuted}>2</text>
                        <rect x="471" y="220" width="14" height="16" fill="#111114" stroke={outColor} strokeWidth="1" />
                        <text x="475" y="250" fill={nandOut === 1 ? colorHigh : colorMuted}>3</text>
                        <rect x="515" y="220" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="519" y="250">4</text>
                        <rect x="559" y="220" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="563" y="250">5</text>
                        <rect x="603" y="220" width="14" height="16" fill="#111114" stroke="#27272A" strokeWidth="1" />
                        <text x="607" y="250">6</text>
                        <rect x="647" y="220" width="14" height="16" fill="#111114" stroke="#3F3F46" strokeWidth="1" />
                        <text x="651" y="250">7</text>
                      </g>

                      {/* Output Probes */}
                      <rect x="890" y="90" width="170" height="44" rx="2" fill="#111114" stroke="#27272A" strokeWidth="1" />
                      <text x="906" y="109" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                        PROBE_4Y
                      </text>
                      <text x="906" y="125" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="12" fontWeight="600">
                        LOW (0)
                      </text>

                      <rect
                        x="890"
                        y="140"
                        width="170"
                        height="44"
                        rx="2"
                        fill="#111114"
                        stroke={nandOut === 1 ? colorHigh : '#3F3F46'}
                        strokeWidth="1"
                      />
                      <text x="906" y="159" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                        PROBE_1Y (NAND)
                      </text>
                      <text
                        x="906"
                        y="175"
                        fill={nandOut === 1 ? colorHigh : colorText}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="12"
                        fontWeight="600"
                      >
                        {nandOut === 1 ? 'HIGH (1) • VALID' : 'LOW (0) • VALID'}
                      </text>

                      {/* Bottom 8-Channel Logic Analyzer Strip */}
                      <rect x="0" y="340" width="1120" height="100" fill="#111114" />
                      <line x1="0" y1="340" x2="1120" y2="340" stroke="#27272A" strokeWidth="1" />
                      <text x="24" y="364" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                        CH0 SW_A
                      </text>
                      <text x="24" y="394" fill={colorMuted} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                        CH1 SW_B
                      </text>
                      <text x="24" y="424" fill={colorHigh} fontFamily="JetBrains Mono, monospace" fontSize="10" fontWeight="600">
                        CH2 1Y_OUT
                      </text>

                      <polyline
                        points="130,366 260,366 260,352 440,352 440,366 620,366 620,352 1080,352"
                        stroke="#A1A1AA"
                        strokeWidth="1.5"
                        fill="none"
                      />
                      <polyline
                        points="130,396 340,396 340,382 540,382 540,396 720,396 720,382 1080,382"
                        stroke="#A1A1AA"
                        strokeWidth="1.5"
                        fill="none"
                      />
                      <polyline
                        points="130,412 340,412 440,412 440,426 540,426 540,412 720,412 720,426 1080,426"
                        stroke={colorHigh}
                        strokeWidth="1.5"
                        fill="none"
                      />
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>

        {/* Slide 2: What NexGate Is Built For (3-Column 1px Bordered Grid) */}
        <section id="built-for" {...getSlideProps(2)}>
          <div className="nx-slide-sweep" aria-hidden="true" />
          <div
            ref={(el) => {
              scrollerRefs.current[2] = el;
            }}
            className="nx-slide-scroller nx-slide-backdrop flex items-center pt-12"
          >
            <CornerSchematics />

            <div className="nx-slide-content w-full py-10 md:py-12">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <h2
                  className="mb-gutter-sm font-headline tracking-tight"
                  style={{
                    fontSize: 'clamp(28px, 3.2vw, 44px)',
                    lineHeight: 1.15,
                    fontWeight: 600,
                    color: 'var(--lp-text)',
                  }}
                >
                  <span
                    className="nx-type-wrap nx-type-wrap--headline"
                    style={typeCharsStyle(HEADLINE_2.length)}
                  >
                    <span className="nx-type-text">
                      Built for University{' '}
                      <span style={{ color: 'var(--lp-text-muted)' }}>Digital Logic Labs</span>
                    </span>
                  </span>
                </h2>

                <div
                  className="nx-pop mb-gutter-lg flex items-center justify-between"
                  style={popStyle(0)}
                >
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider"
                    style={{ color: 'var(--lp-accent-tint)' }}
                  >
                    WHAT NEXGATE IS BUILT FOR
                  </span>
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider hidden sm:inline"
                    style={{ color: 'var(--lp-text-muted)' }}
                  >
                    LAB-GRADE ARCHITECTURE
                  </span>
                </div>

                <div
                  className="grid grid-cols-1 md:grid-cols-3 rounded-sm items-stretch"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                  }}
                >
                  <article
                    className="nx-pop group p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-md h-full transition-colors duration-state-change ease-state-change hover:bg-[#18181B] border-b md:border-b-0"
                    style={{ ...popStyle(1), borderColor: 'var(--lp-border)' }}
                  >
                    <div className="flex flex-col gap-gutter-md">
                      <header className="flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ease-state-change group-hover:-translate-y-0.5">
                        <h3
                          className="font-mono text-mono-md uppercase tracking-wider"
                          style={{ color: 'var(--lp-text)' }}
                        >
                          74XX TTL ICS
                        </h3>
                        <span
                          className="font-mono text-mono-sm tabular-nums"
                          style={{ color: 'var(--lp-accent-tint)' }}
                        >
                          DIP-14/16
                        </span>
                      </header>
                      <p
                        className="font-body text-body-md text-pretty"
                        style={{ color: 'var(--lp-text-muted)' }}
                      >
                        Pin-accurate DIP-14/DIP-16 packages (74LS00, 74LS73N, 74LS47D, 74LS83) with live VCC/GND validation.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {['74LS00', '74LS73N', '74LS47D', '74LS83', 'VCC/GND'].map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-sm font-mono text-mono-sm"
                          style={{
                            backgroundColor: 'var(--lp-bg)',
                            border: '1px solid var(--lp-border)',
                            color: 'var(--lp-accent-tint)',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </article>

                  <article
                    className="nx-pop group p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-md h-full transition-colors duration-state-change ease-state-change hover:bg-[#18181B] border-b md:border-b-0 md:border-l md:border-r"
                    style={{ ...popStyle(2), borderColor: 'var(--lp-border)' }}
                  >
                    <div className="flex flex-col gap-gutter-md">
                      <header className="flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ease-state-change group-hover:-translate-y-0.5">
                        <h3
                          className="font-mono text-mono-md uppercase tracking-wider"
                          style={{ color: 'var(--lp-text)' }}
                        >
                          VIRTUAL INSTRUMENTS
                        </h3>
                        <span
                          className="font-mono text-mono-sm tabular-nums"
                          style={{ color: 'var(--lp-accent-tint)' }}
                        >
                          8-CH
                        </span>
                      </header>
                      <p
                        className="font-body text-body-md text-pretty"
                        style={{ color: 'var(--lp-text-muted)' }}
                      >
                        Integrated 8-Channel Logic Analyzer and bidirectional Logic Converter (Truth Table ↔ Boolean SOP/POS ↔ Auto-Wired Gates).
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {['8-CH ANALYZER', 'TRUTH TABLE', 'SOP/POS', 'AUTO-WIRED'].map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-sm font-mono text-mono-sm"
                          style={{
                            backgroundColor: 'var(--lp-bg)',
                            border: '1px solid var(--lp-border)',
                            color: 'var(--lp-accent-tint)',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </article>

                  <article
                    className="nx-pop group p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-md h-full transition-colors duration-state-change ease-state-change hover:bg-[#18181B]"
                    style={popStyle(3)}
                  >
                    <div className="flex flex-col gap-gutter-md">
                      <header className="flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ease-state-change group-hover:-translate-y-0.5">
                        <h3
                          className="font-mono text-mono-md uppercase tracking-wider"
                          style={{ color: 'var(--lp-text)' }}
                        >
                          CLEAN LAB EXPORTS
                        </h3>
                        <span
                          className="font-mono text-mono-sm tabular-nums"
                          style={{ color: 'var(--lp-accent-tint)' }}
                        >
                          PNG/SVG
                        </span>
                      </header>
                      <p
                        className="font-body text-body-md text-pretty"
                        style={{ color: 'var(--lp-text-muted)' }}
                      >
                        One-click print-mode PNG/SVG schematics and Markdown Truth Tables with zero UI clutter.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {['PRINT PNG', 'PRINT SVG', 'MARKDOWN TABLE'].map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-sm font-mono text-mono-sm"
                          style={{
                            backgroundColor: 'var(--lp-bg)',
                            border: '1px solid var(--lp-border)',
                            color: 'var(--lp-accent-tint)',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </article>
                </div>

                {/* 4-Cell Stat Strip */}
                <div
                  className="mt-gutter-md grid grid-cols-2 md:grid-cols-4 rounded-sm"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                  }}
                >
                  {[
                    { num: '14/16', label: 'DIP IC PIN PACKAGES' },
                    { num: '8-CH', label: 'LOGIC ANALYZER' },
                    { num: '90°', label: 'ORTHOGONAL ROUTING' },
                    { num: '0', label: 'LOGIN REQUIRED' },
                  ].map((stat, idx) => (
                    <div
                      key={stat.label}
                      className={`nx-pop px-gutter-lg py-gutter-md flex flex-col gap-1 ${
                        idx > 0 ? 'md:border-l' : ''
                      } ${idx % 2 === 1 ? 'border-l md:border-l' : ''} ${
                        idx >= 2 ? 'border-t md:border-t-0' : ''
                      }`}
                      style={{ ...popStyle(4 + idx), borderColor: 'var(--lp-border)' }}
                    >
                      <span
                        className="font-mono text-headline-md tabular-nums"
                        style={{ color: 'var(--lp-accent)' }}
                      >
                        {stat.num}
                      </span>
                      <span
                        className="font-mono text-mono-sm uppercase tracking-wider"
                        style={{ color: 'var(--lp-text-muted)' }}
                      >
                        {stat.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>

        {/* Slide 3: Comparison Table */}
        <section id="compare" {...getSlideProps(3)}>
          <div className="nx-slide-sweep" aria-hidden="true" />
          <div
            ref={(el) => {
              scrollerRefs.current[3] = el;
            }}
            className="nx-slide-scroller nx-slide-backdrop flex items-center pt-12"
          >
            <CornerSchematics />

            <div className="nx-slide-content w-full py-10 md:py-12">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <h2
                  className="mb-gutter-sm font-headline tracking-tight"
                  style={{
                    fontSize: 'clamp(28px, 3.2vw, 44px)',
                    lineHeight: 1.15,
                    fontWeight: 600,
                    color: 'var(--lp-text)',
                  }}
                >
                  <span
                    className="nx-type-wrap nx-type-wrap--headline"
                    style={typeCharsStyle(HEADLINE_3.length)}
                  >
                    <span className="nx-type-text">
                      NexGate vs.{' '}
                      <span style={{ color: 'var(--lp-text-muted)' }}>CircuitVerse</span>
                    </span>
                  </span>
                </h2>

                <div
                  className="nx-pop mb-gutter-lg flex items-center justify-between"
                  style={popStyle(0)}
                >
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider"
                    style={{ color: 'var(--lp-accent-tint)' }}
                  >
                    NEXGATE VS CIRCUITVERSE
                  </span>
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider hidden sm:inline"
                    style={{ color: 'var(--lp-text-muted)' }}
                  >
                    BENCHMARK SPEC
                  </span>
                </div>

                <div
                  className="nx-pop w-full overflow-x-auto rounded-sm transition-colors duration-state-change ease-state-change hover:border-[#3F3F46]"
                  style={{
                    ...popStyle(1),
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                  }}
                >
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr style={{ backgroundColor: 'var(--lp-bg)', borderBottom: '1px solid var(--lp-border)' }}>
                        <th
                          scope="col"
                          className="px-gutter-lg py-gutter-md font-mono text-mono-sm uppercase tracking-wider w-1/5"
                          style={{ color: 'var(--lp-text-muted)', borderRight: '1px solid var(--lp-border)' }}
                        >
                          FEATURE
                        </th>
                        <th
                          scope="col"
                          className="px-gutter-lg py-gutter-md font-mono text-mono-sm uppercase tracking-wider w-2/5"
                          style={{ color: 'var(--lp-accent-tint)', borderRight: '1px solid var(--lp-border)' }}
                        >
                          NEXGATE
                        </th>
                        <th
                          scope="col"
                          className="px-gutter-lg py-gutter-md font-mono text-mono-sm uppercase tracking-wider w-2/5"
                          style={{ color: 'var(--lp-text-muted)' }}
                        >
                          CIRCUITVERSE
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        [
                          'Component Realism',
                          'Pin-accurate 74xx DIP ICs + VCC/GND checks',
                          'Abstract gate blocks only',
                        ],
                        [
                          'Waveform Analysis',
                          'Integrated 8-Channel Logic Analyzer',
                          'Basic timing inspection',
                        ],
                        [
                          'EDA Workflow',
                          'Dark-mode precision UI, key-bound switches, 90° routing',
                          'Legacy classroom web UI',
                        ],
                        [
                          'Lab Report Export',
                          'Auto-cropped print PNG/SVG + Markdown tables',
                          'Standard canvas image export',
                        ],
                        [
                          'Access',
                          'Zero-login instant local workspace',
                          'Account-oriented classroom platform',
                        ],
                      ].map(([feat, nx, cv], rowIdx) => (
                        <tr
                          key={feat}
                          className="nx-pop transition-colors duration-state-change ease-state-change hover:bg-[#18181B]"
                          style={{
                            ...popStyle(2 + rowIdx),
                            borderTop: rowIdx > 0 ? '1px solid var(--lp-border)' : undefined,
                          }}
                        >
                          <td
                            className="px-gutter-lg py-gutter-md font-body text-body-md"
                            style={{ color: 'var(--lp-text)', borderRight: '1px solid var(--lp-border)' }}
                          >
                            {feat}
                          </td>
                          <td
                            className="px-gutter-lg py-gutter-md font-body text-body-md"
                            style={{ color: 'var(--lp-text)', borderRight: '1px solid var(--lp-border)' }}
                          >
                            {nx}
                          </td>
                          <td
                            className="px-gutter-lg py-gutter-md font-body text-body-md"
                            style={{ color: 'var(--lp-text-muted)' }}
                          >
                            {cv}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>

        {/* Slide 4: How to Use (4-Step Horizontal Bar) + Creator Footer */}
        <section id="how-to-use" {...getSlideProps(4)}>
          <div className="nx-slide-sweep" aria-hidden="true" />
          <div
            ref={(el) => {
              scrollerRefs.current[4] = el;
            }}
            className="nx-slide-scroller nx-slide-backdrop flex flex-col justify-between pt-12"
          >
            <CornerSchematics />

            <div className="nx-slide-content flex-1 flex items-center w-full py-10">
              <div className="w-full max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <h2
                  className="mb-gutter-sm font-headline tracking-tight"
                  style={{
                    fontSize: 'clamp(28px, 3.2vw, 44px)',
                    lineHeight: 1.15,
                    fontWeight: 600,
                    color: 'var(--lp-text)',
                  }}
                >
                  <span
                    className="nx-type-wrap nx-type-wrap--headline"
                    style={typeCharsStyle(HEADLINE_4.length)}
                  >
                    <span className="nx-type-text">
                      Four-Step Lab{' '}
                      <span style={{ color: 'var(--lp-text-muted)' }}>Simulation Workflow</span>
                    </span>
                  </span>
                </h2>

                <div
                  className="nx-pop mb-gutter-lg flex items-center justify-between"
                  style={popStyle(0)}
                >
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider"
                    style={{ color: 'var(--lp-accent-tint)' }}
                  >
                    HOW TO USE
                  </span>
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider hidden sm:inline"
                    style={{ color: 'var(--lp-text-muted)' }}
                  >
                    4-STEP LAB WORKFLOW
                  </span>
                </div>

                <div
                  className="grid grid-cols-1 md:grid-cols-4 rounded-sm items-stretch"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                  }}
                >
                  {[
                    {
                      step: '01 PLACE',
                      mark: '→',
                      desc: 'Drag gates or 74xx DIP ICs onto the dot grid',
                      chip: '20PX SNAP',
                    },
                    {
                      step: '02 WIRE',
                      mark: '→',
                      desc: 'Click pins for 90° orthogonal traces',
                      chip: '90° TRACE',
                    },
                    {
                      step: '03 SIMULATE',
                      mark: '→',
                      desc: 'Hit RUN, toggle via keys, inspect waveforms',
                      chip: '8-CH WAVE',
                    },
                    {
                      step: '04 EXPORT',
                      mark: '✓',
                      desc: 'Generate Truth Tables & print PNGs',
                      chip: 'PNG / SVG',
                    },
                  ].map((item, idx) => (
                    <div
                      key={item.step}
                      className={`nx-pop group p-gutter-lg flex flex-col justify-between gap-gutter-sm h-full transition-colors duration-state-change ease-state-change hover:bg-[#18181B] ${
                        idx > 0 ? 'border-t md:border-t-0 md:border-l' : ''
                      }`}
                      style={{ ...popStyle(1 + idx), borderColor: 'var(--lp-border)' }}
                    >
                      <div className="flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between gap-gutter-sm">
                          <span
                            className="font-mono text-mono-md tabular-nums"
                            style={{ color: 'var(--lp-accent)' }}
                          >
                            {item.step}
                          </span>
                          <span
                            className="font-mono text-mono-sm hidden md:inline transition-transform duration-state-change ease-state-change group-hover:translate-x-1"
                            style={{ color: 'var(--lp-text-muted)' }}
                          >
                            {item.mark}
                          </span>
                        </div>
                        <p className="font-body text-body-sm" style={{ color: 'var(--lp-text-muted)' }}>
                          {item.desc}
                        </p>
                      </div>
                      <span
                        className="self-start mt-2 px-2 py-0.5 rounded-sm font-mono text-mono-sm"
                        style={{
                          backgroundColor: 'var(--lp-bg)',
                          border: '1px solid var(--lp-border)',
                          color: 'var(--lp-accent-tint)',
                        }}
                      >
                        {item.chip}
                      </span>
                    </div>
                  ))}
                </div>

                {/* 4-Cell Workflow Summary Strip */}
                <div
                  className="mt-gutter-md grid grid-cols-2 md:grid-cols-4 rounded-sm"
                  style={{
                    backgroundColor: 'var(--lp-panel)',
                    border: '1px solid var(--lp-border)',
                  }}
                >
                  {[
                    { num: '74LS', label: 'PIN-ACCURATE TTL' },
                    { num: '1–8', label: 'LOGIC PROBE CHANNELS' },
                    { num: 'SOP/POS', label: 'TRUTH TABLE CONVERTER' },
                    { num: 'MD/PNG', label: 'LAB REPORT OUTPUT' },
                  ].map((stat, idx) => (
                    <div
                      key={stat.label}
                      className={`nx-pop px-gutter-lg py-gutter-md flex flex-col gap-1 ${
                        idx > 0 ? 'md:border-l' : ''
                      } ${idx % 2 === 1 ? 'border-l md:border-l' : ''} ${
                        idx >= 2 ? 'border-t md:border-t-0' : ''
                      }`}
                      style={{ ...popStyle(5 + idx), borderColor: 'var(--lp-border)' }}
                    >
                      <span
                        className="font-mono text-headline-md tabular-nums"
                        style={{ color: 'var(--lp-accent)' }}
                      >
                        {stat.num}
                      </span>
                      <span
                        className="font-mono text-mono-sm uppercase tracking-wider"
                        style={{ color: 'var(--lp-text-muted)' }}
                      >
                        {stat.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Creator Footer */}
            <footer
              className="nx-pop nx-slide-content w-full shrink-0"
              style={{
                ...popStyle(9),
                backgroundColor: 'var(--lp-bg)',
                borderTop: '1px solid var(--lp-border)',
              }}
            >
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin pt-gutter-lg pb-14 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                  <span
                    className="font-mono text-mono-sm uppercase tracking-wider"
                    style={{ color: 'var(--lp-text-muted)' }}
                  >
                    ENGINEERED BY
                  </span>
                  <span className="font-headline text-title-sm" style={{ color: 'var(--lp-text)' }}>
                    Suraj Patro
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <a
                    href="mailto:patro15064@gmail.com"
                    className="inline-flex items-center justify-center px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-[#18181B] hover:border-[#A78BFA] hover:-translate-y-px"
                    style={{
                      backgroundColor: 'var(--lp-panel)',
                      color: 'var(--lp-text)',
                      border: '1px solid var(--lp-border)',
                    }}
                  >
                    GMAIL
                  </a>
                  <a
                    href="https://www.linkedin.com/in/suraj-patro-36188924b/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-[#18181B] hover:border-[#A78BFA] hover:-translate-y-px"
                    style={{
                      backgroundColor: 'var(--lp-panel)',
                      color: 'var(--lp-text)',
                      border: '1px solid var(--lp-border)',
                    }}
                  >
                    LINKEDIN
                  </a>
                  <a
                    href="https://github.com/patro15064-png"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-3 py-1.5 rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-[#18181B] hover:border-[#A78BFA] hover:-translate-y-px"
                    style={{
                      backgroundColor: 'var(--lp-panel)',
                      color: 'var(--lp-text)',
                      border: '1px solid var(--lp-border)',
                    }}
                  >
                    GITHUB
                  </a>
                </div>
              </div>
            </footer>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>
      </main>
    </div>
  );
}
