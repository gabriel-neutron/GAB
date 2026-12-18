/** One sub-command of the worker: it takes the words after its name and gives the exit code. */
export type SubCommand = (args: readonly string[]) => Promise<number>;

// Each sub-command loads only when it is picked, so a run of one opens no module of another.
const COMMANDS = {
  'activity-report': async () =>
    (await import('./activity-report-command.ts')).activityReportCommand,
  'asset-coverage': async () =>
    (await import('./release/asset-coverage-command.ts')).assetCoverageCommand,
  'asset-sanctions': async () =>
    (await import('./release/asset-sanctions-command.ts')).assetSanctionsCommand,
  'audit-coverage': async () =>
    (await import('./release/audit-coverage-command.ts')).auditCoverageCommand,
  'author-names': async () => (await import('./author-names-command.ts')).authorNamesCommand,
  'cross-link': async () => (await import('./cross-link-command.ts')).crossLinkCommand,
  'delete-relation': async () =>
    (await import('./delete-relation-command.ts')).deleteRelationCommand,
  'document-file': async () => (await import('./document-file-command.ts')).documentFileCommand,
  'document-labels': async () =>
    (await import('./document-labels-command.ts')).documentLabelsCommand,
  'dry-join': async () => (await import('./dry-join-command.ts')).dryJoinCommand,
  'firms-sweep': async () => (await import('./firms-sweep-command.ts')).firmsSweepCommand,
  'gem-duplicates': async () => (await import('./gem-duplicates-command.ts')).gemDuplicatesCommand,
  'geolocation-method': async () =>
    (await import('./geolocation-method-command.ts')).geolocationMethodCommand,
  'index-text': async () => (await import('./index-text-command.ts')).indexTextCommand,
  ingest: async () => (await import('./ingest-command.ts')).ingestCommand,
  layout: async () => (await import('./layout-command.ts')).layoutCommand,
  'merge-act': async () => (await import('./merge-act-command.ts')).mergeActCommand,
  'merge-entities': async () => (await import('./merge-entities-command.ts')).mergeEntitiesCommand,
  'name-candidates': async () =>
    (await import('./name-candidates-command.ts')).nameCandidatesCommand,
  'name-table': async () => (await import('./name-table-command.ts')).nameTableCommand,
  'nato-coverage': async () =>
    (await import('./release/nato-coverage-command.ts')).natoCoverageCommand,
  reconcile: async () => (await import('./reconcile-command.ts')).reconcileCommand,
  'reference-dataset': async () =>
    (await import('./reference-dataset-command.ts')).referenceDatasetCommand,
  'reference-set': async () => (await import('./reference-set-command.ts')).referenceSetCommand,
  'relation-modality': async () =>
    (await import('./release/relation-modality-command.ts')).relationModalityCommand,
  release: async () => (await import('./release/release-command.ts')).releaseCommand,
  'requeue-ratings': async () =>
    (await import('./requeue-ratings-command.ts')).requeueRatingsCommand,
  'reread-html': async () => (await import('./reread-command.ts')).rereadCommand,
  run: async () => (await import('./run-command.ts')).runCommand,
  'sentinel2-pairs': async () =>
    (await import('./sentinel2-pairs-command.ts')).sentinel2PairsCommand,
  site: async () => (await import('./release/site-command.ts')).siteCommand,
  'set-point': async () => (await import('./set-point-command.ts')).setPointCommand,
  'tanker-port-calls': async () =>
    (await import('./release/tanker-port-calls-command.ts')).tankerPortCallsCommand,
  'text-set': async () => (await import('./text-set-command.ts')).textSetCommand,
  'undo-merge': async () => (await import('./undo-merge-command.ts')).undoMergeCommand,
} as const satisfies Record<string, () => Promise<SubCommand>>;

type CommandName = keyof typeof COMMANDS;

const NAMES = Object.keys(COMMANDS);

const isName = (word: string): word is CommandName => Object.hasOwn(COMMANDS, word);

/** What the words of the command line ask for: one sub-command, or the usage text. */
type Command =
  | {
      readonly kind: 'command';
      readonly name: CommandName;
      readonly args: readonly string[];
      readonly load: () => Promise<SubCommand>;
    }
  | { readonly kind: 'usage'; readonly text: string };

export const readCommand = (words: readonly string[]): Command => {
  const [first, ...args] = words;
  if (first !== undefined && isName(first))
    return { kind: 'command', name: first, args, load: COMMANDS[first] };
  const asked =
    first === undefined ? 'No sub-command is given.' : `"${first}" is not a sub-command.`;
  return {
    kind: 'usage',
    text: `${asked} Usage: pnpm worker <${NAMES.join('|')}> [arguments]`,
  };
};
