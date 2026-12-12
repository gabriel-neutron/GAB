// The three files of a release that the ownership test of the report reads (#1575, spec #1568; the
// method is Annex A.4 of the report). With them, a person counts again where each ownership chain
// ends from the files of the release only (`pnpm part5:counts`).

import { readFileSync } from 'node:fs';

import { z } from 'zod';

import type { ReleaseFile } from './csv-export.ts';
import { csvFile } from './csv-file.ts';
import type { ReleaseRecord } from './release-record.ts';

// shortcut: the reason of each chain that stays open is a file of the repository, because the
// record holds a search of a register only when it ends a chain (stop 4 or 5). A new run of the
// collection writes its coverage file over chain-coverage.json (the keys below; each other key is
// ignored). Move the reasons to the record when `record_nothing_found` takes a search that leaves
// the chain open.
const coverage = z
  .object({
    source: z.string(),
    date: z.string(),
    rows: z.array(
      z.object({
        id: z.uuid(),
        country: z.string(),
        searched: z.boolean(),
        register: z.string().nullable(),
        result: z.string(),
        reason: z.string().nullable(),
      }),
    ),
  })
  .parse(JSON.parse(readFileSync(new URL('./chain-coverage.json', import.meta.url), 'utf8')));

const withNote = (preamble: string, note: readonly string[]): string =>
  preamble === '' ? note.join('\n') : `${preamble}\n\n${note.join('\n')}`;

/** The register searches, the coverage of the open chains and the hidden owners. Each row is about
 * a party of the release. */
export const ownershipTestExport = (record: ReleaseRecord, preamble: string): ReleaseFile[] => {
  const held = new Map(record.entities.map((one) => [one.id, one.type]));
  return [
    {
      path: 'register-searches.csv',
      text: csvFile(
        withNote(preamble, [
          'Register searches table.',
          'One row for each search of a register for the owner of a party. case not_published: the register holds the party and does not publish its owner. case no_record: the register holds no record of the party.',
          'A row is a record of a search. It is no fact about the party. document_ids names the stored answer of the register when it is a public document.',
        ]),
        ['entity_id', 'case', 'register', 'searched_on', 'query', 'recorded_at', 'document_ids'],
        (record.registerSearches ?? []).map((one) => [
          one.entity_id,
          one.register_case,
          one.register,
          one.searched_on,
          one.query,
          one.recorded_at,
          one.documents.filter((id) => record.documents.has(id)).join(' '),
        ]),
      ),
    },
    {
      path: 'chain-coverage.csv',
      text: csvFile(
        withNote(preamble, [
          'Coverage of the open ownership chains.',
          'One row for each party whose ownership chain was open before the register searches: if a register was searched for its owner, the register, the result and the reason when the chain stays open.',
          `Source: ${coverage.source} State of ${coverage.date}. It is a file of the research and not a part of the record.`,
        ]),
        ['entity_id', 'country', 'searched', 'register', 'result', 'reason'],
        coverage.rows
          // A party that the release does not hold has no row.
          .filter((one) => held.has(one.id))
          .map((one) => [
            one.id,
            one.country,
            one.searched ? 'yes' : 'no',
            one.register ?? '',
            one.result,
            one.reason ?? '',
          ]),
      ),
    },
    {
      path: 'hidden-owners.csv',
      text: csvFile(
        withNote(preamble, [
          'Hidden owners table.',
          'One row for each ownership relation of the record, current on the day of the release, that points to a party of the release and that the release does not hold. This file is an exception to the rule that a relation is in a release only when its two ends are: it gives the owned party and the class of the owner, and nothing more of the owner.',
          'natural_person_with_no_designation: the owner is a natural person with no designation in force in the record. other_party_not_public: each other case. The owner is not in the release, or no public document supports the relation.',
        ]),
        ['owned_id', 'owner_class'],
        (record.hiddenOwners ?? []).map((one) => [one.owned_id, one.owner_class]),
      ),
    },
  ];
};
