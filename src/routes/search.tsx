import { createFileRoute, Link, useRouter } from '@tanstack/react-router';

import { useMemo } from 'react';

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

import { readMode } from '@/shared/read/read-mode';

import { loadReleaseOrNull } from '@/shared/read/release-record';

import { useWriterOnline } from '@/shared/write/writer-status';

const pageOf = (entityId: string): string => entityHref(entityId, null);

export const Route = createFileRoute('/search')({
  loader: async () => {
    const [corpus, providers] = await Promise.all([loadCorpus(), loadProviders()]);

    const live = readMode() !== 'release';
    const release = await loadReleaseOrNull().catch(() => null);
    // A saved selection holds the disclaimer of the dataset, which a release states.
    const heading = exportHeading(
      release === null
        ? null
        : {
            version: release.manifest.version,
            date: release.manifest.date,
            disclaimer: release.manifest.disclaimer,
          },
      live,
    );

    return { corpus, providers, heading };
  },

  component: SearchRoute,

  head: () => ({ meta: [{ title: 'Search · GAB dataset' }] }),
});

function SearchRoute() {
  const { corpus, providers, heading } = Route.useLoaderData();

  const router = useRouter();

  const writerOnline = useWriterOnline();

  const rows = useMemo(() => rowsOf(corpus.entities), [corpus]);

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
        <EntityTable rows={rows} hrefOf={pageOf} heading={heading} />
      </PageSection>

      <Link to="/downloads" className="text-small underline underline-offset-4">
        Download the data
      </Link>
    </ReadingPage>
  );
}
