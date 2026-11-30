import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/utils';

// The bar and the class of its buttons are one job: each button of the bar takes this class.
export const PHONE_BAR_BUTTON = cn(
  'flex h-11 min-w-0 items-center justify-center gap-1.5 px-2 text-data text-foreground',
  'transition-colors duration-100 hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background',
  'data-[state=open]:bg-muted',
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring',
);

/** The controls of a canvas on a phone: one row of large buttons at the foot of the canvas, so
 * the canvas keeps the rest of the screen. Each button opens a menu or switches one mode. */
export function PhoneBar({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="absolute inset-x-3 bottom-3 z-10 grid auto-cols-fr grid-flow-col divide-x divide-border border border-border bg-surface md:hidden"
    >
      {children}
    </div>
  );
}
