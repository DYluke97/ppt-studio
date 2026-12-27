import React from 'react';

export interface TextureCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated' | 'portal-ppt' | 'portal-design' | 'active';
  innerClassName?: string;
  children?: React.ReactNode;
}

/**
 * Adapted directly from @cult-ui/texture-card (shadcn-design-ui MCP).
 * Uses Cult UI's signature multi-rim nested bezel architecture:
 * outer specular rim -> subtle shadow groove -> inner light bevel -> matte archival surface.
 */
export const TextureCard = React.forwardRef<HTMLDivElement, TextureCardProps>(
  ({ variant = 'default', className = '', innerClassName = '', children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={`ui-texture-card ui-texture-card--${variant} ${className}`.trim()}
        {...props}
      >
        <div className="ui-texture-card-rim-1">
          <div className="ui-texture-card-rim-2">
            <div className={`ui-texture-card-inner ${innerClassName}`.trim()}>
              {children}
            </div>
          </div>
        </div>
      </div>
    );
  },
);

TextureCard.displayName = 'TextureCard';
