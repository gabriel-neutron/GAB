import { createFileRoute, redirect } from '@tanstack/react-router';

// The About page had the address `/method`. An old link to it opens the About page.
// `redirect({ throw: true })` does not return `never` in its type, so the throw below states it.
export const Route = createFileRoute('/method')({
  beforeLoad: ({ location }) => {
    redirect({ to: '/about', hash: location.hash, replace: true, throw: true });
    throw new Error('The router did not raise the redirect.');
  },
});
