import { lazy, Suspense, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import type { ReportPart } from '../../content';
import { FigureFrame } from '../../figure-frame';
import { figureKey } from '../../figure-key';
import { ChapterBreak } from '../../primitives/chapter-break';
import { layout } from '../../primitives/layout';
import { Reveal } from '../../primitives/reveal';
import { RichText } from '../../rich-text';
import { useContent } from '../../use-content';
import { StateFigure, StateKey } from './state-figure';

const OwnershipMap = lazy(() =>
  import('./ownership-map').then((module) => ({ default: module.OwnershipMap })),
);

// One body size for all the text of the part. A node reference keeps a thin dotted underline.
const PROSE = 'max-w-[64ch] text-report-body/[1.65] text-pretty  [&_button]:decoration-dotted';
// From 1280px the text reads at the right, and a note opens in the margin at its left; under 1280px
// the note opens in a sheet, so the text keeps the full column.
const ROW = 'xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,64ch)] xl:gap-x-16';

/** The ownership part: a chapter break over the chess set, figure 12 (the State and its nine groups) across the page at its place in the text, and the text with a margin for its notes. */
export function OwnershipPart({ part }: { readonly part: ReportPart }) {
  const { figureTexts, parts, ownershipUi } = useContent();
  const figureNotes: Readonly<Partial<Record<string, { readonly note: string }>>> =
    figureTexts.figures;
  const number = String(parts.indexOf(part) + 1).padStart(2, '0');
  const body: ReactNode[] = [];
  // The map follows the first section of text after figure 12, so that the two charts do not
  // stand one after the other.
  let headings = 0;
  let figureSeen = false;
  part.blocks.forEach((block, index) => {
    // The blocks of a part never move, so their place is their identity.
    const key = `${part.slug}-${String(index)}`;
    if (block.kind === 'figure') figureSeen = true;
    if (block.kind === 'h3' && figureSeen && (headings += 1) === 2)
      body.push(
        <div key="ownership-map" className={cn(layout.bleed, 'my-16 md:my-24')}>
          <div className="mx-auto max-w-[1400px] px-4 md:px-8">
            {/* The web report only: the printed report has no interactive map. */}
            <Suspense
              fallback={
                <p className="my-12 text-report-small text-muted-foreground">
                  {ownershipUi.map.loading}
                </p>
              }
            >
              <OwnershipMap />
            </Suspense>
          </div>
        </div>,
      );
    if (block.kind === 'figure' && block.figure !== undefined) {
      body.push(
        <div key={key} className={cn(layout.bleed, 'my-16 md:my-24')}>
          <div className="mx-auto max-w-[1400px] px-4 md:px-8">
            <FigureFrame
              number={block.figure.number}
              title={block.figure.title}
              sources={block.figure.sources}
              note={figureNotes[figureKey(block.figure.number) ?? '']?.note}
              partSlug={part.slug}
              aside={<StateKey />}
            >
              <StateFigure />
            </FigureFrame>
          </div>
        </div>,
      );
      return;
    }
    if (block.kind === 'h3') {
      body.push(
        <div key={key} className={cn(ROW, 'mt-16')}>
          <h3 className={cn(PROSE, 'text-report-lead text-balance xl:col-start-2')}>
            {block.text}
          </h3>
        </div>,
      );
      return;
    }
    body.push(
      <div key={key} className={cn(ROW, 'my-6')}>
        <div className="xl:col-start-2">
          <Reveal>
            <p className={PROSE}>
              <RichText text={block.text} partSlug={part.slug} />
            </p>
          </Reveal>
        </div>
      </div>,
    );
  });
  return (
    <section id={part.slug} aria-label={part.title} className="scroll-mt-12">
      <ChapterBreak number={number} title={part.title} image={ownershipUi.image} />
      <div className="py-16 md:py-24">{body}</div>
    </section>
  );
}
