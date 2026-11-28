import { createFileRoute, Link, useRouter } from '@tanstack/react-router';

import { entityHref } from '@/features/detail/address';

import { LeadDialog } from '@/features/ingest/lead-dialog';

import { UploadDocumentDialog } from '@/features/ingest/upload-document-dialog';

import { rowsOf } from '@/features/search/entity-rows';

import { EntityTable } from '@/features/search/entity-table';
import { exportHeading } from '@/features/search/export-heading';

import { PageSection } from '@/shared/page/page-section';

import { ReadingPage } from '@/shared/page/reading-page';

import { loadCorpus, refreshCorpus } from '@/shared/read/corpus';

import { loadProviders } from '@/shared/read/providers';

import { readRows } from '@/shared/read/http';

import { toDomain } from '@/shared/read/map';

import { readFrom, readMode } from '@/shared/read/read-mode';

import { loadManifestOrNull, loadReleaseEntities } from '@/shared/read/release-record';

import { useWriterOnline } from '@/shared/write/writer-status';

const pageOf = (entityId: string): string => entityHref(entityId, null);

export const Route = createFileRoute('/data')({
  loader: async () => {
    // The page reads the entities only. From a release, that is entities.csv and not the large
    // claims file, so a row has no attribute until a download reads the whole corpus.
    const [rows, providers] = await Promise.all([
      readFrom(
        async () => rowsOf((await readRows('entity')).map((row) => toDomain.entity(row))),
        async () =>
          (await loadReleaseEntities()).map((one) => ({
            id: one.id,
            label: one.label,
            type: one.type,
            sources: one.documentIds.length,
            values: {},
          })),
      ),
      loadProviders(),
    ]);

    const live = readMode() !== 'release';
    const manifest = await loadManifestOrNull().catch(() => null);
    // A saved selection holds the disclaimer of the dataset, which a release states.
    const heading = exportHeading(
      manifest === null
        ? null
        : { version: manifest.version, date: manifest.date, disclaimer: manifest.disclaimer },
      live,
    );

    return { rows, providers, heading };
  },

  component: DataRoute,

  head: () => ({ meta: [{ title: 'Data · GAB dataset' }] }),
});

function DataRoute() {
  const { rows, providers, heading } = Route.useLoaderData();

  const router = useRouter();

  const writerOnline = useWriterOnline();

  // A new document is uploaded and a lead is given from this page. The data feature and the
  // ingest feature meet here and nowhere else. Where no write service answers, the two controls
  // are not drawn.

  const actions = writerOnline ? (
    <>
      <LeadDialog />

      <UploadDocumentDialog
        providers={providers}

        onStored={() => refreshCorpus(() => router.invalidate())}
      />
    </>
  ) : undefined;

  return (
    <ReadingPage>
      <h1 className="sr-only">Data</h1>
      {actions === undefined ? null : (
        <div className="flex flex-wrap justify-end gap-2">{actions}</div>
      )}

      <PageSection title="All entities">
        <EntityTable
          rows={rows}
          completeRows={async () => rowsOf((await loadCorpus()).entities)}
          hrefOf={pageOf}
          heading={heading}
        />
      </PageSection>

      <Link to="/downloads" className="text-small underline underline-offset-4">
        Download the data
      </Link>
    </ReadingPage>
  );
}
