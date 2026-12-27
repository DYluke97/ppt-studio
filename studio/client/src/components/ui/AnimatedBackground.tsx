import React, { Children, cloneElement, isValidElement, useId } from 'react';
import { AnimatePresence, motion, type Transition } from 'motion/react';

export interface AnimatedBackgroundProps {
  children: React.ReactNode;
  activeId: string | null;
  className?: string;
  transition?: Transition;
}

const DEFAULT_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.7,
};

/**
 * Adapted directly from @motion-primitives/animated-background (shadcn-design-ui MCP).
 * Renders a hardware-accelerated spring-gliding indicator behind the active tab/pill.
 */
export const AnimatedBackground: React.FC<AnimatedBackgroundProps> = ({
  children,
  activeId,
  className = '',
  transition = DEFAULT_SPRING,
}) => {
  const uniqueId = useId();

  return (
    <>
      {Children.map(children, (child) => {
        if (!isValidElement<{ 'data-id'?: string; className?: string; children?: React.ReactNode }>(child)) {
          return child;
        }
        const id = child.props['data-id'];
        const isActive = id !== undefined && id === activeId;

        return cloneElement(
          child,
          {
            className: `ui-anim-bg-item ${child.props.className || ''}`.trim(),
            'data-checked': isActive ? 'true' : 'false',
          } as Record<string, unknown>,
          <>
            <AnimatePresence initial={false}>
              {isActive ? (
                <motion.span
                  layoutId={`ui-anim-bg-${uniqueId}`}
                  className={`ui-anim-bg-pill ${className}`.trim()}
                  transition={transition}
                  initial={{ opacity: 0.9 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  aria-hidden="true"
                />
              ) : null}
            </AnimatePresence>
            <span className="ui-anim-bg-content">{child.props.children}</span>
          </>,
        );
      })}
    </>
  );
};
