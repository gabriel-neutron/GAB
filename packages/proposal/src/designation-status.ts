/** The status of a designation (#1571): two attributes of a `designated_by` relation. The interval
 * of the relation gives the days, and the status gives the reason: a removed designation and an
 * annulled one both have an end, and only the status keeps them apart. */

/** The key of the status, on a `designated_by` relation. */
export const DESIGNATION_STATUS_KEY = 'designation_status';

/** THE LIST OF THE STATUSES IS HERE. Each one is the legal effect on the day of the read:
 * - `in_force`: the designation has its effect. An annulment that is not final, or whose effects
 *   the court maintains, is still `in_force`.
 * - `removed`: the authority ended the designation by its own act, or did not renew it.
 * - `annulled`: a final decision of a court voided the designation.
 * A party that an authority lists again after an end has a new relation. */
export const DESIGNATION_STATUSES = ['in_force', 'removed', 'annulled'] as const;

export type DesignationStatus = (typeof DESIGNATION_STATUSES)[number];

export const isDesignationStatus = (value: unknown): value is DesignationStatus =>
  DESIGNATION_STATUSES.some((one) => one === value);

/** The key of the identifier of the entry in the official list, on a `designated_by` relation, as
 * the list file writes it. The check of the statuses finds the entry again with it, so a name
 * never decides a status. */
export const LIST_ENTRY_KEY = 'list_entry_id';

/** The official list files that the check reads. */
export type OfficialList = 'ofac_sdn' | 'uk_sanctions_list' | 'eu_fsf';

/** The list of an entry identifier, from its form: the ent_num of the OFAC SDN list (digits), the
 * Unique ID of the UK Sanctions List (as RUS0001), or the EU reference number of the consolidated
 * financial sanctions file (as EU.27.28). Null for another form. */
export const listOfEntry = (id: string): OfficialList | null => {
  if (/^\d+$/.test(id)) return 'ofac_sdn';
  if (/^[A-Z]{3}\d{4}$/.test(id)) return 'uk_sanctions_list';
  if (/^EU\.\d+(\.\d+)?$/.test(id)) return 'eu_fsf';
  return null;
};
