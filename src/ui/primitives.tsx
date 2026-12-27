import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

type ClassProps = { className?: string };

/** Shared parchment plaque primitive: ink border, brass inner frame, rivets, hard offset. */
export function HudPlaque({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement> & ClassProps & { children?: ReactNode }) {
  return (
    <div className={`hud-plaque ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

type ActionVariant = 'primary' | 'secondary' | 'icon';

/** Shared action button primitive enforcing the locked 4-state geometry. */
export function ActionButton({
  variant = 'secondary',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & ClassProps & { variant?: ActionVariant; children?: ReactNode }) {
  const base = variant === 'primary' ? 'ui-btn ui-btn--primary action-button action-button--primary' : 'ui-btn action-button';
  return (
    <button type="button" className={`${base} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}

/** Shared inventory/loadout slot card primitive (1:1 card, corner badge, 60% icon box). */
export function SlotCard({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement> & ClassProps & { children?: ReactNode }) {
  return (
    <div className={`slot-card ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

/** Shared circular tactile control primitive used by the touch HUD. */
export function TouchKnob({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement> & ClassProps & { children?: ReactNode }) {
  return (
    <div className={`hud-btn-circle ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}
