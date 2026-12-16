import { DESIGNATION_STATUS_KEY } from '@gab/proposal/designation-status';
import type { WriteRequest } from '@gab/proposal/request';

import { endBeforeEntryIntoForce } from './entry-into-force.ts';
import { EVENT_KIND, EVENT_PRECISION } from './event-rules.ts';
import { fold } from './excerpt.ts';

type Scalar = string | number | boolean;

/** One value of an act: the field that holds it, and the value. */
interface ActValue {
  readonly name: string;
  readonly value: Scalar;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;

// The words of a month in the languages of the corpus. A short form is a prefix of three letters.
// Russian and Ukrainian write a day with the month in the genitive: "2 мая 2019 г.".
const MONTHS: readonly (readonly string[])[] = [
  ['january', 'janvier', 'janv', 'январь', 'января', 'січня'],
  ['february', 'février', 'fevrier', 'févr', 'fevr', 'февраль', 'февраля', 'лютого'],
  ['march', 'mars', 'март', 'марта', 'березня'],
  ['april', 'avril', 'avr', 'апрель', 'апреля', 'квітня'],
  ['may', 'mai', 'май', 'мая', 'травня'],
  ['june', 'juin', 'июнь', 'июня', 'червня'],
  ['july', 'juillet', 'juil', 'июль', 'июля', 'липня'],
  ['august', 'août', 'aout', 'август', 'августа', 'серпня'],
  ['september', 'septembre', 'sept', 'сентябрь', 'сентября', 'вересня'],
  ['october', 'octobre', 'октябрь', 'октября', 'жовтня'],
  ['november', 'novembre', 'ноябрь', 'ноября', 'листопада'],
  ['december', 'décembre', 'decembre', 'декабрь', 'декабря', 'грудня'],
];

const monthOf = (word: string): number | null => {
  const lower = word.toLowerCase().replace(/\.$/u, '');
  const index = MONTHS.findIndex((names) =>
    names.some((name) => name === lower || (lower.length >= 3 && name.startsWith(lower))),
  );
  return index === -1 ? null : index + 1;
};

// The English short forms of a month. With no year, a month is a full name, or one of these with
// a capital ("Jan. 7"), so "Article 5 may apply" or "Лист 2" states no day.
const SHORT_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
];

const strictMonthOf = (word: string): number | null => {
  const lower = word.toLowerCase().replace(/\.$/u, '');
  if (word === 'may') return null;
  const full = MONTHS.findIndex((names) => names.includes(lower));
  if (full !== -1) return full + 1;
  return /^\p{Lu}/u.test(word) && SHORT_MONTHS.includes(lower) ? monthOf(lower) : null;
};

const dayText = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

// Between the day and the month: a space, "of", a comma or a hyphen ("2nd of May, 2019",
// "02-May-2019"). Between the month and the year: a space, a comma or a hyphen.
const WORD_DAY =
  /(?<!\d)(\d{1,2})(?:st|nd|rd|th|er)?(?:\s+of\s+|\s*,\s*|\s+|-)([\p{L}.]+)(?:\s*,\s*|\s+|-)(\d{4})(?!\d)/gu;
const WORD_MONTH_FIRST = /([\p{L}.]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?!\d)/gu;
// A day with no year: "Jan. 7", "June 28th", "7 January", "28 июня". It takes the year of the
// publication day, as a night does, and the check then marks the item disputed. A year after it
// makes the forms above match, never these.
// A news dateline is the day of the report, not of the event, so a day before an agency mark
// ("Feb 24 (Reuters)", "February 24. /TASS/", "24 февраля. /ТАСС/") states no day.
const NO_YEAR = String.raw`(?!\p{L})(?!(?:\s*,\s*|\s+|-)\d{4}(?!\d))(?!\.?\s*[(/])`;
const MONTH_DAY_NO_YEAR = new RegExp(
  String.raw`(?<!\p{L})(\p{L}+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)${NO_YEAR}`,
  'gu',
);
const DAY_MONTH_NO_YEAR = new RegExp(
  String.raw`(?<![\d.,/-])(\d{1,2})(?:st|nd|rd|th|er)?(?:\s+of\s+|\s+)(\p{L}+)\.?${NO_YEAR}`,
  'gu',
);
// A Ukrainian night: "у ніч на 15 травня". The night starts on the day before the day that it
// names, so it states two days. The year is the one that the text gives, or else the year of the
// publication date of the document.
const NIGHT_DAY = /(?<!\p{L})у\s+ніч\s+на\s+(\d{1,2})\s+([\p{L}]+)(?:\s+(\d{4})(?!\d))?/giu;
// An English night with two days: "on the night of September 5 to 6", "overnight on September 5
// to 6", with a year or not. The second day must be the day after the first.
// shortcut: no "night of 5 to 6 September" and no night over the end of a month; add them when a
// stored excerpt needs them.
const NIGHT_OF =
  /(?<!\p{L})(?:night\s+of|overnight\s+on)\s+([\p{L}.]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|–)\s*(\d{1,2})(?!\d)(?:st|nd|rd|th)?(?:,?\s+(\d{4})(?!\d))?/giu;
