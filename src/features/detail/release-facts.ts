import {
  GEOLOCATION_WORDS,
  isGeolocationMethod,
  NOT_STATED,
} from '@gab/proposal/geolocation-method';
import { eventsAt, type SiteEvent } from '@gab/release/event-lane';
import { permanentAddress } from '@gab/release/site-paths';
import type { SiteRelease } from '@gab/release/site-release';

/** One event of a site, and whether its actor has a page of its own. */
export interface EventLine {
  readonly event: SiteEvent;
  readonly actorKnown: boolean;
}

/** What a release adds to the page of one entity. */
export interface ReleaseFacts {
  /** The IMO number of the entity when it is a public vessel that has one. */
  readonly imo: string | null;
  /** The identifiers that a merge absorbed into this entity. */
  readonly merged: readonly string[];
  /** Who decided the entity and the licence of its row, as the release words them. Null where
   * the page reads the live record, because the live page words its own decision. */
  readonly label: { readonly origin: string; readonly licence: string } | null;
  /** The identifiers of the claims that the release holds about the entity: its values, and each
   * relation that starts or ends at it. A row links its claim page only when the release holds
   * the claim. */
  readonly claimIds: readonly string[];
  /** The permanent address of the entity, or null where the page reads the live record or the
   * identifier cannot be an address. */
  readonly address: string | null;
  /** How a source found the place of the entity, in words. Null when the entity has no place, or
   * when no source says how. */
  readonly location: string | null;
  /** The documents that back the name, the type and the place. The release can list a document and
   * hold no title for it. Empty where the page reads the live record. */
  readonly documentIds: readonly string[];
  /** The events of a site, or null where the page draws no events part. */
  readonly events: readonly EventLine[] | null;
}

// An identifier that cannot be a path has no permanent address, and the page still shows the entity.
function addressOf(base: string, id: string): string | null {
  try {
    return permanentAddress(base, 'entity', id);
  } catch {
    return null;
  }
}

const methodWords = (method: string | null | undefined): string | null => {
  if (method === null || method === undefined || !isGeolocationMethod(method)) return null;
  return method === NOT_STATED ? null : GEOLOCATION_WORDS[method];
};

/** The facts that the release holds about `entityId`. The events come from the release only, so a
 * page that reads the live record asks for none: the two would mix two dates. */
export function releaseFactsOf(
  release: SiteRelease,
  entityId: string,
  withEvents: boolean,
): ReleaseFacts {
  const events = withEvents ? eventsAt(release, entityId) : [];
  const row = withEvents ? release.entityById.get(entityId) : undefined;
  return {
    imo: release.imoOfVessel.get(entityId) ?? null,
    label: row === undefined ? null : { origin: row.originLabel, licence: row.licence },
    claimIds: (release.claimsAbout.get(entityId) ?? []).map((claim) => claim.id),
    documentIds: row?.documentIds ?? [],
    location: methodWords(row?.geolocationMethod),
    address: withEvents ? addressOf(release.manifest.iriBase, entityId) : null,
    merged: [...release.aliases].filter(([, survivor]) => survivor === entityId).map(([id]) => id),
    events:
      events.length > 0
        ? events.map((event) => ({
            event,
            actorKnown: event.actor !== null && release.entityById.has(event.actor.id),
          }))
        : null,
  };
}
