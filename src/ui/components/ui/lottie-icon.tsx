import * as React from "react";
import type { AnimationItem, LottiePlayer } from "lottie-web/build/player/lottie_light";
import { cn } from "@/core/util/utils";

const parsedAnimationCache = new Map<string, Record<string, unknown>>();
const MAX_STATIC_SVG_CACHE = 100;
const staticFrame0SvgCache = new Map<string, SVGSVGElement>();

function unclipSvg(container: HTMLElement): void {
  const svg = container.querySelector("svg");
  if (!svg) return;
  svg.style.overflow = "visible";
  svg.querySelectorAll(":scope > g[clip-path]").forEach((g) => g.removeAttribute("clip-path"));
}

function getStaticFrame0Svg(
  lottiePlayer: LottiePlayer,
  src: string,
  loadedData: Record<string, unknown>,
  overflowing: boolean,
): SVGSVGElement | null {
  const key = `${src}\0${overflowing ? "1" : "0"}`;
  const cached = staticFrame0SvgCache.get(key);
  if (cached) {
    staticFrame0SvgCache.delete(key);
    staticFrame0SvgCache.set(key, cached);
    return cached;
  }
  if (typeof document === "undefined") return null;
  const tmp = document.createElement("div");
  const anim = lottiePlayer.loadAnimation({
    container: tmp,
    renderer: "svg",
    loop: false,
    autoplay: false,
    animationData: structuredClone(loadedData),
    rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
  });
  try {
    anim.goToAndStop(0, true);
    if (overflowing) unclipSvg(tmp);
    const svg = tmp.querySelector("svg");
    if (!svg) return null;
    const cloned = svg.cloneNode(true) as SVGSVGElement;
    while (staticFrame0SvgCache.size >= MAX_STATIC_SVG_CACHE) {
      const oldest = staticFrame0SvgCache.keys().next().value;
      if (oldest === undefined) break;
      staticFrame0SvgCache.delete(oldest);
    }
    staticFrame0SvgCache.set(key, cloned);
    return cloned;
  } finally {
    anim.destroy();
  }
}

/**
 * The resting frame as one data URL, for an `<img>`: a folder or document at rest
 * is one element instead of a dozen SVG nodes, which keeps a big folder's DOM
 * (and the style recalculation of every window opening) small. Icons that
 * draw past their box stay inline SVG, since an image would crop them.
 */
const staticFrame0UrlCache = new Map<string, string>();

function getStaticFrame0Url(
  lottiePlayer: LottiePlayer,
  src: string,
  loadedData: Record<string, unknown>,
): string | null {
  const cached = staticFrame0UrlCache.get(src);
  if (cached) return cached;
  const svg = getStaticFrame0Svg(lottiePlayer, src, loadedData, false);
  if (!svg) return null;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  while (staticFrame0UrlCache.size >= MAX_STATIC_SVG_CACHE) {
    const oldest = staticFrame0UrlCache.keys().next().value;
    if (oldest === undefined) break;
    staticFrame0UrlCache.delete(oldest);
  }
  staticFrame0UrlCache.set(src, url);
  return url;
}

// The player is loaded once an animated icon is drawn: an app without any
// (most app modules) doesn't carry it.
let player: LottiePlayer | null = null;
let loadingPlayer: Promise<LottiePlayer> | null = null;

/** Loads the player ahead of the first icon (the shell's Dock). */
export function preloadLottie(): Promise<LottiePlayer> {
  return (loadingPlayer ??= import("lottie-web/build/player/lottie_light").then((m) => (player = m.default)));
}

function useLottiePlayer(): LottiePlayer | null {
  const [loaded, setLoaded] = React.useState(player);
  React.useEffect(() => {
    if (loaded) return;
    let current = true;
    void preloadLottie().then((next) => current && setLoaded(() => next));
    return () => {
      current = false;
    };
  }, [loaded]);
  return loaded;
}

export function isLottieIconUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.startsWith("data:application/json") ||
    lower.endsWith(".json") ||
    lower.includes(".json?")
  );
}

