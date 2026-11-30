import type { ChainStep } from '@gab/proposal/chain-steps';
import { useState, type RefObject } from 'react';

import type { MapHandle } from './adapter';
import { useNarrowScreen } from '@/shared/narrow-screen';

import { ChainPhoneBar } from './chain-phone-bar';
import { ChainStrip, type ChainAct } from './chain-strip';

interface ChainControlProps {
  readonly map: RefObject<MapHandle | null>;
  readonly steps: readonly ChainStep[];
  /** The phone bar holds the button of the types drawer too. */
  readonly onOpenTypes: () => void;
}

// The mode and the projection mirror the handle, which is the store. The step is a state of the
// view: it dies with the map, as a hover does.
export function ChainControl({ map, steps, onOpenTypes }: ChainControlProps) {
  const [chain, setChain] = useState(() => map.current?.chain ?? false);
  const [globe, setGlobe] = useState(() => map.current?.globe ?? false);
  const [step, setStep] = useState<string | null>(null);

  const act = (next: ChainAct): void => {
    const live = map.current;
    if (live === null) return;
    switch (next.kind) {
      case 'switch-chain':
        live.setChain(next.on);
        setChain(live.chain);
        if (!next.on) setStep(null);
        return;
      case 'switch-globe':
        live.setGlobe(next.on);
        setGlobe(live.globe);
        return;
      case 'show-step':
        live.showStep(next.key);
        setStep(next.key);
        return;
    }
  };

  const narrow = useNarrowScreen();
  const state = { chain, globe, step };
  return (
    <>
      <ChainStrip steps={steps} state={state} onAct={act} />
      {/* On a phone only: a menu open over a hidden trigger would lose its anchor. */}
      {narrow ? (
        <ChainPhoneBar steps={steps} state={state} onAct={act} onOpenTypes={onOpenTypes} />
      ) : null}
    </>
  );
}
