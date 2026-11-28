import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';

import { PageSection } from '@/shared/page/page-section';
import { READING_LINK } from '@/shared/page/reading-link';
import { citeText } from './bibliography';
import { closingUi, parts } from './content';

const PROSE = 'max-w-[64ch] text-body';

// Annex A of the report: the research method. The final text holds it, so the page shows the
// same words; a note marker becomes its short reference in brackets.
const annex = parts.find((part) => part.slug === 'annex-method');
const MARK = /\[\^([^\]]+)\]|\*\*([^*]+)\*\*/g;

function AnnexText({ text }: { readonly text: string }) {
  const runs: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(MARK)) {
    runs.push(text.slice(last, match.index));
    last = match.index + match[0].length;
    const [, note, bold] = match;
    const cite = annex?.notes.find((one) => one.id === note)?.text;
    // A marker with no note is an error of the content: it must not vanish from the page.
    if (note !== undefined && cite === undefined) throw new Error(`Annex A has no note ${note}`);
    if (cite !== undefined) runs.push(` (${citeText(cite)})`);
    else if (bold !== undefined)
      runs.push(
        <strong key={match.index} className="font-medium">
          {bold}
        </strong>,
      );
  }
  runs.push(text.slice(last));
  return <>{runs}</>;
}

/** The blocks of a section: each paragraph alone, and the list items that follow each other in one list. */
function groups(blocks: readonly { kind: string; text: string }[]) {
  const out: { kind: string; texts: string[] }[] = [];
  for (const block of blocks) {
    const last = out.at(-1);
    if (block.kind === 'li' && last?.kind === 'li') last.texts.push(block.text);
    else out.push({ kind: block.kind, texts: [block.text] });
  }
  return out;
}

/** Annex A as sections A.1, A.2 and so on, in the order of the final text. */
export function AnnexMethod() {
  const sections: { heading: string; blocks: { kind: string; text: string }[] }[] = [];
  for (const block of annex?.blocks ?? []) {
    if (block.kind === 'h3') sections.push({ heading: block.text, blocks: [] });
    else sections.at(-1)?.blocks.push(block);
  }
  return sections.map((section, index) => (
    <div
      key={section.heading}
      id={`annex-a-${String(index + 1)}`}
      className="flex scroll-mt-16 flex-col gap-2"
    >
      <h3 className="text-body font-medium">{`A.${String(index + 1)} ${section.heading}`}</h3>
      {groups(section.blocks).map((group) =>
        group.kind === 'li' ? (
          <ul key={group.texts[0]} className={`${PROSE} flex list-disc flex-col gap-1 pl-4`}>
            {group.texts.map((text) => (
              <li key={text}>
                <AnnexText text={text} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={group.texts[0]} className={PROSE}>
            <AnnexText text={group.texts[0] ?? ''} />
          </p>
        ),
      )}
    </div>
  ));
}

/** Annex A of the report, with a line that says where it comes from. It needs no release. */
export function ResearchMethod() {
  return (
    <PageSection id={closingUi.annex.methodAnchor} title={closingUi.annex.method}>
      <p className={PROSE}>
        This section tells how the authors built and checked the database of the{' '}
        <Link to="/" className={READING_LINK}>
          report
        </Link>
        . The sections, figures and notes it names are those of the report.
      </p>
      <AnnexMethod />
    </PageSection>
  );
}
