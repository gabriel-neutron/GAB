import type { ChainStep } from '@gab/proposal/chain-steps';
import { STAGES } from '@gab/proposal/chain-stage';
import { ChevronUp } from 'lucide-react';

import { cn } from '@/shared/lib/utils';
import { PHONE_BAR_BUTTON, PhoneBar } from '@/shared/phone-bar';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

import { stepCounts, type ChainAct } from './chain-strip';

interface ChainPhoneBarProps {
  readonly steps: readonly ChainStep[];
  readonly state: {
    readonly chain: boolean;
    readonly globe: boolean;
    readonly step: string | null;
  };
  readonly onAct: (act: ChainAct) => void;
  readonly onOpenTypes: () => void;
}

const ROW = cn(
  'flex min-h-11 w-full items-center gap-2 px-2 text-left text-data text-foreground',
  'transition-colors duration-100 hover:bg-muted aria-pressed:bg-muted',
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring',
);

/** The controls of the map on a phone: the types, the chain and its steps, and the globe. */
export function ChainPhoneBar({ steps, state, onAct, onOpenTypes }: ChainPhoneBarProps) {
  const shown = steps.find((one) => one.key === state.step);
  return (
    <PhoneBar label="Map controls">
      <button type="button" className={PHONE_BAR_BUTTON} onClick={onOpenTypes}>
        Types
      </button>
      <Popover>
        <PopoverTrigger
          aria-label={state.chain ? 'Chain, on' : 'Chain, off'}
          // The mode shows on the trigger as on the Globe toggle, and the menu holds its switch.
          className={cn(
            PHONE_BAR_BUTTON,
            state.chain ? 'bg-foreground text-background data-[state=open]:bg-foreground' : null,
          )}
        >
          Chain
          <ChevronUp aria-hidden="true" className="size-3.5" />
        </PopoverTrigger>
        <PopoverContent
          side="top"
          sideOffset={8}
          aria-label="Oil chain"
          className="flex max-h-[60svh] w-[calc(100vw-1.5rem)] flex-col overflow-y-auto p-1"
        >
          <button
            type="button"
            className={ROW}
            aria-pressed={state.chain}
            onClick={() => {
              onAct({ kind: 'switch-chain', on: !state.chain });
            }}
          >
            <span className="flex-1">Show the oil chain</span>
            <span className="font-mono text-label">{state.chain ? 'On' : 'Off'}</span>
          </button>
          {state.chain ? (
            <ol aria-label="Steps of the chain" className="mt-1 border-t border-border pt-1">
              {steps.map((one) => (
                <li key={one.key}>
                  <button
                    type="button"
                    className={ROW}
                    aria-pressed={state.step === one.key}
                    onClick={() => {
                      onAct({ kind: 'show-step', key: state.step === one.key ? null : one.key });
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block size-2.5 shrink-0 rounded-full"
                      // External constraint: the hue of a stage is a hex that the map shares.
                      style={{
                        backgroundColor: STAGES.find((stage) => stage.key === one.stage)?.colour,
                      }}
                    />
                    <span className="flex-1">{one.label}</span>
                    <span className="font-mono text-label tabular-nums">{stepCounts(one)}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : null}
          {shown === undefined ? null : (
            <p role="status" className="border-t border-border px-2 py-2 text-small/4 text-label">
              {shown.sentence}
            </p>
          )}
        </PopoverContent>
      </Popover>
      <button
        type="button"
        className={PHONE_BAR_BUTTON}
        aria-pressed={state.globe}
        onClick={() => {
          onAct({ kind: 'switch-globe', on: !state.globe });
        }}
      >
        Globe
      </button>
    </PhoneBar>
  );
}
