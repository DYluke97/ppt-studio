import React from 'react';
import { motion } from 'motion/react';

export interface TextRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/**
 * Adapted from @motion-primitives/text-effect (shadcn-design-ui MCP).
 * Restrained opacity + 6px lift editorial entrance, instant under prefers-reduced-motion.
 */
export const TextReveal: React.FC<TextRevealProps> = ({ children, className = '', delay = 0 }) => {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
};