// A news dateline with no year, "MOSCOW, Feb 24 (Reuters) -" or "Sept 17 (Reuters) -", at the start
// of a line. With a night word in the cited text, it states the night that ends on that day
// (decided by the expert panel), and only for the days of an event with the precision night. The
// dateline alone states no day: it is the day of the report, and not of the event. "Saturday
// night" or "last night" names another night, so it is no night word.
// shortcut: no "on Monday"; add it when a stored excerpt needs it.
const DATELINE =
  /^\s*(?:[A-Z][A-Z .'/-]+,\s+)?(\p{Lu}\p{Ll}{2,8})\.?\s+(\d{1,2})\s+\((?:Reuters|AP|AFP)\)/gmu;
const NIGHT_WORD = /\b(?:overnight|(?<!(?:day|last|tomorrow)\s+)night(?:time)?)\b/iu;
// A word that names a day by its distance from the publication day: "yesterday", "tonight".
// shortcut: no "on Monday", "the day before yesterday" or a night of two days; add them when a
// stored excerpt needs them.
const RELATIVE_DAYS: readonly (readonly [RegExp, number])[] = [
  [/(?<!\p{L})(?:yesterday|вчора|учора|вчера)(?!\p{L})/iu, -1],
  [/(?<!\p{L})(?:today|tonight|сьогодні|сегодня)(?!\p{L})/iu, 0],
];
const NUMERIC_DAY = /(?<![\d.,/-])(\d{1,4})([./-])(\d{1,2})\2(\d{1,4})(?![\d.,/-]?\d)/gu;

// Origin: decided. A day with dots, 05.03.2024, is day, month and year in each country that
// writes it so (the EU, Russia). 03/04/2024 is the third of April in Europe and the fourth of
// March in the United States, and the text does not say which: such a day states neither, so a
// value with it is not stated. A part above 12 can only be the day. The FCDO UK Sanctions List
// writes each date as day, month and year (ADR 0024), so a passage of it reads 03/04/2024 as
// day/month.
const numericDays = (
  first: string,
  mark: string,
  second: string,
  third: string,
  dayFirst: boolean,
): string[] => {
  if (first.length === 4) return [dayText(Number(first), Number(second), Number(third))];
  if (third.length !== 4) return [];
  const [one, two, year] = [Number(first), Number(second), Number(third)];
  if (mark === '.' || (dayFirst && mark === '/')) return [dayText(year, two, one)];
  if (one > 12) return [dayText(year, two, one)];
  if (two > 12) return [dayText(year, one, two)];
  return one === two ? [dayText(year, one, one)] : [];
};

const isRealDay = (year: number, month: number, day: number): boolean => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    year >= 1 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

// Origin: decided, not calibrated. A 29 February is at most eight years back, and a text speaks of
// a day in the past few years.
const MOST_YEARS_BACK = 8;

// The year of a day that the text writes with no year: the latest year that puts the day on or
// before the publication day. A text never speaks of a day to come. A day that some years lack
// (29 February) takes the latest year that has it.
const yearBefore = (day: number, month: number, published: string): number | null => {
  const [year = 0] = published.split('-').map(Number);
  for (let candidate = year; candidate > year - MOST_YEARS_BACK; candidate -= 1)
    if (isRealDay(candidate, month, day) && dayText(candidate, month, day) <= published)
      return candidate;
  return null;
};

// The two days of a night that ends on the given day, or none when the year or the day is unknown.
// The date is checked, so "31 червня" states nothing. A night that ends on 1 January starts on
// 31 December of the previous year. A year that the text writes always wins over the publication
// day.
const nightDays = (
  day: number,
  month: number | null,
  written: string | undefined,
  publishedOn: string | undefined,
): string[] => {
  if (month === null) return [];
  const year =
    written !== undefined
      ? Number(written)
      : publishedOn !== undefined && DAY.test(publishedOn)
        ? yearBefore(day, month, publishedOn)
        : null;
  if (year === null || !isRealDay(year, month, day)) return [];
  const end = new Date(Date.UTC(year, month - 1, day));
  const start = new Date(end.getTime() - 86_400_000);
  const text = (date: Date): string =>
    dayText(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  return [text(start), text(end)];
};

/** Options of the check. */
export interface StatedOptions {
  /** The day when the document was published, in the form of the record. A date with no year
   * takes its year from it. With no such day, a date with no year states nothing. */
  readonly publishedOn?: string | undefined;
  /** Each passage comes from the FCDO UK Sanctions List, so a date with slashes is day/month. */
  readonly dayFirst?: boolean | undefined;
}

// Code reads a night from a news dateline only for an event with the precision night.
type DayOptions = StatedOptions & { readonly nightEvent?: boolean };

const isNightEvent = (act: WriteRequest): boolean =>
  act.op === 'create_entity' && act.type === 'event' && act.attrs?.[EVENT_PRECISION]?.v === 'night';

/** Each day that a text states, in the form of the record. A day with two readings (03/04/2024)
 * states no day, because the text does not say which one it means. */
const daysIn = (
  text: string,
  { publishedOn, dayFirst = false, nightEvent = false }: DayOptions,
): Set<string> => {
  const found = new Set<string>();
  for (const [, day, word, written] of text.matchAll(NIGHT_DAY))
    for (const night of nightDays(Number(day), monthOf(word ?? ''), written, publishedOn))
      found.add(night);
  for (const [, word, first, last, written] of text.matchAll(NIGHT_OF))
    if (Number(first) + 1 === Number(last))
      for (const night of nightDays(Number(last), monthOf(word ?? ''), written, publishedOn))
        found.add(night);
  if (nightEvent && NIGHT_WORD.test(text))
    for (const [, word, day] of text.matchAll(DATELINE))
      for (const night of nightDays(Number(day), monthOf(word ?? ''), undefined, publishedOn))
        found.add(night);
  for (const [, day, word, year] of text.matchAll(WORD_DAY)) {
    const month = monthOf(word ?? '');
    if (month !== null) found.add(dayText(Number(year), month, Number(day)));
  }
  for (const [, word, day, year] of text.matchAll(WORD_MONTH_FIRST)) {
    const month = monthOf(word ?? '');
    if (month !== null) found.add(dayText(Number(year), month, Number(day)));
  }
  if (publishedOn !== undefined && DAY.test(publishedOn)) {
    const add = (day: number, word: string): void => {
      const month = strictMonthOf(word);
      const year = month === null ? null : yearBefore(day, month, publishedOn);
      if (month !== null && year !== null) found.add(dayText(year, month, day));
    };
    for (const [, word = '', day] of text.matchAll(MONTH_DAY_NO_YEAR)) add(Number(day), word);
    for (const [, day, word = ''] of text.matchAll(DAY_MONTH_NO_YEAR)) add(Number(day), word);
    // A relative word counts only when the passage writes no day: with a written day, the
    // word may speak of another time ("today it said last week").
    if (found.size === 0)
      for (const [pattern, back] of RELATIVE_DAYS)
        if (pattern.test(text)) {
          const date = new Date(Date.parse(publishedOn) + back * 86_400_000);
          found.add(dayText(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()));
        }
  }
  for (const [, first = '', mark = '', second = '', third = ''] of text.matchAll(NUMERIC_DAY))
    for (const day of numericDays(first, mark, second, third, dayFirst)) found.add(day);
  return found;
};

// A space between two groups of digits joins them only when the group after it holds three
// digits: "41 200" is one number, and "2024 41" is two.
const NUMBER = /\d+(?:[\s'\u00A0\u202F](?=\d{3}(?!\d))\d{3}|[,.](?=\d)\d+)*/gu;

// The first group of a grouped number: one to three digits, and no zero in front.
const FIRST_GROUP = /^[1-9]\d{0,2}$/u;

const isGrouping = (groups: readonly string[]): boolean =>
  FIRST_GROUP.test(groups[0] ?? '') && groups.slice(1).every((group) => /^\d{3}$/u.test(group));

// Origin: decided. A written number has one reading, two, or none. "1,234" is a thousand and more
// in English and a little more than one in French, and "1.000" is a thousand in German and one in
// English. Such a number gives its two readings, and a value passes only when it is one of them:
// the second model then checks the value against the page. Two different marks, or one mark that
// comes back, give one reading.
const readingsOf = (written: string): number[] => {
  const plain = written.replace(/[\s'\u00A0\u202F]/gu, '');
  const marks = plain.replace(/[^,.]/gu, '');
  const last = marks.at(-1);
  if (last === undefined) return [Number(plain)].filter(Number.isFinite);
  const other = last === ',' ? '.' : ',';
  const parts = plain.split(last);
  if (parts.length > 2)
    return marks.includes(other) || !isGrouping(parts) ? [] : [Number(parts.join(''))];
  const [whole = '', fraction = ''] = parts;
  if (marks.includes(other)) {
    const groups = whole.split(other);
    return isGrouping(groups) ? [Number(`${groups.join('')}.${fraction}`)] : [];
  }
  if (fraction.length === 3 && FIRST_GROUP.test(whole))
    return [Number(`${whole}${fraction}`), Number(`${whole}.${fraction}`)];
  return [Number(`${whole}.${fraction}`)].filter(Number.isFinite);
};

// Two passages are two texts. One line break between them would join a number that ends a passage
// to a number that starts the next one ("59172" and "243.8" would read as one number), and two
// line breaks never join.
const joinPassages = (passages: readonly string[]): string => passages.join('\n\n');

// A row of a table can hold a note number and two columns that a single space parts: "4 443 357
// 357 801" is the note 4, then 443 357 and 357 801. So a run of groups that spaces part also gives
// the two halves of each cut into two columns of two groups or more. A column starts with a group
// of three digits and no zero first. The cut skips a first group of another form (a note number
// such as "4" or "5.3"), or it keeps a first group of three digits ("525 550 485 923"). So "1 200 000" and
// "1 200 000 000 000" never state 200 000, and "1 000 000" never states 1 000.
// shortcut: a cut into two columns is not sure: "25 431 878 612 000" gives 612 000, and
// "123 456 789 012" gives 123 456 and 789 012; the second model reads the page and disputes it. Read the columns when this shows.
const SPACE = /[\s'\u00A0\u202F]/u;
const COLUMN_START = /^[1-9]\d{2}$/u;
const writtenReadings = (written: string): number[] => {
  const groups = written.split(SPACE);
  const start = COLUMN_START.test(groups[0] ?? '') ? 0 : 1;
  const runs = [written];
  for (let cut = start + 2; cut <= groups.length - 2; cut += 1)
    if (COLUMN_START.test(groups[start] ?? '') && COLUMN_START.test(groups[cut] ?? ''))
      runs.push(groups.slice(start, cut).join(' '), groups.slice(cut).join(' '));
  return runs.flatMap(readingsOf);
};

const numbersIn = (text: string): number[] =>
  [...text.matchAll(NUMBER)].flatMap(([written]) => writtenReadings(written));

// A minus sign that stands after no letter and no digit, or a word that says minus, makes the
// number after it negative. "3-5" is a range, and "ID-5" is a name: neither one states -5.
const SIGNED = new RegExp(
  `(?:(?<![\\p{L}\\d])[-\u2212]\\s?|(?<!\\p{L})(?:minus|moins|negative|négatif|negatif)\\s+)(${NUMBER.source})`,
  'giu',
);

const negativesIn = (text: string): number[] =>
  [...text.matchAll(SIGNED)].flatMap(([, written = '']) =>
    writtenReadings(written).map((reading) => -reading),
  );

const sameNumber = (left: number, right: number): boolean =>
  Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right));

// Case, accents and white space are made the same.
const plainText = (text: string): string => fold(text).text.toLowerCase().replace(/\p{M}/gu, '');

// The words and the numbers of a text. A number keeps its marks, so "1,000" and "1.000" are two
// different words.
const wordsOf = (text: string): string[] => plainText(text).match(/\d+(?:[.,]\d+)*|\p{L}+/gu) ?? [];

const isDigit = (point: string | undefined): boolean => point !== undefined && /\d/u.test(point);

// The words that state a yes or a no, in the languages of the corpus.
const YES_NO: Readonly<Record<'true' | 'false', readonly string[]>> = {
  true: ['yes', 'true', 'oui', 'vrai'],
  false: ['no', 'false', 'non', 'faux'],
};

// The words of the value stand side by side in the passage, whole, and a sign between them is
// free, so "Rosneft PJSC" stands in "ROSNEFT, PJSC" and "SA" stands in "S.A.". A part of a word
// states nothing, so "100" does not stand in "1000". Two numbers never join: "1 000" does not
// state "1000" as a word, and the check of a number reads it.
const statesWords = (value: string, passage: string): boolean => {
  const wanted = wordsOf(value).join('');
  if (wanted === '') return false;
  const words = wordsOf(passage);
  return words.some((_, first) => {
    let joined = '';
    for (let at = first; at < words.length && joined.length < wanted.length; at += 1) {
      const word = words[at] ?? '';
      if (isDigit(joined.at(-1)) && isDigit(word[0])) return false;
      joined += word;
    }
    return joined === wanted;
  });
};

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const NUMERIC_TEXT = /^-?[\d\s,.'\u00A0\u202F]+$/u;

// The value stands in the passage as one whole token: no letter and no digit touches it, and no
// sign that joins it to a letter or a digit. So an identifier with a hyphen, as "30616-4", stands
// in "(military unit 30616-4)", but not in "30616-45", "30616-4-1" or "30616-4:1". A space or an
// apostrophe before or after a digit can group the digits of one number, so "A 1 000" does not
// stand in "A 1 000 000". A value of digits and marks only is a number, and the check of a number
// reads it. A value with no letter and no digit states nothing.
const statesToken = (value: string, passage: string): boolean => {
  const wanted = plainText(value).trim();
  if (!/[\p{L}\d]/u.test(wanted) || NUMERIC_TEXT.test(wanted)) return false;
  const before = /^\d/u.test(wanted) ? String.raw`(?<!\d[\s'])` : '';
  const after = /\d$/u.test(wanted) ? String.raw`(?![\s']\d)` : '';
  return new RegExp(
    String.raw`(?<![\p{L}\d])(?<![\p{L}\d][^\s\p{L}\d])${before}${escaped(wanted)}(?![\p{L}\d])(?![^\s\p{L}\d][\p{L}\d])${after}`,
    'u',
  ).test(plainText(passage));
};

// A written date becomes one word, so "14 August 2025" and "August 14, 2025" are the same words
// inside a longer value such as "OFAC action of 14 August 2025".
const withDayWords = (text: string): string => {
  const word = (match: string, month: string | undefined, day: string, year: string): string => {
    const number = strictMonthOf(month ?? '');
    return number === null
      ? match
      : `day${dayText(Number(year), number, Number(day)).replaceAll('-', '')}`;
  };
  return text
    .replace(WORD_DAY, (match, day: string, month: string, year: string) =>
      word(match, month, day, year),
    )
    .replace(WORD_MONTH_FIRST, (match, month: string, day: string, year: string) =>
      word(match, month, day, year),
    );
};

const stated = (value: Scalar, passage: string, options: DayOptions): boolean => {
  if (typeof value === 'boolean') {
    const words = wordsOf(passage);
    return YES_NO[value ? 'true' : 'false'].some((word) => words.includes(word));
  }
  if (typeof value === 'number')
    return (value < 0 ? negativesIn(passage) : numbersIn(passage)).some((found) =>
      sameNumber(found, value),
    );
  if (DAY.test(value) && daysIn(passage, options).has(value)) return true;
  if (statesWords(value, passage) || statesWords(withDayWords(value), withDayWords(passage)))
    return true;
  if (statesToken(value, passage)) return true;
  const asNumber = readingsOf(value);
  return (
    /^[\d\s,.'\u00A0\u202F-]+$/u.test(value) &&
    asNumber.some((reading) => numbersIn(passage).some((found) => sameNumber(found, reading)))
  );
};

// The kind and the precision of an event are words of a closed list, and a page never states them
// in that form.
const WORDS_OF_A_LIST: readonly string[] = [EVENT_KIND, EVENT_PRECISION];

// The kind of an asset is a word of the closed list ASSET_KINDS too ("refinery", "lng_plant"),
// and propose refuses another word. A page writes "oil refinery" or "НПЗ", never the word.
const ASSET_KIND = 'asset_kind';
// The status of a designation is a word of a closed list too, and propose refuses another word. A
// list line states the entry, never the word "in_force".
const WORDS_OF_PROPOSE: readonly string[] = [ASSET_KIND, DESIGNATION_STATUS_KEY];

const attributeValues = (
  attrs: Readonly<Record<string, { readonly v: unknown }>> | undefined,
  skipped: readonly string[] = [],
): ActValue[] =>
  Object.entries(attrs ?? {})
    .filter(([key]) => !WORDS_OF_PROPOSE.includes(key) && !skipped.includes(key))
    .flatMap(([key, held]) =>
      (Array.isArray(held.v) ? held.v : [held.v])
        .filter(
          (one): one is Scalar =>
            typeof one === 'string' || typeof one === 'number' || typeof one === 'boolean',
        )
        .map((one) => ({ name: `attrs.${key}`, value: one })),
    );

// The type of an entity or a relation is a word of the vocabulary, and a page never states it in
// that form. The two ends of a relation are identifiers. So neither one is read in the text.
const valuesOf = (act: WriteRequest): ActValue[] => {
  switch (act.op) {
    case 'create_entity':
      // The name of an event has a fixed form that the tool checks, and no page states it.
      return [
        ...(act.type === 'event' ? [] : [{ name: 'label', value: act.label }]),
        ...attributeValues(act.attrs, act.type === 'event' ? WORDS_OF_A_LIST : []),
      ];
    case 'create_relation':
      return [
        ...(act.validFrom === undefined ? [] : [{ name: 'validFrom', value: act.validFrom }]),
        ...(act.validTo === undefined ? [] : [{ name: 'validTo', value: act.validTo }]),
        ...attributeValues(act.attrs),
      ];
    case 'update_attrs':
      return attributeValues(act.attrs);
    // Code checks only that a cited passage holds the number of a figure (ADR 0031). It does not
    // check that the number is the figure of the period. The second model checks the period and
    // the unit (packages/mcp/src/check-prompt.md).
    case 'create_observation':
      return [{ name: 'value', value: act.value }];
    default:
      return [];
  }
};

const JURISDICTION_KEY = 'registration_jurisdiction';

// The spellings of a registration jurisdiction in the sources, by ISO 3166-1 code. The record
// holds the code. A source writes the name, so the code is stated by any of its spellings.
export const JURISDICTION_SPELLINGS: Readonly<Record<string, readonly string[]>> = {
  RU: ['RU', 'Russia', 'Russian Federation', 'Россия', 'Российская Федерация', 'РФ'],
  CY: ['CY', 'Cyprus', 'Republic of Cyprus', 'Кипр', 'Республика Кипр'],
};

const jurisdictionCode = (value: Scalar): string | null => {
  if (typeof value !== 'string') return null;
  const wanted = plainText(value).trim();
  return (
    Object.entries(JURISDICTION_SPELLINGS).find(([, names]) =>
      names.some((name) => plainText(name) === wanted),
    )?.[0] ?? null
  );
};

/** The value of an identifier as the record holds it: a registration jurisdiction with a known
 * spelling is its ISO 3166-1 code, and each other value stays as it is. */
export const codedIdentifier = (key: string, value: string): string =>
  key === JURISDICTION_KEY ? (jurisdictionCode(value) ?? value) : value;

/** The act with each registration jurisdiction of an entity that has a known spelling written as
 * its ISO 3166-1 code, so "Russia" and "Russian Federation" become "RU". The cited passage keeps
 * the text of the source. A jurisdiction with no known spelling stays as it is, and a list keeps
 * each code once, in its first place. */
export const withCodedJurisdiction = <Act extends { readonly op: string }>(act: Act): Act => {
  if (act.op !== 'create_entity' && act.op !== 'update_attrs') return act;
  const { attrs, targetKind } = act as {
    readonly attrs?: Readonly<Record<string, { readonly v: unknown }>>;
    readonly targetKind?: string;
  };
  if (targetKind === 'relation') return act;
  const held = attrs?.[JURISDICTION_KEY];
  if (attrs === undefined || held === undefined) return act;
  const coded = (one: unknown): unknown =>
    typeof one === 'string' ? (jurisdictionCode(one) ?? one) : one;
  const v = Array.isArray(held.v)
    ? held.v.map(coded).filter((one, index, all) => all.indexOf(one) === index)
    : coded(held.v);
  return { ...act, attrs: { ...attrs, [JURISDICTION_KEY]: { ...held, v } } };
};

const statesJurisdiction = (code: string, passage: string): boolean =>
  (JURISDICTION_SPELLINGS[code] ?? []).some((name) => statesToken(name, passage));

/** The days of an act that a cited passage states only through the publication day: the passage
 * writes no year, and the year comes from the day of publication. */
export const daysFromPublication = (
  act: WriteRequest,
  passages: readonly string[],
  publishedOn: string | undefined,
  dayFirst = false,
): string[] => {
  if (publishedOn === undefined) return [];
  const text = joinPassages(passages);
  const nightEvent = isNightEvent(act);
  const alone = daysIn(text, { dayFirst, nightEvent });
  const deduced = daysIn(text, { publishedOn, dayFirst, nightEvent });
  return [
    ...new Set(
      [
        ...valuesOf(act),
        ...(act.op === 'update_relation' && act.validFrom !== undefined
          ? [{ name: 'validFrom', value: act.validFrom }]
          : []),
        ...(act.op === 'update_relation' && act.validTo !== undefined
          ? [{ name: 'validTo', value: act.validTo }]
          : []),
      ].flatMap(({ value }) =>
        typeof value === 'string' && deduced.has(value) && !alone.has(value) ? [value] : [],
      ),
    ),
  ];
};

// Origin: decided. A source rounds a decimal degree, and UN/LOCODE writes whole minutes, so a
// coordinate is stated when the text holds it to within one minute of arc.
const COORDINATE_TOLERANCE = 1 / 60;

// A degree from its degrees, minutes and seconds. A minute or a second can have a decimal comma.
const degreesOf = (degrees = '0', minutes = '0', seconds = '0'): number =>
  Number(degrees) +
  Number(minutes.replace(',', '.')) / 60 +
  Number(seconds.replace(',', '.')) / 3600;

// A coordinate that a text writes. A letter N, S, E or W after it gives the axis and the sign:
// N and S are the latitude, E and W are the longitude, and S and W are negative. A coordinate with
// no letter has no axis, and it states either axis with either sign.
interface Coordinate {
  degrees: number;
  axis?: 'latitude' | 'longitude';
  negative?: boolean;
}

const HEMISPHERES: Record<string, Pick<Coordinate, 'axis' | 'negative'>> = {
  N: { axis: 'latitude', negative: false },
  S: { axis: 'latitude', negative: true },
  E: { axis: 'longitude', negative: false },
  W: { axis: 'longitude', negative: true },
};

// A coordinate from its degree and its letter, if the text writes one.
const coordinateOf = (degrees: number, letter?: string): Coordinate => ({
  degrees,
  ...(letter === undefined ? {} : HEMISPHERES[letter]),
});

// The letter that can follow a decimal degree or a degree sign form (59.6667 N, 59°40′ N).
const LETTER = String.raw`(?:\s?([NSEW])\b)?`;

// Each coordinate that a text writes: a decimal degree (59.6667), the degrees, minutes and seconds
// of UN/LOCODE and of a port register (5940N, 0580907E), and degrees, minutes and seconds with
// signs (59°40′, 60°20,02′, 69°03′11″), and the nautical form (60-20.02N). A Latin letter after a coordinate gives its hemisphere.
// shortcut: a Cyrillic letter (с.ш., в.д.) is not read, so such a coordinate has no axis and no
// sign; read it when a source south of the equator or west of Greenwich is cited in Russian.
const coordinatesIn = (text: string): Coordinate[] => [
  // A decimal point can follow a CSV comma (Oblast,60.5233,28.1301), but a decimal comma cannot.
  // shortcut: a thousands comma (1,059.40) also gives 59.4; refuse it when a cited price or
  // tonnage states a false coordinate.
  ...Array.from(
    text.matchAll(new RegExp(String.raw`(?<![\d.])(\d{1,3})\.(\d+)${LETTER}`, 'gu')),
    (one) => coordinateOf(Number(`${one[1] ?? ''}.${one[2] ?? ''}`), one[3]),
  ),
  ...Array.from(
    text.matchAll(new RegExp(String.raw`(?<![\d.,])(\d{1,3}),(\d+)${LETTER}`, 'gu')),
    (one) => coordinateOf(Number(`${one[1] ?? ''}.${one[2] ?? ''}`), one[3]),
  ),
  ...Array.from(text.matchAll(/(?<!\d)(\d{2,3})(\d{2})(\d{2})?\s?([NSEW])\b/gu), (one) =>
    coordinateOf(degreesOf(one[1], one[2], one[3]), one[4]),
  ),
  // The nautical form has hyphens and then the hemisphere letter (60-20.02N, 028-07-30E).
  // The letter is required, so a range such as "60-20" states no point. Minutes stay under 60.
  ...Array.from(
    text.matchAll(
      /(?<![\d.,-])(\d{1,3})-([0-5]?\d(?:[.,]\d+)?)(?:-([0-5]?\d(?:[.,]\d+)?))?\s?([NSEW])\b/gu,
    ),
    (one) => coordinateOf(degreesOf(one[1], one[2], one[3]), one[4]),
  ),
  // A Russian page can write a Cyrillic or a Latin letter o in place of the degree sign (60о20′).
  // A letter o, and an ordinal sign º, are a degree sign only when minutes with a sign follow
  // them, so "60 of" and "28º aniversario" state no degree.
  ...Array.from(
    text.matchAll(
      new RegExp(
        String.raw`(?<!\d)(\d{1,3})(?:\s*°|(?:\s*[º˚]|[оo])(?=\s*\d{1,2}(?:[.,]\d+)?\s*['′’´]))\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′’´](?:\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|''|′′))?)?${LETTER}`,
        'gu',
      ),
    ),
    (one) => coordinateOf(degreesOf(one[1], one[2], one[3]), one[4]),
  ),
];

// The place that an act gives to a new entity or to an entity of the record: the two coordinates
// of a point. Code reads no other shape in a text, so another shape is unstated, and the operator
// compares it with the page.
const placeValues = (act: WriteRequest): ActValue[] => {
  if (
    (act.op !== 'update_entity' && act.op !== 'create_entity') ||
    act.geom === undefined ||
    act.geom === null
  )
    return [];
  if (act.geom.type !== 'Point') return [{ name: 'geom', value: act.geom.type }];
  const [lon = Number.NaN, lat = Number.NaN] = act.geom.coordinates;
  return [
    { name: 'geom.longitude', value: lon },
    { name: 'geom.latitude', value: lat },
  ];
};

const statesCoordinate = (named: ActValue, coordinates: readonly Coordinate[]): boolean => {
  const { value } = named;
  if (typeof value !== 'number') return false;
  const axis = named.name === 'geom.latitude' ? 'latitude' : 'longitude';
  return coordinates.some((one) => {
    if (one.axis === undefined)
      return Math.abs(one.degrees - Math.abs(value)) <= COORDINATE_TOLERANCE;
    if (one.axis !== axis) return false;
    const signed = one.negative === true ? -one.degrees : one.degrees;
    return Math.abs(signed - value) <= COORDINATE_TOLERANCE;
  });
};

/** The values of an act that no cited passage states, in any form of that value. */
export const unstatedValues = (
  act: WriteRequest,
  passages: readonly string[],
  options: StatedOptions = {},
): ActValue[] => {
  const text = joinPassages(passages);
  const coordinates = coordinatesIn(text);
  return [
    ...valuesOf(act).filter((named) => {
      const code =
        named.name === `attrs.${JURISDICTION_KEY}` ? jurisdictionCode(named.value) : null;
      if (code !== null && statesJurisdiction(code, text)) return false;
      return !stated(named.value, text, { ...options, nightEvent: isNightEvent(act) });
    }),
    ...placeValues(act).filter((named) => !statesCoordinate(named, coordinates)),
  ];
};

/** The name of a bound of a relation. */
export type BoundName = 'validFrom' | 'validTo';

/** The act with no value for each bound that `dropped` names. */
export const withoutBounds = <
  Act extends { validFrom?: string | undefined; validTo?: string | undefined },
>(
  act: Act,
  dropped: readonly DroppedName[],
): Act => {
  const kept = { ...act };
  if (dropped.includes('validFrom')) delete kept.validFrom;
  if (dropped.includes('validTo')) delete kept.validTo;
  return kept;
};

/** The name of a value of an act that code removes when no passage states it. */
export type DroppedName = BoundName | 'observed_on';

/** The relation types of a port call. */
export const PORT_CALL_TYPES = ['berthed_at', 'loads_at', 'discharges_at'] as const;

// The types whose claim key holds the day: the port calls and the ship-to-ship transfer.
const DAY_KEY_TYPES: readonly string[] = [...PORT_CALL_TYPES, 'sts_with'];

// The day of a port call or a transfer, when the act is one that gives one.
const callDayOf = (act: WriteRequest): { readonly v: unknown } | undefined =>
  act.op === 'create_relation' && DAY_KEY_TYPES.includes(act.type)
    ? act.attrs?.['observed_on']
    : undefined;

/** Is the day of a port call no single real day that a cited passage states? The day enters the
 * claim key of the call, so a guessed day, a month or a list would make a false second fact. */
export const unstatedCallDay = (
  act: WriteRequest,
  passages: readonly string[],
  options: StatedOptions = {},
): boolean => {
  const held = callDayOf(act);
  if (held === undefined) return false;
  const day = held.v;
  const parts = typeof day === 'string' ? DAY.exec(day) : null;
  if (typeof day !== 'string' || parts === null) return true;
  const [, year = '', month = '', date = ''] = parts;
  return !(
    isRealDay(Number(year), Number(month), Number(date)) &&
    daysIn(joinPassages(passages), options).has(day)
  );
};

/** The act with no day of a call, and no attributes when the day was the only one. */
export const withoutCallDay = <
  Act extends { readonly op: string; attrs?: Readonly<Record<string, unknown>> | undefined },
>(
  act: Act,
): Act => {
  const others = Object.entries(act.attrs ?? {}).filter(([key]) => key !== 'observed_on');
  const kept = { ...act };
  if (others.length === 0) delete kept.attrs;
  else Object.assign(kept, { attrs: Object.fromEntries(others) });
  return kept;
};

/** A passage names a provision when it names a directive, an annex or an article by its number.
 * A type change of a relation rests on that provision. */
export const namesProvision = (passages: readonly string[]): boolean =>
  /\b(directive\s+\d+|annex\s+(?:[ivxlc]+|\d+)\b|articles?\s+\d+)/i.test(joinPassages(passages));

/** The two bounds of a relation. Each one is a day that a cited passage states, or it is not
 * proposed: a bound that no passage states is removed from the act, and `dropped` names it. The
 * other values of the act stay, and an unstated one marks the item as disputed. The start or the
 * end that an act gives to a relation of the record is the whole act, so it stays, and `dropped`
 * names it. */
export const statedBounds = (
  act: WriteRequest,
  passages: readonly string[],
  options: StatedOptions = {},
): { readonly act: WriteRequest; readonly dropped: BoundName[] } => {
  const text = joinPassages(passages);
  if (act.op !== 'create_relation' && act.op !== 'update_relation') return { act, dropped: [] };
  const dropped = (['validFrom', 'validTo'] as const).filter((name) => {
    const day = act[name];
    if (day === undefined) return false;
    // A named end rule is the only way to state the end: code computes it from one passage.
    if (name === 'validTo' && act.op === 'update_relation' && act.endRule !== undefined)
      return !endBeforeEntryIntoForce(day, passages);
    return !stated(day, text, options);
  });
  return { act: act.op === 'update_relation' ? act : withoutBounds(act, dropped), dropped };
};
