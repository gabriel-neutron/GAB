import { ChevronRight } from 'lucide-react';

import { Button } from '@/shared/ui/button';

export interface OpenClaimProps {
  readonly href: string;
  /** The fact that the claim states, in words. The icon has no text, so this names the link. */
  readonly fact: string;
}

/** The way from a row to the page of its claim. */
export function OpenClaim({ href, fact }: OpenClaimProps) {
  return (
    <Button asChild variant="ghost" size="icon-xs">
      <a href={href} aria-label={`Claim: ${fact}`} title="Open the claim">
        <ChevronRight aria-hidden="true" />
      </a>
    </Button>
  );
}
