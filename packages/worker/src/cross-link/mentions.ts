// Departure: several exports, one job. Each function finds where the stored text names an entity of
// the record. All of them are pure, so a test needs no database and no model.

/** One entity of the record, as the cross-link command reads it. */
export interface Subject {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  /** Each attribute as the record holds it: `{ key: { v: value } }`. */
  readonly attrs: Readonly<Record<string, unknown>>;
}

/** One entity of the record that a passage names. */
export interface Known {
  readonly id: string;
  readonly type: string;
  readonly label: string;
}

/** One part of a stored page, around the words that name the subject. */
export interface Passage {
  readonly document: string;
  readonly page: number;
  readonly title: string;
  readonly text: string;
}

// Origin of the numbers: decided, not calibrated. A needle below six characters is a common word
// or a short code, and it matches text that does not name the entity.
const MIN_NEEDLE = 6;
const MAX_NEEDLES = 8;

// The attributes that hold another name of the entity, or a number that names it alone.
const NAME_KEYS = ['aliases', 'former_names', 'label_cyrillic', 'name_cyrillic'];
const NUMBER_KEYS = ['tax_id', 'registration_number', 'lei', 'imo_company_number'];

const lowered = (text: string): string => text.normalize('NFKC').toLowerCase().trim();

const valuesOf = (attrs: Subject['attrs'], key: string): string[] => {
  const held = attrs[key];
  if (typeof held !== 'object' || held === null || !('v' in held)) return [];
  const list: readonly unknown[] = Array.isArray(held.v) ? held.v : [held.v];
  return list.flatMap((one) =>
    typeof one === 'string' || typeof one === 'number' ? [String(one)] : [],
  );
};

// The sanctions lists write a person as "SURNAME, Given Middle". A press release writes the given
// name first, and often with no middle name.
const personForms = (label: string): string[] => {
  const [family, given, ...rest] = label.split(',').map((part) => part.trim());
  if (family === undefined || given === undefined || rest.length > 0 || given === '') return [];
  const [first = ''] = given.split(/\s+/u);
  return [`${given} ${family}`, `${first} ${family}`];
};

/** The words to look for in the stored text, in lower case: the names of the entity and the numbers
 * that name it alone. A vessel is named by its IMO number only, because a vessel name is often a
 * common word. */
export const needlesOf = (subject: Subject): string[] => {
  const names =
    subject.type === 'vessel'
      ? valuesOf(subject.attrs, 'imo')
      : [
          subject.label,
          ...(subject.type === 'person' ? personForms(subject.label) : []),
          ...NAME_KEYS.flatMap((key) => valuesOf(subject.attrs, key)),
          ...NUMBER_KEYS.flatMap((key) => valuesOf(subject.attrs, key)),
        ];
  const least = subject.type === 'vessel' ? 1 : MIN_NEEDLE;
  return [...new Set(names.map(lowered))]
    .filter((needle) => needle.length >= least)
    .slice(0, MAX_NEEDLES);
};

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** True when the words at this place do not continue a longer word or a longer number. */
export const standsAlone = (text: string, start: number, length: number): boolean => {
  const before = start === 0 ? '' : (text[start - 1] ?? '');
  const after = text[start + length] ?? '';
  return !WORD_CHARACTER.test(before) && !WORD_CHARACTER.test(after);
};

/** True when the text holds the needle as whole words. Both are in lower case. */
export const names = (text: string, needle: string): boolean => {
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1))
    if (standsAlone(text, at, needle.length)) return true;
  return false;
};

/** The entities that a name can find. An entity whose name is short, or is the name of a second
 * entity, is left out: such a name does not say which entity the text names. */
export const indexOf = (entities: readonly Subject[]): Map<string, Known> => {
  const byNeedle = new Map<string, Known | null>();
  for (const one of entities) {
    // A person is found by each form of the name, because a press release writes the given name
    // first.
    const forms =
      one.type === 'vessel'
        ? valuesOf(one.attrs, 'imo')
        : [one.label, ...(one.type === 'person' ? personForms(one.label) : [])];
    for (const needle of new Set(forms.map(lowered))) {
      if (needle.length < MIN_NEEDLE) continue;
      const held = byNeedle.get(needle);
      const same = held?.id === one.id;
      byNeedle.set(
        needle,
        held === undefined || same ? { id: one.id, type: one.type, label: one.label } : null,
      );
    }
  }
  const index = new Map<string, Known>();
  for (const [needle, known] of byNeedle) if (known !== null) index.set(needle, known);
  return index;
};

/** The entities of the index that the text names. A name inside a longer name that the text also
 * holds is left out: "Rosneft" does not match in "Rosneft Trading". */
export const knownIn = (text: string, index: ReadonlyMap<string, Known>): Known[] => {
  const low = lowered(text);
  const found: { readonly needle: string; readonly known: Known }[] = [];
  for (const [needle, known] of index) if (names(low, needle)) found.push({ needle, known });
  // A shorter name stays only when it stands somewhere outside each longer name.
  const longer = (needle: string): string[] =>
    found.map((one) => one.needle).filter((other) => other !== needle && other.includes(needle));
  return found
    .filter(({ needle }) => {
      const masks = longer(needle);
      if (masks.length === 0) return true;
      let rest = low;
      for (const mask of masks) rest = rest.split(mask).join(' ');
      return names(rest, needle);
    })
    .map((one) => one.known);
};
