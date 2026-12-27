import React from 'react';

export type TextureButtonVariant = 'ink' | 'cobalt' | 'vermilion' | 'paper' | 'minimal';
export type TextureButtonSize = 'sm' | 'md' | 'lg';

export interface TextureButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TextureButtonVariant;
  size?: TextureButtonSize;
}

/**
 * Adapted directly from @cult-ui/texture-button (shadcn-design-ui MCP).
 * Tactile double-bezel hardware button with 1px specular housing + recessed cap.
 */
export const TextureButton = React.forwardRef<HTMLButtonElement, TextureButtonProps>(
  ({ variant = 'ink', size = 'md', className = '', children, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={`ui-tex-btn ui-tex-btn--${variant} ui-tex-btn--${size} ${className}`.trim()}
        {...props}
      >
        <span className="ui-tex-btn-inner">{children}</span>
      </button>
    );
  },
);

TextureButton.displayName = 'TextureButton';
