/** The words of one attribute key. `help` is null where the label says enough. */
export interface KeyWords {
  readonly label: string;
  readonly help: string | null;
}

const KNOWN: Readonly<Record<string, KeyWords>> = {
  v1_id: {
    label: 'Row in the v1 file',
    help: 'The row of this entity in the file of the first version.',
  },
  osm_id: { label: 'OpenStreetMap id', help: 'The identifier of this place in OpenStreetMap.' },
  source_urls: {
    label: 'Source addresses',
    help: 'The web addresses where the import found this entity.',
  },
  position_precision: {
    label: 'Position precision',
    help: 'How close the stored position is to the real place.',
  },
  imo: {
    label: 'IMO number',
    help: 'The seven-digit number of a ship in the register of the IMO.',
  },
  teu_capacity: {
    label: 'TEU capacity',
    help: 'The number of 20-foot containers the ship carries.',
  },
  coal_stock_t: { label: 'Coal stock (tonnes)', help: null },
  share_pct: { label: 'Share (%)', help: null },
  designation_status: {
    label: 'Status of the designation',
    help: 'The legal effect of the designation on the day of the read of its source.',
  },
  list_entry_id: {
    label: 'Entry in the official list',
    help: 'The identifier of the entry, as the official list file writes it.',
  },
};

const VALUE_HELP: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  position_precision: {
    exact: 'The position is on the real place.',
    approximate: 'The position is near the real place, and not on it.',
    inherited: 'The position is the position of a parent entity.',
  },
  designation_status: {
    in_force: 'The designation has its legal effect.',
    removed: 'The authority ended the designation, or did not renew it.',
    annulled: 'A final decision of a court voided the designation.',
  },
};

/** The rule for a key that the table does not hold (M11): each underscore becomes a space, and
 * the first letter becomes a capital. */
export function keyLabel(key: string): string {
  const words = key.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Departure: three exports, one job. A key and a value of that key say one fact in the same words.

/** The label and the short help of an attribute key. A screen prints the key itself in a
 * secondary place. */
export function keyWords(key: string): KeyWords {
  // An own key only: "constructor" is an attribute key, not a member of every object.
  return (
    (Object.hasOwn(KNOWN, key) ? KNOWN[key] : undefined) ?? { label: keyLabel(key), help: null }
  );
}

/** The short help of a word that an attribute states, such as "approximate", or null. */
export function valueHelp(key: string, value: string): string | null {
  const values = Object.hasOwn(VALUE_HELP, key) ? VALUE_HELP[key] : undefined;
  return values !== undefined && Object.hasOwn(values, value) ? (values[value] ?? null) : null;
}