function decodeLottieDataUrl(src: string): Record<string, unknown> | null {
  const cached = parsedAnimationCache.get(src);
  if (cached) return cached;

  try {
    let jsonText: string | null = null;
    if (src.startsWith("data:application/json;base64,")) {
      const b64 = src.slice("data:application/json;base64,".length);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      jsonText = new TextDecoder().decode(bytes);
    } else if (src.startsWith("data:application/json")) {
      const comma = src.indexOf(",");
      if (comma >= 0) {
        jsonText = decodeURIComponent(src.slice(comma + 1));
      }
    }
    if (!jsonText) return null;
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    parsedAnimationCache.set(src, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function isReducedMotionActive(): boolean {
  if (typeof document !== "undefined") {
    const { reducedMotion, animatedIcons } = document.documentElement.dataset;
    if (reducedMotion === "true" || animatedIcons === "false") return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

/**
 * Renders a Lottie `.json` animated icon using `lottie-web` SVG renderer.
 * - For stateless icons (`open === undefined`, e.g. text documents), plays on
 *   hover or whenever `playNonce` / `playing` triggers and rests at frame 0.
 * - For stateful icons (`open !== undefined`, e.g. folders), frame 0..`openFrame`
 *   opens cleanly on hover, drag-over, or when `open` is true, and smoothly
 *   reverses to closed on mouseout/close; `playNonce` plays a drop-accept pulse.
 */
export function LottieIcon({
  src,
  playing = false,
  loop = false,
  open,
  openFrame = 24,
  dropRange = [24, 44],
  playNonce = 0,
  animateOnHover,
  overflowing = false,
  className,
}: {
  src: string;
  playing?: boolean;
  loop?: boolean;
  open?: boolean;
  openFrame?: number;
  dropRange?: readonly [number, number];
  playNonce?: number;
  animateOnHover?: boolean;
  /** The icon may draw past its canvas (the full bin's lid); others stay in their box. */
  overflowing?: boolean;
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const animRef = React.useRef<AnimationItem | null>(null);
  const hoveredRef = React.useRef(false);
  const openPropRef = React.useRef(open);
  openPropRef.current = open;
  const animateOnHoverRef = React.useRef(
    animateOnHover ?? open !== undefined
  );
  animateOnHoverRef.current = animateOnHover ?? open !== undefined;
  const openFrameRef = React.useRef(openFrame);
  openFrameRef.current = openFrame;
  const dropRangeRef = React.useRef(dropRange);
  dropRangeRef.current = dropRange;
  const prevPlayingRef = React.useRef(playing);
  const prevPlayNonceRef = React.useRef(playNonce);
  const playingRef = React.useRef(playing);
  playingRef.current = playing;
  const playNonceRef = React.useRef(playNonce);
  playNonceRef.current = playNonce;
  const initialMountPlayNonceRef = React.useRef(playNonce);
  const desiredOpenRef = React.useRef(Boolean(open));
  desiredOpenRef.current = Boolean(open) || (open !== undefined && hoveredRef.current);

  const lottie = useLottiePlayer();
  const syncData = React.useMemo(() => decodeLottieDataUrl(src), [src]);
  // Fetched data is tagged with its src: a new src never shows the old one.
  const [fetched, setFetched] = React.useState<{ src: string; data: Record<string, unknown> } | null>(null);
  const loadedData = syncData ?? (fetched?.src === src ? fetched.data : null);
  const needsAnimation =
    loop ||
    playing ||
    Boolean(open) ||
    playNonce > initialMountPlayNonceRef.current;
  const engagedOnMountRef = React.useRef(needsAnimation);
  const [engaged, setEngaged] = React.useState(needsAnimation);

  React.useEffect(() => {
    if (needsAnimation && !engaged) setEngaged(true);
  }, [needsAnimation, engaged]);

  React.useEffect(() => {
    if (syncData) return;
    let cancelled = false;
    fetch(src)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === "object") {
          parsedAnimationCache.set(src, data as Record<string, unknown>);
          setFetched({ src, data: data as Record<string, unknown> });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [src, syncData]);

  const syncStatefulAnimation = React.useCallback((shouldBeOpen: boolean) => {
    const anim = animRef.current;
    if (!anim) return;
    const targetOpenFrame = openFrameRef.current;
    const rawAbs = Math.round((anim.firstFrame ?? 0) + (anim.currentFrame ?? 0));
    const currentAbs = Math.min(targetOpenFrame, Math.max(0, rawAbs));

    if (isReducedMotionActive()) {
      anim.resetSegments(true);
      anim.goToAndStop(shouldBeOpen ? targetOpenFrame : 0, true);
      return;
    }
    if (shouldBeOpen) {
      if (currentAbs < targetOpenFrame) {
        anim.playSegments([currentAbs, targetOpenFrame], true);
      }
    } else if (currentAbs > 0) {
      anim.playSegments([currentAbs, 0], true);
    }
  }, []);

  // Static frame-0 SVG at rest: avoids mounting a lottie-web AnimationItem per item.
  React.useEffect(() => {
    const container = containerRef.current;
    if (engaged || !container || !loadedData || !lottie) return;
    const url = overflowing ? null : getStaticFrame0Url(lottie, src, loadedData);
    if (url) {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.draggable = false;
      container.replaceChildren(img);
    } else {
      const svg = getStaticFrame0Svg(lottie, src, loadedData, overflowing);
      if (svg) container.replaceChildren(svg.cloneNode(true));
    }

    if (!animateOnHoverRef.current) return;
    const triggerTarget =
      container.closest(
        "button, [role='button'], [data-dock-tile], [data-slot='dock-item'], [role='option']"
      ) ?? container;
    const handleEnter = () => {
      if (!animateOnHoverRef.current) return;
      hoveredRef.current = true;
      setEngaged(true);
    };
    triggerTarget.addEventListener("pointerenter", handleEnter);
    return () => {
      triggerTarget.removeEventListener("pointerenter", handleEnter);
    };
  }, [engaged, lottie, loadedData, src, overflowing]);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!engaged || !container || !loadedData || !lottie) return;

    container.replaceChildren();
    const anim = lottie.loadAnimation({
      container,
      renderer: "svg",
      loop,
      autoplay: false,
      animationData: structuredClone(loadedData),
      rendererSettings: {
        preserveAspectRatio: "xMidYMid meet",
      },
    });
    animRef.current = anim;
    // Some icons draw past their canvas (the full bin's lid rises above it):
    // let them, instead of cropping to the composition's box.
    const unclip = () => unclipSvg(container);
    if (overflowing) {
      unclip();
      anim.addEventListener("DOMLoaded", unclip);
    }

    const isStateful = openPropRef.current !== undefined;
    if (isStateful) {
      const initOpen = Boolean(openPropRef.current) || hoveredRef.current;
      if (initOpen && !engagedOnMountRef.current && !isReducedMotionActive()) {
        anim.goToAndStop(0, true);
        syncStatefulAnimation(true);
      } else {
        anim.goToAndStop(initOpen ? openFrameRef.current : 0, true);
      }
      if (playNonceRef.current > initialMountPlayNonceRef.current && !isReducedMotionActive()) {
        initialMountPlayNonceRef.current = playNonceRef.current;
        const [dStart, dEnd] = dropRangeRef.current;
        anim.playSegments([dStart, dEnd], true);
      }
    } else {
      anim.goToAndStop(0, true);
      if (
        (playingRef.current || hoveredRef.current || playNonceRef.current > 0) &&
        !isReducedMotionActive()
      ) {
        anim.goToAndPlay(0, true);
      }
    }

    const onComplete = () => {
      if (loop) return;
      if (openPropRef.current !== undefined) {
        const shouldOpen = Boolean(openPropRef.current) || hoveredRef.current;
        const rawAbs = Math.round((anim.firstFrame ?? 0) + (anim.currentFrame ?? 0));
        if (!shouldOpen && rawAbs > 0) {
          anim.playSegments([Math.min(openFrameRef.current, rawAbs), 0], true);
        }
        return;
      }
      anim.goToAndStop(0, true);
    };
    anim.addEventListener("complete", onComplete);

    const triggerTarget =
      container.closest(
        "button, [role='button'], [data-dock-tile], [data-slot='dock-item'], [role='option']"
      ) ?? container;
    const handleEnter = () => {
      // `animateOnHover={false}`: hovering does nothing, not even for
      // stateful icons (folders open on drag-over or when opened, not hover).
      if (!animateOnHoverRef.current) return;
      hoveredRef.current = true;
      if (openPropRef.current !== undefined) {
        syncStatefulAnimation(true);
        return;
      }
      if (isReducedMotionActive()) return;
      anim.goToAndPlay(0, true);
    };
    const handleLeave = () => {
      if (!hoveredRef.current) return;
      hoveredRef.current = false;
      if (openPropRef.current !== undefined) {
        syncStatefulAnimation(Boolean(openPropRef.current));
      }
    };
    triggerTarget.addEventListener("pointerenter", handleEnter);
    triggerTarget.addEventListener("pointerleave", handleLeave);

    return () => {
      triggerTarget.removeEventListener("pointerenter", handleEnter);
      triggerTarget.removeEventListener("pointerleave", handleLeave);
      anim.removeEventListener("complete", onComplete);
      if (overflowing) anim.removeEventListener("DOMLoaded", unclip);
      anim.destroy();
      if (animRef.current === anim) {
        animRef.current = null;
      }
    };
  }, [engaged, lottie, loadedData, loop, overflowing, syncStatefulAnimation]);

  React.useEffect(() => {
    if (open === undefined) return;
    syncStatefulAnimation(Boolean(open) || hoveredRef.current);
  }, [open, syncStatefulAnimation]);

  React.useEffect(() => {
    const anim = animRef.current;
    const playingRose = playing && !prevPlayingRef.current;
    const nonceRose = playNonce !== prevPlayNonceRef.current && playNonce > 0;
    prevPlayingRef.current = playing;
    prevPlayNonceRef.current = playNonce;
    if (!anim || isReducedMotionActive()) return;
    if (!playingRose && !nonceRose) return;

    if (openPropRef.current !== undefined) {
      const [dStart, dEnd] = dropRangeRef.current;
      anim.playSegments([dStart, dEnd], true);
      return;
    }
    anim.goToAndPlay(0, true);
  }, [playing, playNonce]);

  return (
    <div
      ref={containerRef}
      data-slot="lottie-icon"
      aria-hidden="true"
      className={cn(
        "pointer-events-none flex shrink-0 items-center justify-center select-none [&_svg]:size-full [&_img]:size-full",
        className
      )}
    />
  );
}

