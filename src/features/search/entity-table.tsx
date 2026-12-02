import { Check, ChevronDown, Download, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { cn } from '@/shared/lib/utils';
import { READING_LINK } from '@/shared/page/reading-link';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { keyWords } from '@gab/proposal/key-words';
import { typeLabel } from '@/shared/type-label';

import {
  commonKeys,
  csvOf,
  filterRows,
  jsonOf,
  sortRows,
  type EntityRow,
  type Sort,
  type SortKey,
} from './entity-rows';

interface EntityTableProps {
  readonly rows: readonly EntityRow[];
  /** The rows in `ids` with every attribute. A download reads them, because `rows` can hold
   * none. `onProgress` gets the parts read so far, when the read has parts. */
  readonly completeRows: (
    ids: ReadonlySet<string>,
    onProgress: (done: number, total: number) => void,
  ) => Promise<readonly EntityRow[]>;
  readonly hrefOf: (entityId: string) => string;
  /** The lines that each saved file holds before its rows: the dataset, the licence, the
   * disclaimer. */
  readonly heading: readonly string[];
}

type Format = 'CSV' | 'JSON';

type FileState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'saving';
      readonly format: Format;
      readonly size: number;
      readonly done: number | null;
      readonly total: number | null;
    }
  | { readonly kind: 'failed'; readonly format: Format };

// A page shows this many rows, and a button adds as many. A few thousand rows stay fast, and
// select all still reaches every filtered row.
const PAGE = 100;

const HEAD = 'h-8 px-1.5 text-left align-bottom font-normal font-mono text-caption uppercase';
const CELL = 'px-1.5 py-1.5 align-top break-words min-w-0';
const FOCUS = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
const TICK =
  'block size-3.5 shrink-0 cursor-pointer appearance-none rounded-sm border border-input bg-muted checked:border-foreground checked:bg-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

const count = (n: number): string => n.toLocaleString('en-GB');
const entities = (n: number): string => `${count(n)} ${n === 1 ? 'entity' : 'entities'}`;

// External constraint: a browser saves a file only from an address, so the text becomes a Blob.
function save(text: string, name: string, type: string): void {
  const address = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.click();
  // External constraint: Safari reads the address after the click returns, so the revoke waits.
  setTimeout(() => {
    URL.revokeObjectURL(address);
  }, 1000);
}

/** A table of every entity: sort by a header, narrow by text and type, tick rows and save them
 * as CSV or JSON in the browser. */
