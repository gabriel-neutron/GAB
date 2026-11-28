import { createFileRoute } from '@tanstack/react-router';

import { DownloadsPage } from '@/features/downloads/downloads-page';
import { loadManifestOrNull } from '@/shared/read/release-record';

// The files exist in a release and nowhere else, so the page reads the manifest of the release
// whether the read service answers or not. A link points at the copy of the file that sits beside
// the application.
const fileHref = (path: string): string => `${import.meta.env.BASE_URL}release/${path}`;

export const Route = createFileRoute('/downloads')({
  loader: async () => {
    return await loadManifestOrNull();
  },
  component: DownloadsRoute,
  head: () => ({ meta: [{ title: 'Downloads · GAB dataset' }] }),
});

function DownloadsRoute() {
  return <DownloadsPage manifest={Route.useLoaderData()} fileHref={fileHref} />;
}
