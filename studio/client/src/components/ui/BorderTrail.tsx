import React from 'react';
import { motion, type Transition } from 'motion/react';

export interface BorderTrailProps {
  size?: number;
  tone?: 'cobalt' | 'vermilion' | 'amber' | 'ink';
  duration?: number;
  className?: string;
}

/**
 * Adapted directly from @motion-primitives/border-trail (shadcn-design-ui MCP).
 * Hairline travelling border light for active/running task indicators & focus surfaces.
 */
export const BorderTrail: React.FC<BorderTrailProps> = ({
  size = 76,
  tone = 'cobalt',
  duration = 5.5,
  className = '',
}) => {
  const transition: Transition = {
    repeat: Infinity,
    duration,
    ease: 'linear',
  };

  return (
    <div className={`ui-border-trail-mask ${className}`.trim()} aria-hidden="true">
      <motion.div
        className={`ui-border-trail-beam ui-border-trail-beam--${tone}`}
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round ${size}px)`,
        }}
        animate={{ offsetDistance: ['0%', '100%'] }}
        transition={transition}
      />
    </div>
  );
};
