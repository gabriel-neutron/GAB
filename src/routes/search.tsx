import { createFileRoute, redirect } from '@tanstack/react-router';

// The Data page had the address `/search`. An old link to it opens the Data page.
// `redirect({ throw: true })` does not return `never` in its type, so the throw below states it.
export const Route = createFileRoute('/search')({
  beforeLoad: () => {
    redirect({ to: '/data', replace: true, throw: true });
    throw new Error('The router did not raise the redirect.');
  },
});
