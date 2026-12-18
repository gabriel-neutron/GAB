// The files of one release, served by the dev server and the preview server, and copied beside the
// application at the build (ADR 0028). The application reads them when the read service does not
// answer. No folder named means no release: the application then has no files to fall back on.
// The report folder is served the same way, under its own name.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { CLAIM_SHARD_FOLDER, claimShards } from '@gab/release/claim-shards';
import { REPORT_FILES } from '@gab/release/report-files';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';

const TYPES: Readonly<Record<string, string>> = {
  '.json': 'application/json',
  '.jsonld': 'application/ld+json',
  '.csv': 'text/csv; charset=utf-8',
  '.geojson': 'application/geo+json',
  '.md': 'text/markdown; charset=utf-8',
  '.jpg': 'image/jpeg',
};

const typeOf = (name: string): string =>
  TYPES[name.slice(name.lastIndexOf('.'))] ?? 'application/octet-stream';

// A list can name a file below the folder, as an image of a strike under `images/`.
const filesOf = (folder: string, only?: readonly string[]): readonly string[] =>
  only === undefined
    ? readdirSync(folder, { withFileTypes: true })
        .filter((one) => one.isFile() && !one.name.startsWith('.'))
        .map((one) => one.name)
    : only.filter((name) => existsSync(join(folder, name)));

/** The files that the build copies beside the application, each one a copy byte for byte. */
export const releaseAssets = (
  folder: string,
  directory = 'release',
  only?: readonly string[],
): readonly { readonly fileName: string; readonly source: Buffer }[] =>
  filesOf(folder, only).map((name) => ({
    fileName: `${directory}/${name}`,
    source: readFileSync(join(folder, name)),
  }));

const folderPlugin = (
  name: string,
  directory: string,
  folder: string | undefined,
  only?: readonly string[],
): Plugin => {
  const prefix = `/${directory}/`;
  const root = folder === undefined || folder === '' ? null : resolve(folder);
  const serve = ({ middlewares }: ViteDevServer | PreviewServer): void => {
    if (root === null) return;
    const names = new Set(filesOf(root, only));
    middlewares.use((request, reply, next) => {
      const address = request.url ?? '';
      const file = address.split('?')[0]?.slice(prefix.length) ?? '';
      if (!address.startsWith(prefix) || !names.has(file)) {
        next();
        return;
      }
      reply.setHeader('Content-Type', typeOf(file));
      reply.end(readFileSync(join(root, file)));
    });
  };
  return {
    name,
    configureServer: (server) => {
      serve(server);
    },
    configurePreviewServer: (server) => {
      serve(server);
    },
    generateBundle() {
      if (root === null) return;
      for (const { fileName, source } of releaseAssets(root, directory, only))
        this.emitFile({ type: 'asset', fileName, source });
    },
  };
};

export const releaseFolder = (folder: string | undefined, only?: readonly string[]): Plugin =>
  folderPlugin('gab-release-folder', 'release', folder, only);

/** The data files of the report, beside the application under `report/`. They sit in the
 * repository, and `REPORT_DIR` names another folder when a build needs other values. */
export const reportFolder = (folder: string | undefined): Plugin =>
  folderPlugin('gab-report-folder', 'report', folder, Object.values(REPORT_FILES));

/** The shards of claims.csv, under `release/`, written from the release folder at each build and
 * served by the dev server. A release has no shard of its own, so a release written before the
 * shards still gets them. The preview server serves the shards that the build wrote. */
export const claimShardFolder = (folder: string | undefined): Plugin => {
  const root = folder === undefined || folder === '' ? null : resolve(folder);
  const has = root !== null && existsSync(join(root, 'claims.csv'));
  let shards: ReadonlyMap<string, string> | null = null;
  const shardsOf = (): ReadonlyMap<string, string> => {
    if (root === null) return new Map();
    shards ??= claimShards(
      readFileSync(join(root, 'claims.csv'), 'utf8'),
      readFileSync(join(root, 'relations.csv'), 'utf8'),
      readFileSync(join(root, 'entities.csv'), 'utf8'),
    );
    return shards;
  };
  const prefix = `/release/${CLAIM_SHARD_FOLDER}/`;
  return {
    name: 'gab-claim-shards',
    configureServer: ({ middlewares }) => {
      if (!has) return;
      middlewares.use((request, reply, next) => {
        const address = request.url?.split('?')[0] ?? '';
        const shard = address.startsWith(prefix)
          ? shardsOf().get(address.slice('/release/'.length))
          : undefined;
        if (shard === undefined) {
          next();
          return;
        }
        reply.setHeader('Content-Type', typeOf(address));
        reply.end(shard);
      });
    },
    generateBundle() {
      if (!has) return;
      for (const [path, source] of shardsOf())
        this.emitFile({ type: 'asset', fileName: `release/${path}`, source });
    },
  };
};
