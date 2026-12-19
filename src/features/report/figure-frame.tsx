import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { RichText } from './rich-text';
import { useContent } from './use-content';

/** A text without its note markers, for a comparison of two texts. */
const plain = (text: string) => text.replace(/\[\^[^\]]+\]/g, '').trim();

interface FigureFrameProps {
  /** No number: a figure of the page that the final text does not have. */
  readonly number?: number | undefined;
  readonly title: string;
  /** Report text: it can hold note markers of `partSlug`. Absent for a diagram of the authors. */
  readonly sources?: string | undefined;
  readonly note?: string | undefined;
  readonly partSlug?: string | undefined;
  /** The chart. */
  readonly children: ReactNode;
  /** A plate of a book: a display title. */
  readonly plate?: boolean | undefined;
  /** True: from 1024px the caption stands at the right of a narrow chart, not under it. */
  readonly side?: boolean | undefined;
  /** The key of the chart. From 1024px it stands at the right of the chart, over the caption;
   * under 1024px it stands under the chart, and the caption folds, so that it does not push the
   * text a page down. */
  readonly aside?: ReactNode;
}

/** The frame of one figure: the title, the chart, and one short caption with the note and the
 * sources. The chart gives its unit and its period on its axes. */
export function FigureFrame({
  number,
  title,
  sources,
  note,
  partSlug,
  children,
  plate = false,
  side = false,
  aside,
}: FigureFrameProps) {
  const { ui } = useContent();
  const hasSources = sources !== undefined && sources !== '';
  // A source line of the final text can already hold the note: the caption gives it once.
  const hasNote = note !== undefined && note !== '' && !plain(sources ?? '').includes(plain(note));
  // With a note, the source line stops after its last note marker: the words after it repeat the
  // note.
  const sourceLine = hasNote ? (sources ?? '').replace(/^([\s\S]*\])[^\]]*$/, '$1.') : sources;
  // Under 1024px, the caption of a figure with a key opens on demand.
  const [open, setOpen] = useState(false);
  const captionId = useId();
  const caption =
    hasNote || hasSources ? (
      <figcaption
        className={cn(
          'mt-3 max-w-[110ch] text-muted-foreground',
          aside === undefined ? 'text-report-small/5' : 'text-body-sm',
          side && 'lg:mt-0 lg:self-end',
        )}
      >
        {hasNote ? <RichText text={note} partSlug={partSlug} compact /> : null}
        {hasNote && hasSources ? ' ' : null}
        {hasSources ? (
          <span>
            <span className="text-label">{ui.figure.sources}: </span>
            <RichText text={sourceLine ?? ''} partSlug={partSlug} compact />
          </span>
        ) : null}
      </figcaption>
    ) : null;
  return (
    <figure className="my-12 border-t border-foreground pt-3">
      {/* The number of the figure leads the title: the text names each figure by it. */}
      <h3
        className={
          plate
            ? 'max-w-[24ch] text-report-heading leading-[1.02] tracking-[-0.035em] text-balance'
            : 'text-report-lead text-balance'
        }
      >
        {number === undefined ? null : (
          <span className="mr-3 font-mono text-label tabular-nums">
            <span className="sr-only">{ui.figure.name} </span>
            {number}
            <span className="sr-only">. </span>
          </span>
        )}
        {title}
      </h3>
      <div
        className={cn(
          'mt-4',
          (side || aside !== undefined) &&
            'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-10',
        )}
      >
        <div className="min-w-0">{children}</div>
        {aside === undefined ? (
          caption
        ) : (
          <div className="min-w-0">
            {aside}
            {caption === null ? null : (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={captionId}
                className="mt-3 text-report-small/5 text-muted-foreground underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hidden"
                onClick={() => {
                  setOpen(!open);
                }}
              >
                {ui.figure.sources}
              </button>
            )}
            <div id={captionId} className={cn(!open && 'max-lg:hidden')}>
              {caption}
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}
