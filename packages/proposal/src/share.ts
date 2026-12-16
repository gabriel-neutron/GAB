/** The share of an ownership link in words. A relation holds the share in percent under
 * `share_pct`. GEM marks a share that it estimated with its "share imputed" flag, which the load
 * keeps under `share_imputed`. */

/** The key of the share in percent, on a relation. */
export const SHARE_KEY = 'share_pct';

/** The key of the GEM flag that says that GEM estimated the share. */
export const SHARE_IMPUTED_KEY = 'share_imputed';

/** The words that mark a share that GEM estimated. A reader never reads an estimate as a
 * published fact. */
export const ESTIMATED_BY_GEM = 'estimated by GEM';

type HeldAttrs = Readonly<Record<string, { readonly v: unknown } | undefined>>;

/** The share of a relation in words, for example "share 40.4%" or "share 40.4%, estimated by
 * GEM". Null when the relation holds no share. */
export const shareWords = (attrs: HeldAttrs): string | null => {
  const share = attrs[SHARE_KEY]?.v;
  const estimated = attrs[SHARE_IMPUTED_KEY]?.v === true;
  // A register table gives the share as text, such as "38.37": a plain decimal number reads as
  // the number, and other words give no share.
  const number =
    typeof share === 'string' && /^\d+(\.\d+)?$/.test(share.trim()) ? Number(share) : share;
  const amount =
    typeof number === 'number' && Number.isFinite(number) ? `${String(number)}%` : null;
  if (amount === null) return estimated ? `share ${ESTIMATED_BY_GEM}` : null;
  return estimated ? `share ${amount}, ${ESTIMATED_BY_GEM}` : `share ${amount}`;
};

/** The key of the date of the document that states the share, on a relation (#1570). It is the day
 * that the document gives for the share, for example the reporting date of an annual report or
 * the date of a register extract. It is not the day of the read, which the document row holds. */
export const SHARE_DOCUMENT_DATE_KEY = 'share_document_date';

/** The older key of the same date: the day that the document gives for the share. Accepted
 * relations hold it from before the newer key, so a reader takes it when the newer key is absent. */
export const SHARE_AS_OF_KEY = 'share_as_of';

/** A date of a document: a year, a year and a month, or a day. Many reports give only a year. */
export const isDocumentDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(value);

/** The date of the document of a share: the newer key, or else the older key, or null. */
export const shareDateOf = (newer: unknown, older: unknown): string | null =>
  isDocumentDate(newer) ? newer : isDocumentDate(older) ? older : null;
