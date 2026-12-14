import { cn } from '@/shared/lib/utils';
import type { ReportTable as Table } from '../../content';
import { RichText } from '../../rich-text';
import { useContent } from '../../use-content';

// Under 768px a row is a block: the two parties on one line, then the relation and the proof,
// each after the name of its column. A block loses the role of its table element, so each element
// states its role.
const CELL = 'py-1.5 pr-4 align-top break-words max-md:block max-md:py-0 max-md:pr-0';
const NAMED =
  'max-md:text-muted-foreground max-md:before:font-mono max-md:before:text-report-label max-md:before:text-label max-md:before:content-[attr(data-label)]';

// The mark of a listed party stays on the line of the name.
const bound = (cell: string) => cell.replace(/ ●$/, '\u00a0●');

/** A table of the text: its number and title, one title row for each group, and its note. */
export function ReportTable({
  table,
  partSlug,
}: {
  readonly table: Table;
  readonly partSlug: string;
}) {
  const { ui } = useContent();
  return (
    <figure className="my-12 border-t border-foreground pt-3">
      <table role="table" className="w-full border-collapse text-left text-report-small">
        <caption className="pb-4 text-left text-report-lead text-balance">
          <span className="mr-3 font-mono text-label tabular-nums">
            <span className="sr-only">{ui.table.name} </span>
            {table.number}
            <span className="sr-only">. </span>
          </span>
          {table.title}
        </caption>
        <thead role="rowgroup" className="font-mono text-report-label text-label max-md:sr-only">
          <tr role="row" className="border-b border-foreground">
            {table.head.map((cell) => (
              <th
                key={cell}
                scope="col"
                role="columnheader"
                className="py-1.5 pr-4 align-bottom font-normal"
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        {table.groups.map((group) => (
          <tbody key={group.title} role="rowgroup">
            <tr role="row" className="border-b border-chart-axis">
              <th
                scope="rowgroup"
                role="rowheader"
                colSpan={table.head.length}
                className="pt-6 pb-1.5 text-left font-medium"
              >
                {group.title}
              </th>
            </tr>
            {group.rows.map((row) => (
              <tr
                key={row.join('|')}
                role="row"
                className="border-b border-divider max-md:block max-md:py-2"
              >
                {row.map((cell, index) =>
                  index === 0 ? (
                    <th
                      key="who"
                      scope="row"
                      role="rowheader"
                      className={cn(CELL, 'font-normal md:w-[26%]')}
                    >
                      {bound(cell)}
                    </th>
                  ) : (
                    <td
                      role="cell"
                      // The columns never move, so their place is their identity.
                      key={index}
                      data-label={`${table.head[index] ?? ''}: `}
                      className={cn(CELL, index === 1 ? 'md:w-[26%]' : NAMED)}
                    >
                      {bound(cell)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <figcaption className="mt-3 max-w-[110ch] text-report-small/5 text-muted-foreground">
        <RichText text={table.note} partSlug={partSlug} compact />
      </figcaption>
    </figure>
  );
}
