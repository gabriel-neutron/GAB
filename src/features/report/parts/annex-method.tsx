import { Link } from '@tanstack/react-router';
import { cn } from '@/shared/lib/utils';
import type { ReportPart } from '../content';
import { NodeIndex } from '../node-index';
import { CountUp } from '../primitives/count-up';
import { recordCounts } from '../record-counts';
import { reportGraph } from '../report-graph';
import nodes from '../nodes-data';
import { useContent, type ReportPath } from '../use-content';
import { englishSource } from '../source/english';
import { ClosingBreak } from './closing-art';

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';
const REGISTER_ROWS = 14;
// The spec takes the record counts from the final English text in every locale.
const record = recordCounts(englishSource);

/** The end of the report: every entity of the report, the scale of the research in small, the way
 * to Annex A (the research method, on the About page) and the way to the notes. The text of
 * Annex A stays in the final text, because the counts of the database come from it. */
export function AnnexMethodPart({ part }: { readonly part: ReportPart }) {
  const { closingUi, parts, report, ui } = useContent();
  const { annex: copy } = closingUi;
  const number = String(parts.indexOf(part) + 1).padStart(2, '0');
  const { counts } = reportGraph;
  const groups = [
    {
      label: copy.record,
      counts: [
        [copy.entities, record.entities],
        [copy.critical, record.critical],
        [copy.official, record.official],
      ],
    },
    {
      label: copy.report,
      counts: [
        [ui.counters.relations, counts.relations],
        [ui.counters.documents, counts.documents],
        [ui.counters.sources, counts.sources],
      ],
    },
  ] as const;
  const count = new Intl.NumberFormat(copy.locale);
  const format = (value: number) => count.format(Math.round(value));
  const date = new Intl.DateTimeFormat(copy.locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(record.date);
  return (
    <section id={part.slug} aria-label={part.title} className="scroll-mt-12">
      <ClosingBreak
        number={number}
        title={part.title}
        className="top-[8%] right-8 w-[46%]"
        art={
          // A page of the register: the first rows of the node data, as they are written.
          // The right edge fades out, so a cut name reads as the edge of a longer page.
          <ol className="mask-r-from-70% font-mono text-report-label/[1.9] text-foreground/35 ">
            {nodes.slice(0, REGISTER_ROWS).map((node) => (
              <li
                key={node.node_id}
                className="grid grid-cols-[4.5rem_6rem_2rem_minmax(0,1fr)] gap-x-3 border-b border-border whitespace-nowrap max-md:nth-[n+11]:hidden md:grid-cols-[5.5rem_8rem_2.5rem_minmax(0,1fr)]"
              >
                <span className="text-label">{node.node_id}</span>
                <span className="truncate">{node.type}</span>
                <span>{node.country_code}</span>
                <span className="truncate">{node.name}</span>
              </li>
            ))}
          </ol>
        }
      />
      <NodeIndex />
      <footer className="border-t border-foreground pt-6 pb-24">
        <section aria-label={ui.counters.label} className="grid gap-8 md:grid-cols-2">
          {groups.map((group, index) => (
            <div
              key={group.label}
              className={cn(index > 0 && 'md:border-l md:border-border md:pl-8')}
            >
              <h3 className="font-mono text-report-label uppercase text-label">{group.label}</h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4">
                {group.counts.map(([term, value]) => (
                  <div
                    key={term}
                    className="flex flex-col-reverse gap-1 border-t border-divider pt-2"
                  >
                    <dt className="font-mono text-report-label text-label">{term}</dt>
                    <dd className="font-mono text-report-lead text-foreground tabular-nums">
                      <CountUp value={value} format={format} />
                    </dd>
                  </div>
                ))}
              </dl>
              {index > 0 ? null : (
                <p className="mt-3 max-w-[64ch] font-mono text-report-label text-label">
                  {copy.recordSource.replace('{date}', date)}
                  <span className="whitespace-nowrap">
                    {' · '}
                    <Link to="/method" hash={copy.methodAnchor} className={cn('underline', FOCUS)}>
                      {copy.method}
                    </Link>
                  </span>
                </p>
              )}
            </div>
          ))}
        </section>
        <p className="mt-16 font-mono text-report-label text-label">{report.byline}</p>
        {/* The edge worker serves the page, not the router: a plain link. */}
        <p className="mt-2 max-w-[64ch] font-mono text-report-label text-label">
          Text and PDF under CC BY 4.0, except Figure 8 (Global Fishing Watch data, CC BY-NC 4.0).{' '}
          <a href={`${import.meta.env.BASE_URL}corrections`} className={cn('underline', FOCUS)}>
            Corrections, version log and rights
          </a>
        </p>
        <Link
          to={`/${ui.paths.notes}` as ReportPath}
          className={cn(
            'group mt-6 flex min-h-11 items-end justify-between gap-6 border-b border-foreground pb-4',
            FOCUS,
          )}
        >
          <span className="text-report-number leading-[0.95] tracking-[-0.045em] text-balance">
            {ui.bibliography.title}
          </span>
          <span
            aria-hidden="true"
            className="font-mono text-report-number leading-none transition-transform duration-150 group-hover:translate-x-2 motion-reduce:transition-none"
          >
            →
          </span>
        </Link>
      </footer>
    </section>
  );
}
