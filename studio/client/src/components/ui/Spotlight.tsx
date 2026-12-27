import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useSpring, useTransform, type SpringOptions } from 'motion/react';

export interface SpotlightProps {
  size?: number;
  tone?: 'cobalt' | 'vermilion' | 'warm';
  springOptions?: SpringOptions;
  className?: string;
}

/**
 * Adapted directly from @motion-primitives/spotlight (shadcn-design-ui MCP).
 * Soft museum-grade cursor-tracking radial light sheen inside parent surface.
 */
export const Spotlight: React.FC<SpotlightProps> = ({
  size = 280,
  tone = 'warm',
  springOptions = { bounce: 0, stiffness: 260, damping: 28 },
  className = '',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [parent, setParent] = useState<HTMLElement | null>(null);

  const mouseX = useSpring(0, springOptions);
  const mouseY = useSpring(0, springOptions);
  const x = useTransform(mouseX, (v) => v - size / 2);
  const y = useTransform(mouseY, (v) => v - size / 2);

  useEffect(() => {
    const p = ref.current?.parentElement || null;
    if (p) {
      if (getComputedStyle(p).position === 'static') {
        p.style.position = 'relative';
      }
      p.style.overflow = 'hidden';
      setParent(p);
    }
  }, []);

  const onMove = useCallback(
    (e: MouseEvent) => {
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      mouseX.set(e.clientX - rect.left);
      mouseY.set(e.clientY - rect.top);
    },
    [mouseX, mouseY, parent],
  );

  useEffect(() => {
    if (!parent) return;
    const ac = new AbortController();
    parent.addEventListener('mousemove', onMove, { signal: ac.signal });
    parent.addEventListener('mouseenter', () => setHovered(true), { signal: ac.signal });
    parent.addEventListener('mouseleave', () => setHovered(false), { signal: ac.signal });
    return () => ac.abort();
  }, [parent, onMove]);

  return (
    <motion.div
      ref={ref}
      aria-hidden="true"
      className={`ui-spotlight ui-spotlight--${tone} ${hovered ? 'is-visible' : ''} ${className}`.trim()}
      style={{
        width: size,
        height: size,
        x,
        y,
      }}
    />
  );
};
