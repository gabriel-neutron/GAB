import { archiveSnapshot } from './archive-snapshot.ts';
import { companiesHouse } from './companies-house.ts';
import { documentText } from './document-text.ts';
import { enqueueExtract } from './enqueue-extract.ts';
import { euAct } from './eu-act.ts';
import { enqueueMapping } from './enqueue-mapping.ts';
import { fetchDocument } from './fetch-document.ts';
import { fileSchemaSample } from './file-schema-sample.ts';
import { findLine } from './find-line.ts';
import { findDocument } from './find-document.ts';
import { comtradeData } from './comtrade-data.ts';
import { egrulExtract } from './egrul-extract.ts';
import { firmsDetections } from './firms-detections.ts';
import { gleifLookup } from './gleif-lookup.ts';
import { jobStatus } from './job-status.ts';
import { joinEntities } from './join-entities.ts';
import { joinUnit } from './join-unit.ts';
import { listEntities } from './list-entities.ts';
import { listProposals } from './list-proposals.ts';
import { listVocabulary } from './list-vocabulary.ts';
import { neighbourhood } from './neighbourhood.ts';
import { ofacSdn } from './ofac-sdn.ts';
import { newsSearch } from './news-search.ts';
import { promoteCleanProposals } from './promote-clean-proposals.ts';
import { promoteUnit } from './promote-unit.ts';
import { propose } from './propose.ts';
import { readDuplicateIdentifiers } from './read-duplicate-identifiers.ts';
import { readEventPairs } from './read-event-pairs.ts';
import { readDecided } from './read-decided.ts';
import { readDoubts } from './read-doubts.ts';
import { readEntity } from './read-entity.ts';
import { readGroup } from './read-group.ts';
import { readGroups } from './read-groups.ts';
import { readLeads } from './read-leads.ts';
import { readPage } from './read-page.ts';
import { readUnit } from './read-unit.ts';
import { readWaiting } from './read-waiting.ts';
import { recordNothingFound } from './record-nothing-found.ts';
import { rejectRelation } from './reject-relation.ts';
import { removeAct } from './remove-act.ts';
import { removeSource } from './remove-source.ts';
import { removeValue } from './remove-value.ts';
import { renameEntity } from './rename-entity.ts';
import { retitleDocument } from './retitle-document.ts';
import { retypeEntity } from './retype-entity.ts';
import { declareIssuerReport } from './declare-issuer-report.ts';
import { rejectUnit } from './reject-unit.ts';
import { sanctionsMatch } from './sanctions-match.ts';
import { searchGraph } from './search-graph.ts';
import { searchPassages } from './search-passages.ts';
import { sentinel2Pairs } from './sentinel2-pairs.ts';
import { siteImage } from './site-image.ts';
import { startLead } from './start-lead.ts';
import { storeSavedFile } from './store-saved-file.ts';
import { telegramChannel } from './telegram-channel.ts';
import { ukSanctionsList } from './uk-sanctions-list.ts';
import { gfwPortVisits } from './gfw-port-visits.ts';
import { gfwPresenceGrid } from './gfw-presence-grid.ts';
import { vesselEvents } from './vessel-events.ts';
import { webSearch } from './web-search.ts';
import { wikidataIds } from './wikidata-ids.ts';

/** Every tool that is built, once. A surface adapts a part of this list and holds no logic. */
export const CATALOGUE = [
  searchGraph,
  searchPassages,
  readEntity,
  neighbourhood,
  listVocabulary,
  listEntities,
  readDuplicateIdentifiers,
  readEventPairs,
  listProposals,
  findDocument,
  documentText,
  findLine,
  fileSchemaSample,
  jobStatus,
  readDoubts,
  readWaiting,
  readUnit,
  readGroups,
  readGroup,
  readDecided,
  readLeads,
  webSearch,
  newsSearch,
  readPage,
  archiveSnapshot,
  fetchDocument,
  euAct,
  storeSavedFile,
  siteImage,
  sentinel2Pairs,
  telegramChannel,
  gleifLookup,
  companiesHouse,
  wikidataIds,
  sanctionsMatch,
  ofacSdn,
  ukSanctionsList,
  vesselEvents,
  gfwPortVisits,
  gfwPresenceGrid,
  firmsDetections,
  comtradeData,
  egrulExtract,
  enqueueExtract,
  enqueueMapping,
  startLead,
  recordNothingFound,
  propose,
  promoteUnit,
  rejectUnit,
  rejectRelation,
  joinUnit,
  promoteCleanProposals,
  removeAct,
  joinEntities,
  removeValue,
  renameEntity,
  removeSource,
  retitleDocument,
  retypeEntity,
  declareIssuerReport,
] as const;

export type ToolName = (typeof CATALOGUE)[number]['name'];
