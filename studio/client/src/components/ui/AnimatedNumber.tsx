import React, { useEffect } from 'react';
import { motion, useSpring, useTransform, type SpringOptions } from 'motion/react';

export interface AnimatedNumberProps {
  value: number;
  suffix?: string;
  className?: string;
  springOptions?: SpringOptions;
}

/**
 * Adapted directly from @motion-primitives/animated-number (shadcn-design-ui MCP).
 * Spring-interpolated tabular numeric readout.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  suffix = '',
  className = '',
  springOptions = { bounce: 0, duration: 520 },
}) => {
  const spring = useSpring(value, springOptions);
  const display = useTransform(spring, (current) => `${Math.round(current)}${suffix}`);

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return <motion.span className={`ui-tabular-num ${className}`.trim()}>{display}</motion.span>;
};
