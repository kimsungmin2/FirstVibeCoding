import { useEffect, useRef, useState } from 'react';

const SPEED_PX_PER_SEC = 55;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export interface WanderBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface WanderState {
  x: number;
  y: number;
  duration: number;
  facing: 1 | -1;
}

/**
 * Drives a ZEP-style free roam: when idle, the avatar hops to a nearby
 * random point on the floor every couple of seconds; when working, it walks
 * back to its desk and stays put. Movement is expressed as a target
 * position + duration so the caller can animate with a plain CSS transition.
 */
export function useWander(homeX: number, homeY: number, isWorking: boolean, bounds: WanderBounds): WanderState {
  const [render, setRender] = useState<WanderState>({ x: homeX, y: homeY, duration: 0, facing: 1 });
  const posRef = useRef({ x: homeX, y: homeY });
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(timerRef.current);

    if (isWorking) {
      const from = posRef.current;
      const dist = Math.hypot(homeX - from.x, homeY - from.y);
      const duration = Math.max(dist / SPEED_PX_PER_SEC, 0.3);
      const facing: 1 | -1 = homeX < from.x - 1 ? -1 : 1;
      posRef.current = { x: homeX, y: homeY };
      setRender({ x: homeX, y: homeY, duration, facing });
      return;
    }

    let cancelled = false;

    const hop = () => {
      if (cancelled) return;
      const from = posRef.current;
      const targetX = clamp(from.x + (Math.random() * 2 - 1) * 220, bounds.minX, bounds.maxX);
      const targetY = clamp(from.y + (Math.random() * 2 - 1) * 160, bounds.minY, bounds.maxY);
      const dist = Math.hypot(targetX - from.x, targetY - from.y);
      const duration = Math.max(dist / SPEED_PX_PER_SEC, 0.4);
      const facing: 1 | -1 = targetX < from.x - 1 ? -1 : from.x < targetX - 1 ? 1 : render.facing;
      posRef.current = { x: targetX, y: targetY };
      setRender({ x: targetX, y: targetY, duration, facing });
      const pause = 1200 + Math.random() * 2600;
      timerRef.current = setTimeout(hop, duration * 1000 + pause);
    };

    timerRef.current = setTimeout(hop, 300 + Math.random() * 2000);

    return () => {
      cancelled = true;
      clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWorking, homeX, homeY, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY]);

  return render;
}
