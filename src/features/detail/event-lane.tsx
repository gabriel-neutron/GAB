import { strikeCount } from '@gab/release/event-lane';

import { EmptyState } from '@/shared/page/empty-state';
import { safeHref } from '@gab/release/safe-href';

import { entityHref } from './address';
import { Band } from './band';
import type { EventLine } from './release-facts';
import { StrikeImages } from './strike-images';
import { DATA, GHOST_LINK } from './style';

export interface EventLaneProps {
  readonly events: readonly EventLine[];
}

function DocumentName({ source }: { readonly source: EventLine['event']['documents'][number] }) {
  const href = source.address === null ? null : safeHref(source.address);
  if (href === null) return <span>{source.title}</span>;
  return (
    <a className={GHOST_LINK} href={href} rel="noreferrer">
      {source.title}
    </a>
  );
}

function EventItem({ line }: { readonly line: EventLine }) {
  const { event, actorKnown } = line;
  const { actor } = event;
  const stored =
    event.days.length === 0
      ? 'No day stored.'
      : `Stored as ${event.precision ?? 'day'}: ${event.days.join(', ')}.`;
  return (
    <li className="flex flex-col gap-1 border-b border-divider py-3 last:border-b-0">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span>{event.kind ?? 'Kind not stored'}</span>
        <span>
          {event.written === null ? 'The source gives no words for the day.' : `“${event.written}”`}
        </span>
        <span className={`${DATA} text-muted-foreground`}>{stored}</span>
      </p>
      <p>
        {actor === null ? (
          'No actor stored.'
        ) : (
          <>
            Claimed by{' '}
            {actorKnown ? (
              <a className={GHOST_LINK} href={entityHref(actor.id, null)}>
                {actor.label}
              </a>
            ) : (
              actor.label
            )}
            .
          </>
        )}
      </p>
      <p>
        Documents:{' '}
        {event.documents.length === 0
          ? 'none stored.'
          : event.documents.map((source, index) => (
              <span key={source.documentId}>
                {index === 0 ? '' : ', '}
                <DocumentName source={source} />
              </span>
            ))}
      </p>
      <StrikeImages event={event} />
      {event.denials.length === 0 ? (
        <p className="text-muted-foreground">Counter-statement: no counter-statement stored.</p>
      ) : (
        event.denials.map(({ claim, source, passage }, index) => (
          <figure key={`${claim.id} ${source.documentId} ${String(index)}`}>
            <blockquote className="max-w-prose border-l border-divider pl-3">
              {passage.excerpt}
            </blockquote>
            <figcaption className="text-body-sm text-muted-foreground">
              Counter-statement in <DocumentName source={source} />, page {passage.page}.
            </figcaption>
          </figure>
        ))
      )}
    </li>
  );
}

/** The events that a party claimed about one site, and a counter of the claimed strikes that the
 * release stores. The counter is a lower bound, and the page says so. */
export function EventLane({ events }: EventLaneProps) {
  const strikes = strikeCount(events.map((line) => line.event));
  return (
    <Band name="Events">
      <p>
        {strikes === 0
          ? 'No claimed strike is stored for this site.'
          : `At least ${String(strikes)} claimed and stored ${strikes === 1 ? 'strike' : 'strikes'}.`}
      </p>
      <p className="max-w-prose text-muted-foreground">
        The count holds only the strikes that a party claimed and that this registry stored from the
        documents it read. Other strikes can exist. It is not a count of all strikes.
      </p>
      {events.length === 0 ? (
        <EmptyState sentence="The release holds no event for this site." />
      ) : (
        <ul className="flex flex-col gap-2">
          {events.map((line) => (
            <EventItem key={line.event.id} line={line} />
          ))}
        </ul>
      )}
    </Band>
  );
}
