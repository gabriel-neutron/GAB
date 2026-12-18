import { basename, dirname, join } from 'node:path';

import { SiteReleaseFault } from '@gab/release/site-release-fault';
import { SiteFolderExists, writeSite } from '@gab/site/write-site';

import type { SubCommand } from '../command.ts';

const USAGE = 'Usage: pnpm worker site --release <release folder>';

/** Builds the site of one release folder, and writes it beside the folder: the site of
 * gab-release-<date> is gab-site-<date>. Each page at its permanent address holds its text in the
 * HTML. The command reads no database. A usage fault, a site folder that exists, and a release
 * that the site cannot read give 2 with a message. */
export const siteCommand: SubCommand = async (args) => {
  const [flag, release] = args;
  const name = release === undefined ? '' : basename(release);
  if (args.length !== 2 || flag !== '--release' || !name.startsWith('gab-release-')) {
    console.error(USAGE);
    return 2;
  }
  const site = join(dirname(release ?? ''), name.replace('gab-release-', 'gab-site-'));
  try {
    await writeSite(release ?? '', site);
  } catch (fault) {
    if (!(fault instanceof SiteFolderExists || fault instanceof SiteReleaseFault)) throw fault;
    console.error(fault.message);
    return 2;
  }
  console.log(`The site of ${release ?? ''} is in ${site}.`);
  return 0;
};
