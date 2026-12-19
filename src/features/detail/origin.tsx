import type { ReactNode } from 'react';

import { safeHref } from '@gab/release/safe-href';

import type { SourceCardModel, SourceRef } from './dossier';
import { GHOST_LINK } from './style';

export interface OriginProps {
  /** The documents that back the name, the type and the place of the entity. */
  readonly sources: readonly SourceRef[];
  /** `SourceRef.number` is the 1-based position in this array. */
  readonly cards: readonly SourceCardModel[];
  /** The documents that the release lists for the entity, with a title or not. */
  readonly documentIds: readonly string[];
  readonly mark: (sources: readonly SourceRef[]) => ReactNode;
}

// An entity can have many documents. The first ones show their title, and the others their number.
const TITLED = 3;

/** Where the entity comes from: the title of each document, with its link and its mark. */
export function Origin({ sources, cards, documentIds, mark }: OriginProps) {
  const held = new Set<string>(sources.map((source) => source.id));
  const untitled = documentIds.filter((id) => !held.has(id)).length;
  if (sources.length === 0 && untitled === 0) return mark(sources);
  const rest = sources.slice(TITLED);
  return (
    <ul className="flex flex-col gap-1">
      {sources.slice(0, TITLED).map((source) => {
        const card = cards[source.number - 1];
        const uri = card?.uri ?? null;
        const href = uri === null ? null : safeHref(uri);
        const title = card?.title ?? source.id;
        return (
          <li key={source.id} className="flex items-start gap-2">
            {mark([source])}
            <span className="min-w-0 break-words">
              {href === null ? (
                title
              ) : (
                <a className={GHOST_LINK} href={href} rel="noreferrer">
                  {title}
                </a>
              )}
            </span>
          </li>
        );
      })}
      {rest.length === 0 ? null : (
        <li className="flex flex-wrap items-center gap-2">
          <span>{`${String(rest.length)} more:`}</span>
          {rest.map((source) => (
            <span key={source.id}>{mark([source])}</span>
          ))}
        </li>
      )}
      {untitled === 0 ? null : (
        <li className="text-muted-foreground">
          {untitled === 1
            ? '1 document is recorded, but this release does not give its title.'
            : `${String(untitled)} documents are recorded, but this release does not give their titles.`}
        </li>
      )}
    </ul>
  );
}
