import { useCallback, useEffect, useRef, useState } from 'react';

interface LandingPageProps {
  onLaunch: () => void;
}

const SLIDES = [
  { id: 'intro', label: 'Intro' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'built-for', label: 'Built For' },
  { id: 'compare', label: 'Compare' },
  { id: 'how-to-use', label: 'How to Use' },
] as const;

const TRANSITION_MS = 800;
const WHEEL_INERTIA_GAP_MS = 120;
const SWIPE_THRESHOLD_PX = 50;
const TARGET_FPS_MS = 1000 / 30;

const PREDICTIVE_ARC_DEFAULTS = {
  speed: 1.0,
  spacing: 8,
  dotSize: 7,
  archHeight: 0.7,
  thickness: 1,
  brightness: 1.0,
};

function getInitialSlideIndex(): number {
  if (typeof window === 'undefined') return 0;
  const hash = window.location.hash.replace(/^#/, '');
  const idx = SLIDES.findIndex((s) => s.id === hash);
  return idx >= 0 ? idx : 0;
}

function PredictiveArcCanvas({ isActive }: { isActive: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isActiveRef = useRef(isActive);
  const startLoopRef = useRef<() => void>(() => {});
  const stopLoopRef = useRef<() => void>(() => {});

  useEffect(() => {
    isActiveRef.current = isActive;
    if (isActive) {
      startLoopRef.current();
    } else {
      stopLoopRef.current();
    }
  }, [isActive]);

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
      width = Math.max(1, nextWidth);
      height = Math.max(1, nextHeight);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const renderFrame = () => {
      if (disposed) return;

      context.fillStyle = '#08070C';
      context.fillRect(0, 0, width, height);

      time += 0.055 * PREDICTIVE_ARC_DEFAULTS.speed;

      const centerX = width / 2;
      const archPeakY = height * 0.35;
      const halfArchWidth = width * 0.75;
      const archHeight = height * PREDICTIVE_ARC_DEFAULTS.archHeight;
      const step = PREDICTIVE_ARC_DEFAULTS.spacing;

      context.globalCompositeOperation = 'lighter';

      for (let x = 0; x < width; x += step) {
        const normX = (x - centerX) / halfArchWidth;
        const absNormX = Math.abs(normX);
        const edgeFade = Math.max(0, 1 - Math.pow(absNormX, 2.5));
        if (edgeFade <= 0.02) continue;

        const curveY = archPeakY + normX * normX * archHeight;
        const thickness = (140 + (1 - absNormX) * 80) * PREDICTIVE_ARC_DEFAULTS.thickness;
        const waveX = Math.sin(x * 0.015 - time * 1.4);

        const yStart = Math.max(0, Math.floor((curveY - thickness) / step) * step);
        const yEnd = Math.min(height, Math.ceil(curveY + thickness));

        for (let y = yStart; y < yEnd; y += step) {
          const distanceToCurve = Math.abs(y - curveY);
          if (distanceToCurve >= thickness) continue;

          let intensity = 1 - distanceToCurve / thickness;
          const waveY = Math.cos(y * 0.02 + time * 1.1);
          intensity = (intensity * 0.55 + (0.5 + 0.5 * waveX * waveY) * 0.45 * intensity) * edgeFade;
          if (intensity <= 0.03) continue;

          let r = Math.min(255, 88 * intensity + 115 * intensity * intensity * intensity);
          let g = Math.min(255, 42 * intensity + 70 * intensity * intensity * intensity * intensity);
          let b = Math.min(255, 165 * intensity + 145 * intensity * intensity);

          if (intensity > 0.7) {
            const coreBoost = (intensity - 0.7) * 3.3;
            r = Math.min(255, r + 110 * coreBoost);
            g = Math.min(255, g + 95 * coreBoost);
            b = Math.min(255, b + 120 * coreBoost);
          }

          context.fillStyle = `rgb(${Math.floor(r * PREDICTIVE_ARC_DEFAULTS.brightness)}, ${Math.floor(
            g * PREDICTIVE_ARC_DEFAULTS.brightness,
          )}, ${Math.floor(b * PREDICTIVE_ARC_DEFAULTS.brightness)})`;

          const dot = PREDICTIVE_ARC_DEFAULTS.dotSize * intensity;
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
      if (disposed || !isActiveRef.current || document.hidden) {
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
      if (!frame && !disposed && isActiveRef.current && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    };

    startLoopRef.current = startLoop;
    stopLoopRef.current = stopLoop;

    const handleResize = () => {
      if (disposed) return;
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

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scrollerRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeIndexRef = useRef(activeIndex);
  const isLockedRef = useRef(false);
  const lastWheelTimeRef = useRef(-1000);
  const touchStartYRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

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

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      updateHash(clamped);

      if (prefersReduced) {
        activeIndexRef.current = clamped;
        setActiveIndex(clamped);
        setTransitionPair(null);
        setVisibleOverride(null);
        return;
      }

      isLockedRef.current = true;
      const isAdjacent = Math.abs(clamped - curr) === 1;

      const beginTransition = () => {
        activeIndexRef.current = clamped;
        setTransitionPair({ from: curr, to: clamped });
        setActiveIndex(clamped);

        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          isLockedRef.current = false;
          setTransitionPair(null);
          setVisibleOverride(null);
          timerRef.current = null;
        }, TRANSITION_MS);
      };

      if (isAdjacent) {
        beginTransition();
      } else {
        // Reveal target slide at its pre-transition off-screen position before animating
        setVisibleOverride(clamped);
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = requestAnimationFrame(() => {
            beginTransition();
          });
        });
      }
    },
    [updateHash],
  );

  // Non-passive wheel listener on slide viewport (native inner scroll if slide > 100dvh)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const now = performance.now();
      const gap = now - lastWheelTimeRef.current;
      lastWheelTimeRef.current = now;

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

      if (isLockedRef.current) return;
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

      if (Math.abs(deltaY) <= SWIPE_THRESHOLD_PX) return;
      if (isLockedRef.current) return;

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
  const colorMuted = '#8A84A3';
  const colorText = '#F0EEF6';

  const swAColor = swA === 1 ? colorHigh : colorLow;
  const swBColor = swB === 1 ? colorHigh : colorLow;
  const outColor = nandOut === 1 ? colorHigh : colorLow;

  return (
    <div ref={viewportRef} className="nx-slides-viewport bg-surface text-on-surface">
      {/* Top Navbar (48px height, 1px bottom border) */}
      <header className="w-full h-12 border-b border-outline bg-surface fixed top-0 left-0 right-0 z-40">
        <div className="max-w-7xl mx-auto h-full px-gutter-md md:px-page-margin flex items-center justify-between gap-gutter-md">
          <a
            href="#intro"
            onClick={(e) => {
              e.preventDefault();
              goToSlide(0, 'top');
            }}
            className="group inline-flex items-center gap-gutter-sm text-on-surface focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
          >
            <svg
              className="transition-transform duration-state-change ease-state-change group-hover:scale-105"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <rect x="1" y="1" width="16" height="16" rx="1" stroke="#231F35" strokeWidth="1" />
              <path
                d="M4 5H9C11.7614 5 14 6.79086 14 9C14 11.2091 11.7614 13 9 13H4V5Z"
                stroke="#F0EEF6"
                strokeWidth="1.5"
              />
              <line x1="1" y1="7" x2="4" y2="7" stroke="#8A84A3" strokeWidth="1" />
              <line x1="1" y1="11" x2="4" y2="11" stroke="#8A84A3" strokeWidth="1" />
              <line x1="14" y1="9" x2="17" y2="9" stroke="#A78BFA" strokeWidth="1.5" />
            </svg>
            <span className="font-headline text-title-sm text-on-surface tracking-tight">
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
              className="hidden sm:inline-block font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider transition-colors duration-state-change ease-state-change hover:text-on-surface"
            >
              HOW TO USE
            </a>
            <a
              href="#compare"
              onClick={(e) => {
                e.preventDefault();
                goToSlide(3, 'top');
              }}
              className="hidden sm:inline-block font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider transition-colors duration-state-change ease-state-change hover:text-on-surface"
            >
              COMPARE
            </a>
            <button
              type="button"
              onClick={onLaunch}
              className="group inline-flex items-center justify-center gap-gutter-sm px-3 py-1.5 bg-surface-container text-on-surface border border-outline rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-surface-elevated hover:border-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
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

      <main id="top" className="relative w-full h-full">
        {/* Slide 0: Intro / Hero Section */}
        <section id="intro" {...getSlideProps(0)}>
          <div
            ref={(el) => {
              scrollerRefs.current[0] = el;
            }}
            className="nx-slide-scroller relative flex items-center justify-center bg-surface pt-12"
          >
            <PredictiveArcCanvas isActive={activeIndex === 0} />

            <div className="max-w-7xl w-full mx-auto px-gutter-md md:px-page-margin py-20 relative z-10">
              <div className="max-w-3xl mx-auto text-center flex flex-col items-center gap-gutter-lg">
                <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface tracking-tight text-balance">
                  NexGate
                </h1>

                <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
                  Browser-native Digital Logic &amp; 74xx TTL Simulator built for engineering labs.
                </p>

                <div className="pt-gutter-sm">
                  <button
                    type="button"
                    onClick={onLaunch}
                    className="group inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 bg-primary text-on-primary rounded-sm font-mono text-mono-md font-semibold tracking-wide transition-[colors,transform] duration-state-change ease-state-change hover:bg-accent-strong hover:text-on-surface hover:-translate-y-px focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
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
              </div>
            </div>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>

        {/* Slide 1: Interactive Workspace Preview Frame */}
        <section id="workspace" {...getSlideProps(1)}>
          <div
            ref={(el) => {
              scrollerRefs.current[1] = el;
            }}
            className="nx-slide-scroller flex items-center bg-surface pt-12"
          >
            <div className="w-full py-section">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <div className="border border-outline rounded-sm bg-surface-container transition-colors duration-state-change ease-state-change hover:border-outline-strong">
                  {/* Frame Header Bar */}
                  <div className="px-gutter-md py-gutter-sm border-b border-outline bg-surface flex items-center justify-between gap-gutter-md">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="inline-block w-2 h-2 bg-primary rounded-none" aria-hidden="true" />
                      <span className="font-mono text-mono-sm text-accent uppercase tracking-wider">
                        INTERACTIVE WORKSPACE
                      </span>
                    </div>
                    <div className="hidden sm:flex items-center gap-gutter-lg font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      <span>IC: 74LS00 DIP-14</span>
                      <span>VCC: +5.00V</span>
                      <span className="text-accent">SIM: RUNNING</span>
                    </div>
                  </div>

                  {/* 74LS00 DIP-14 Schematic Preview */}
                  <div className="w-full overflow-x-auto bg-surface">
                    <svg
                      className="w-full min-w-[760px] h-auto block select-none"
                      viewBox="0 0 1120 440"
                      fill="none"
                      role="img"
                      aria-label="Interactive 74LS00 14-pin DIP IC schematic preview with toggleable switches and logic analyzer strip"
                    >
                      <defs>
                        <pattern id="nexgate-dot-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                          <circle cx="10" cy="10" r="1" fill="#1E1B2E" />
                        </pattern>
                      </defs>

                      <rect width="1120" height="340" fill="#08070C" />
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
                          fill="#0E0D15"
                          stroke={swA === 1 ? colorHigh : '#3B3558'}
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
                          fill="#0E0D15"
                          stroke={swB === 1 ? colorHigh : '#3B3558'}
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
                      <rect x="640" y="34" width="96" height="28" rx="2" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                      <text x="654" y="52" fill={colorHigh} fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="600">
                        VCC +5.0V
                      </text>

                      {/* Ground Rail GND (0V) */}
                      <rect x="340" y="276" width="88" height="28" rx="2" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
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
                        <rect x="383" y="94" width="14" height="16" fill="#0E0D15" stroke={colorHigh} strokeWidth="1" />
                        <text x="384" y="88" fill={colorHigh}>14</text>
                        <rect x="427" y="94" width="14" height="16" fill="#0E0D15" stroke="#3B3558" strokeWidth="1" />
                        <text x="428" y="88">13</text>
                        <rect x="471" y="94" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="472" y="88">12</text>
                        <rect x="515" y="94" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="516" y="88">11</text>
                        <rect x="559" y="94" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="560" y="88">10</text>
                        <rect x="603" y="94" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="606" y="88">9</text>
                        <rect x="647" y="94" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="650" y="88">8</text>
                      </g>

                      {/* IC Body */}
                      <rect x="366" y="110" width="312" height="110" rx="2" fill="#0E0D15" stroke="#3B3558" strokeWidth="1.5" />
                      <path d="M 366 150 A 15 15 0 0 1 366 180" fill="#08070C" stroke="#3B3558" strokeWidth="1.5" />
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
                        <rect x="383" y="220" width="14" height="16" fill="#0E0D15" stroke={swAColor} strokeWidth="1" />
                        <text x="387" y="250" fill={swA === 1 ? colorHigh : colorMuted}>1</text>
                        <rect x="427" y="220" width="14" height="16" fill="#0E0D15" stroke={swBColor} strokeWidth="1" />
                        <text x="431" y="250" fill={swB === 1 ? colorHigh : colorMuted}>2</text>
                        <rect x="471" y="220" width="14" height="16" fill="#0E0D15" stroke={outColor} strokeWidth="1" />
                        <text x="475" y="250" fill={nandOut === 1 ? colorHigh : colorMuted}>3</text>
                        <rect x="515" y="220" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="519" y="250">4</text>
                        <rect x="559" y="220" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="563" y="250">5</text>
                        <rect x="603" y="220" width="14" height="16" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
                        <text x="607" y="250">6</text>
                        <rect x="647" y="220" width="14" height="16" fill="#0E0D15" stroke="#3B3558" strokeWidth="1" />
                        <text x="651" y="250">7</text>
                      </g>

                      {/* Output Probes */}
                      <rect x="890" y="90" width="170" height="44" rx="2" fill="#0E0D15" stroke="#231F35" strokeWidth="1" />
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
                        fill="#0E0D15"
                        stroke={nandOut === 1 ? colorHigh : '#3B3558'}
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
                      <rect x="0" y="340" width="1120" height="100" fill="#0E0D15" />
                      <line x1="0" y1="340" x2="1120" y2="340" stroke="#231F35" strokeWidth="1" />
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
                        stroke="#8A84A3"
                        strokeWidth="1.5"
                        fill="none"
                      />
                      <polyline
                        points="130,396 340,396 340,382 540,382 540,396 720,396 720,382 1080,382"
                        stroke="#8A84A3"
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
          <div
            ref={(el) => {
              scrollerRefs.current[2] = el;
            }}
            className="nx-slide-scroller flex items-center bg-surface pt-12"
          >
            <div className="w-full py-section">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <div className="mb-gutter-lg flex items-center justify-between">
                  <h2 className="font-mono text-mono-sm text-accent uppercase tracking-wider">
                    WHAT NEXGATE IS BUILT FOR
                  </h2>
                  <span className="font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider hidden sm:inline">
                    LAB-GRADE ARCHITECTURE
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 border border-outline rounded-sm bg-surface-container divide-y md:divide-y-0 md:divide-x divide-outline items-stretch">
                  <article className="group p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <header className="flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ease-state-change group-hover:-translate-y-0.5">
                      <h3 className="font-mono text-mono-md text-on-surface uppercase tracking-wider">
                        74XX TTL ICS
                      </h3>
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-accent">
                        DIP-14/16
                      </span>
                    </header>
                    <p className="font-body text-body-md text-on-surface-variant text-pretty transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      Pin-accurate DIP-14/DIP-16 packages (74LS00, 74LS73N, 74LS47D, 74LS83) with live VCC/GND validation.
                    </p>
                  </article>

                  <article className="group p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <header className="flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ease-state-change group-hover:-translate-y-0.5">
                      <h3 className="font-mono text-mono-md text-on-surface uppercase tracking-wider">
                        VIRTUAL INSTRUMENTS
                      </h3>
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-accent">
                        8-CH
                      </span>
                    </header>
                    <p className="font-body text-body-md text-on-surface-variant text-pretty transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      Integrated 8-Channel Logic Analyzer and bidirectional Logic Converter (Truth Table ↔ Boolean SOP/POS ↔ Auto-Wired Gates).
                    </p>
                  </article>

                  <article className="group p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <header className="flex items-center justify-between gap-gutter-sm transition-transform duration-state-change ease-state-change group-hover:-translate-y-0.5">
                      <h3 className="font-mono text-mono-md text-on-surface uppercase tracking-wider">
                        CLEAN LAB EXPORTS
                      </h3>
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-accent">
                        PNG/SVG
                      </span>
                    </header>
                    <p className="font-body text-body-md text-on-surface-variant text-pretty transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      One-click print-mode PNG/SVG schematics and Markdown Truth Tables with zero UI clutter.
                    </p>
                  </article>
                </div>
              </div>
            </div>
          </div>
          <div className="nx-slide-overlay" aria-hidden="true" />
        </section>

        {/* Slide 3: Comparison Table */}
        <section id="compare" {...getSlideProps(3)}>
          <div
            ref={(el) => {
              scrollerRefs.current[3] = el;
            }}
            className="nx-slide-scroller flex items-center bg-surface pt-12"
          >
            <div className="w-full py-section">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <div className="mb-gutter-lg flex items-center justify-between">
                  <h2 className="font-mono text-mono-sm text-accent uppercase tracking-wider">
                    NEXGATE VS CIRCUITVERSE
                  </h2>
                  <span className="font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider hidden sm:inline">
                    BENCHMARK SPEC
                  </span>
                </div>

                <div className="w-full overflow-x-auto border border-outline rounded-sm bg-surface-container transition-colors duration-state-change ease-state-change hover:border-outline-strong">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-outline bg-surface">
                        <th
                          scope="col"
                          className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider border-r border-outline w-1/5"
                        >
                          FEATURE
                        </th>
                        <th
                          scope="col"
                          className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-accent uppercase tracking-wider border-r border-outline w-2/5"
                        >
                          NEXGATE
                        </th>
                        <th
                          scope="col"
                          className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider w-2/5"
                        >
                          CIRCUITVERSE
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline">
                      <tr className="transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Component Realism
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Pin-accurate 74xx DIP ICs + VCC/GND checks
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant">
                          Abstract gate blocks only
                        </td>
                      </tr>
                      <tr className="transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Waveform Analysis
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Integrated 8-Channel Logic Analyzer
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant">
                          Basic timing inspection
                        </td>
                      </tr>
                      <tr className="transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          EDA Workflow
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Dark-mode precision UI, key-bound switches, 90° routing
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant">
                          Legacy classroom web UI
                        </td>
                      </tr>
                      <tr className="transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Lab Report Export
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Auto-cropped print PNG/SVG + Markdown tables
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant">
                          Standard canvas image export
                        </td>
                      </tr>
                      <tr className="transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Access
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface border-r border-outline">
                          Zero-login instant local workspace
                        </td>
                        <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant">
                          Account-oriented classroom platform
                        </td>
                      </tr>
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
          <div
            ref={(el) => {
              scrollerRefs.current[4] = el;
            }}
            className="nx-slide-scroller flex flex-col justify-between bg-surface pt-12"
          >
            <div className="flex-1 flex items-center w-full py-section">
              <div className="w-full max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                <div className="mb-gutter-lg flex items-center justify-between">
                  <h2 className="font-mono text-mono-sm text-accent uppercase tracking-wider">
                    HOW TO USE
                  </h2>
                  <span className="font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider hidden sm:inline">
                    4-STEP LAB WORKFLOW
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 border border-outline rounded-sm bg-surface-container divide-y md:divide-y-0 md:divide-x divide-outline items-stretch">
                  <div className="group p-gutter-lg flex flex-col gap-gutter-sm h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-mono text-mono-md text-accent tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                        01 PLACE
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant hidden md:inline transition-transform duration-state-change ease-state-change group-hover:translate-x-1 group-hover:text-accent">
                        →
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-on-surface-variant text-balance transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      Drag gates or 74xx DIP ICs onto the dot grid
                    </p>
                  </div>

                  <div className="group p-gutter-lg flex flex-col gap-gutter-sm h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-mono text-mono-md text-accent tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                        02 WIRE
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant hidden md:inline transition-transform duration-state-change ease-state-change group-hover:translate-x-1 group-hover:text-accent">
                        →
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-on-surface-variant transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      Click pins for 90° orthogonal traces
                    </p>
                  </div>

                  <div className="group p-gutter-lg flex flex-col gap-gutter-sm h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-mono text-mono-md text-accent tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                        03 SIMULATE
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant hidden md:inline transition-transform duration-state-change ease-state-change group-hover:translate-x-1 group-hover:text-accent">
                        →
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-on-surface-variant transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      Hit RUN, toggle via keys, inspect waveforms
                    </p>
                  </div>

                  <div className="group p-gutter-lg flex flex-col gap-gutter-sm h-full transition-colors duration-state-change ease-state-change hover:bg-surface-elevated">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-mono text-mono-md text-accent tabular-nums transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                        04 EXPORT
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant hidden md:inline transition-transform duration-state-change ease-state-change group-hover:scale-110 group-hover:text-accent">
                        ✓
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-on-surface-variant transition-colors duration-state-change ease-state-change group-hover:text-on-surface">
                      Generate Truth Tables &amp; print PNGs
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Creator Footer */}
            <footer className="w-full border-t border-outline bg-surface shrink-0">
              <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-mono text-mono-sm text-on-surface-variant uppercase tracking-wider">
                    ENGINEERED BY
                  </span>
                  <span className="font-headline text-title-sm text-on-surface">Suraj Patro</span>
                </div>

                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <a
                    href="mailto:patro15064@gmail.com"
                    className="inline-flex items-center justify-center px-3 py-1.5 bg-surface-container text-on-surface border border-outline rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-surface-elevated hover:border-primary hover:-translate-y-px focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                  >
                    GMAIL
                  </a>
                  <a
                    href="https://www.linkedin.com/in/suraj-patro-36188924b/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-3 py-1.5 bg-surface-container text-on-surface border border-outline rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-surface-elevated hover:border-primary hover:-translate-y-px focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                  >
                    LINKEDIN
                  </a>
                  <a
                    href="https://github.com/patro15064-png"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center px-3 py-1.5 bg-surface-container text-on-surface border border-outline rounded-sm font-mono text-mono-sm uppercase tracking-wider transition-[colors,transform,border-color] duration-state-change ease-state-change hover:bg-surface-elevated hover:border-primary hover:-translate-y-px focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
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