export function EntityTable({ rows, completeRows, hrefOf, heading }: EntityTableProps) {
  const [file, setFile] = useState<FileState>({ kind: 'idle' });
  const [text, setText] = useState('');
  const [type, setType] = useState<string | null>(null);
  // The entities that cite the most documents come first: the count is in each row already.
  const [sort, setSort] = useState<Sort>({ key: 'sources', direction: 'descending' });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(PAGE);
  const [typeOpen, setTypeOpen] = useState(false);

  const keys = useMemo(() => commonKeys(rows), [rows]);
  const types = useMemo(() => [...new Set(rows.map((row) => row.type))].sort(), [rows]);
  const filtered = useMemo(() => filterRows(rows, text, type), [rows, text, type]);
  const sorted = useMemo(() => sortRows(filtered, sort), [filtered, sort]);
  const allChosen = sorted.length > 0 && sorted.every((row) => selected.has(row.id));
  const someChosen = !allChosen && sorted.some((row) => selected.has(row.id));
  const narrowed = text !== '' || type !== null;
  const saving = file.kind === 'saving';

  const download = async (format: Format): Promise<void> => {
    const size = selected.size;
    setFile({ kind: 'saving', format, size, done: null, total: null });
    try {
      const full = await completeRows(selected, (done, total) => {
        // A progress that arrives after the end of the download does not change the state.
        setFile((now) => (now.kind === 'saving' ? { ...now, done, total } : now));
      });
      if (format === 'CSV')
        save(
          csvOf(full, commonKeys(full, Infinity), heading),
          'selection.csv',
          'text/csv;charset=utf-8',
        );
      else save(jsonOf(full, heading), 'selection.json', 'application/json');
      setFile({ kind: 'idle' });
    } catch {
      setFile({ kind: 'failed', format });
    }
  };

  const columns: readonly {
    readonly key: SortKey;
    readonly header: string;
    readonly figure?: 'count';
  }[] = [
    { key: 'label', header: 'Entity' },
    { key: 'type', header: 'Type' },
    ...keys.map((key) => ({ key: `attr:${key}` as const, header: keyWords(key).label })),
    { key: 'sources', header: 'Documents', figure: 'count' },
  ];

  const sortBy = (key: SortKey): void => {
    setSort((now) => ({
      key,
      direction: now.key === key && now.direction === 'ascending' ? 'descending' : 'ascending',
    }));
    setShown(PAGE);
  };

  const narrow = (nextText: string, nextType: string | null): void => {
    setText(nextText);
    setType(nextType);
    setShown(PAGE);
  };

  const select = (next: (now: ReadonlySet<string>) => ReadonlySet<string>): void => {
    setSelected(next);
    setFile({ kind: 'idle' });
  };

  const toggle = (id: string): void => {
    select((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const toggleAll = (): void => {
    select((now) => {
      const next = new Set(now);
      for (const row of sorted) {
        if (allChosen) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        role="search"
        aria-label="Filter the entities"
        className="flex flex-wrap items-end gap-2"
      >
        <label className="flex flex-col gap-1 text-body-sm text-label">
          Name
          <Input
            type="search"
            autoComplete="off"
            placeholder="Part of a name"
            value={text}
            onChange={(event) => {
              narrow(event.target.value, type);
            }}
            className="w-64 rounded-sm text-foreground"
          />
        </label>
        <div className="flex flex-col gap-1 text-body-sm text-label">
          <span id="entity-type-label">Type</span>
          <Popover open={typeOpen} onOpenChange={setTypeOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                aria-labelledby="entity-type-label entity-type-value"
                className="min-w-40 justify-between"
              >
                <span id="entity-type-value">{type === null ? 'All types' : typeLabel(type)}</span>
                <ChevronDown aria-hidden className="text-label" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="flex w-56 flex-col gap-0 p-1">
              {[null, ...types].map((one) => (
                <button
                  key={one ?? 'all'}
                  type="button"
                  aria-pressed={one === type}
                  className={cn(
                    'flex h-8 w-full items-center justify-between rounded-sm px-2 text-left text-foreground hover:bg-muted aria-pressed:bg-muted',
                    FOCUS,
                  )}
                  onClick={() => {
                    narrow(text, one);
                    setTypeOpen(false);
                  }}
                >
                  {one === null ? 'All types' : typeLabel(one)}
                  {one === type ? <Check aria-hidden className="size-3.5" /> : null}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        {narrowed ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              narrow('', null);
            }}
          >
            <X aria-hidden />
            Clear filters
          </Button>
        ) : null}
        <p aria-live="polite" className="ml-auto self-center text-body-sm text-label">
          {narrowed
            ? `${entities(sorted.length)} of ${count(rows.length)} match.`
            : `${entities(rows.length)}.`}
        </p>
      </div>

      <div
        // The bar stays on the screen while the reader ticks rows further down.
        className="sticky top-0 z-10 flex flex-col gap-2 border border-border bg-background px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-body-sm">
            {selected.size === 0 ? (
              <span className="text-label">
                No entity selected. Tick the rows to download, or select all.
              </span>
            ) : (
              <span className="font-medium">{entities(selected.size)} selected.</span>
            )}
          </p>
          {sorted.length > 0 && !allChosen ? (
            <Button type="button" variant="link" onClick={toggleAll} disabled={saving}>
              Select all {narrowed ? `${count(sorted.length)} that match` : count(sorted.length)}
            </Button>
          ) : null}
          {selected.size > 0 ? (
            <Button
              type="button"
              variant="link"
              disabled={saving}
              onClick={() => {
                select(() => new Set());
              }}
            >
              Clear selection
            </Button>
          ) : null}
          <div className="ml-auto flex gap-2">
            {(['CSV', 'JSON'] as const).map((format) => (
              <Button
                key={format}
                type="button"
                variant={format === 'CSV' ? 'default' : 'outline'}
                disabled={selected.size === 0 || saving}
                aria-busy={saving && file.format === format}
                onClick={() => {
                  void download(format);
                }}
              >
                <Download aria-hidden />
                {saving && file.format === format ? `Preparing ${format}…` : `Download ${format}`}
              </Button>
            ))}
          </div>
        </div>

        <p role="status" className="text-body-sm text-label empty:hidden">
          {file.kind === 'saving'
            ? `Reading the attributes of ${entities(file.size)}${file.total === null ? ' from the whole dataset. This can take a minute' : ''}.`
            : ''}
        </p>
        {file.kind === 'saving' ? (
          <div className="flex flex-col gap-1">
            {file.total === null ? null : (
              <p aria-hidden className="text-body-sm text-label">
                Part {count(file.done ?? 0)} of {count(file.total)}.
              </p>
            )}
            <div
              role="progressbar"
              aria-label={`Preparing the ${file.format} file`}
              aria-valuemin={0}
              aria-valuemax={file.total ?? undefined}
              aria-valuenow={file.total === null ? undefined : (file.done ?? 0)}
              className="h-1 w-full overflow-hidden bg-muted"
            >
              <div
                className={cn('h-full bg-foreground', file.total === null && 'w-1/3 opacity-40')}
                style={
                  file.total === null
                    ? undefined
                    : { width: `${(100 * (file.done ?? 0)) / Math.max(file.total, 1)}%` }
                }
              />
            </div>
          </div>
        ) : null}
        {file.kind === 'failed' ? (
          <p
            role="alert"
            className="flex flex-wrap items-center gap-2 text-body-sm text-destructive"
          >
            The {file.format} file could not be prepared.
            <Button
              type="button"
              variant="link"
              onClick={() => {
                void download(file.format);
              }}
            >
              Try again
            </Button>
          </p>
        ) : null}
      </div>

      {sorted.length === 0 ? (
        <p className="border border-border px-3 py-6 text-body-sm text-label">
          No entity matches these filters.{' '}
          <Button
            type="button"
            variant="link"
            onClick={() => {
              narrow('', null);
            }}
          >
            Clear filters
          </Button>
        </p>
      ) : (
        <div
          // External constraint: a region that scrolls needs a tab stop for a keyboard.
          tabIndex={0}
          className={cn('max-w-full overflow-x-auto', FOCUS)}
        >
          <table
            aria-label="Entities"
            className="w-full border-collapse border border-border text-body-sm"
          >
            <thead className="border-b border-input bg-muted text-label">
              <tr>
                <th scope="col" className={cn(HEAD, 'w-6 align-middle')}>
                  <input
                    type="checkbox"
                    aria-label={narrowed ? 'Select all entities that match' : 'Select all entities'}
                    checked={allChosen}
                    disabled={saving}
                    ref={(box) => {
                      if (box !== null) box.indeterminate = someChosen;
                    }}
                    onChange={toggleAll}
                    className={cn(TICK, 'indeterminate:border-foreground')}
                  />
                </th>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={sort.key === column.key ? sort.direction : 'none'}
                    className={cn(HEAD, column.figure === 'count' && 'text-right')}
                  >
                    <button
                      type="button"
                      className={cn(
                        'font-mono text-caption uppercase hover:text-foreground',
                        FOCUS,
                      )}
                      onClick={() => {
                        sortBy(column.key);
                      }}
                    >
                      {column.header}
                      {sort.key === column.key
                        ? sort.direction === 'ascending'
                          ? ' ↑'
                          : ' ↓'
                        : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.slice(0, shown).map((row) => {
                const ticked = selected.has(row.id);
                return (
                  <tr
                    key={row.id}
                    data-selected={ticked}
                    className="border-b border-border hover:bg-surface-secondary data-[selected=true]:bg-surface-secondary"
                  >
                    <td className={cn(CELL, 'align-middle')}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.label}`}
                        checked={ticked}
                        disabled={saving}
                        onChange={() => {
                          toggle(row.id);
                        }}
                        className={TICK}
                      />
                    </td>
                    <th scope="row" className={cn(CELL, 'text-left font-normal')}>
                      <a href={hrefOf(row.id)} className={READING_LINK}>
                        {row.label}
                      </a>
                    </th>
                    <td className={CELL}>{typeLabel(row.type)}</td>
                    {keys.map((key) => (
                      <td key={key} className={CELL}>
                        {row.values[key] ?? ''}
                      </td>
                    ))}
                    <td className={cn(CELL, 'text-right font-mono tabular-nums')}>{row.sources}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {sorted.length > shown ? (
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setShown((now) => now + PAGE);
            }}
          >
            Show {count(Math.min(PAGE, sorted.length - shown))} more
          </Button>
          <span className="text-body-sm text-label">
            {count(shown)} of {count(sorted.length)} shown.
          </span>
        </div>
      ) : null}
    </div>
  );
}
