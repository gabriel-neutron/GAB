import { createHash } from 'node:crypto';

import { coverageOf } from '@gab/release/coverage';

import { alignmentMatrix } from './alignment-matrix.ts';
import { assetLinks } from './asset-links.ts';
import { chainVolumes } from './chain-volumes.ts';
import { releaseChangelog } from './changelog.ts';
import { claimProviders, releaseCredits } from './credits.ts';
import { criticalNodes } from './critical-nodes.ts';
import type { SheetRow } from './critical-nodes-sheet.ts';
import { csvExport, type ReleaseFile } from './csv-export.ts';
import { releaseDisclaimer } from './disclaimer.ts';
import { eventImagesExport, type ReleaseImage } from './event-images.ts';
import { geojsonExport } from './geojson-export.ts';
import { geolocationCoverageOf } from './geolocation-coverage.ts';
import { jsonldExport } from './jsonld-export.ts';
import { natoCoverageOf } from './nato-coverage.ts';
import { observationExport } from './observation-export.ts';
import { ownershipTestExport } from './ownership-test-export.ts';
import { assertNoOsmGeometry } from './osm-geometry.ts';
import type { PreviousRelease } from './previous-release.ts';
import { releaseHeading } from './release-heading.ts';
import type { ReleaseManifest } from './release-manifest.ts';
import { releaseNotes } from './release-notes.ts';
import type { ReleaseRecord } from './release-record.ts';
import { undatedDesignations } from './undated-designations.ts';
import type { VolumeRejection, VolumeTable } from './volume-table.ts';

/** The file that lists each file of a release with its checksum. */
const FILE_MANIFEST = 'manifest.json';

/** Each file of one release, the file manifest last: the exports, the changelog since
 * `previous` (or a first release with none), and the file manifest with the size and the checksum
 * of each other file. The site reads the contact addresses and the base of the
 * identifiers from the file manifest. The file manifest also gives the number of merge candidates
 * across a Latin and a Cyrillic spelling that wait, that the operator confirmed and refused. The
 * rows of the volume table that the volumes table rejects, and the rows whose asset label names
 * more than one entity, come back beside the files. The file manifest lists the `images` of the
 * strikes apart from the files, with the size and the checksum of each. */
export const releaseFiles = (
  record: ReleaseRecord,
  manifest: ReleaseManifest,
  sheet: readonly SheetRow[] | null,
  previous: PreviousRelease | null,
  volumes: VolumeTable | null,
  images: readonly ReleaseImage[] = [],
): {
  readonly files: readonly ReleaseFile[];
  readonly volumeRejections: readonly VolumeRejection[];
  readonly volumesUnjoined: readonly VolumeRejection[];
} => {
  assertNoOsmGeometry(record);
  const disclaimer = releaseDisclaimer(record.disclaimer, manifest.contacts);
  const heading = releaseHeading(manifest, disclaimer);
  const preamble = `${heading.title}\n\n${disclaimer}`;
  const natoCoverage = record.natoPairs === null ? null : natoCoverageOf(record, record.natoPairs);
  const geolocationCoverage = geolocationCoverageOf(record);
  const volumeTable = chainVolumes(record, volumes, preamble);
  const exports: readonly ReleaseFile[] = [
    ...csvExport(record, preamble),
    alignmentMatrix(record, manifest.dateRules, preamble),
    criticalNodes(record, sheet, preamble),
    assetLinks(record, preamble),
    volumeTable.file,
    observationExport(record, preamble),
    eventImagesExport(record, preamble),
    ...ownershipTestExport(record, preamble),
    releaseCredits(heading, claimProviders(record)),
    releaseNotes(
      heading,
      natoCoverage,
      geolocationCoverage,
      new Set(record.claims.map((one) => one.claim_id)).size,
    ),
    geojsonExport(record, heading),
    jsonldExport(record, heading, manifest.iriBase),
  ];
  const changelog = releaseChangelog(previous, exports, heading);
  const files = [...exports, changelog.file];

  const listedOf = (path: string, bytes: Uint8Array) => ({
    path,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
  const listed = files.map((file) => listedOf(file.path, Buffer.from(file.text, 'utf8')));
  const fileManifest = {
    dataset: 'GAB',
    version: manifest.version,
    date: manifest.date,
    showNatoPair: manifest.showNatoPair,
    dateRules: manifest.dateRules,
    disclaimer,
    contacts: manifest.contacts,
    iriBase: manifest.iriBase,
    changelog: changelog.summary,
    nameCandidates: record.nameCandidates,
    coverage: coverageOf(
      record.entities.map((one) => one.type),
      record.documents.size,
    ),
    natoCoverage,
    geolocationCoverage,
    undatedDesignations: undatedDesignations(record),
    files: listed,
    images: images.map((one) => listedOf(one.path, one.bytes)),
  };
  return {
    files: [...files, { path: FILE_MANIFEST, text: `${JSON.stringify(fileManifest, null, 2)}\n` }],
    volumeRejections: volumeTable.rejected,
    volumesUnjoined: volumeTable.unjoined,
  };
};
