import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en } from './content';
import { FigureFrame } from './figure-frame';
import { ContentContext } from './use-content';
import { ReportContext } from './use-report';

// The text of the caption, with no markup.
const caption = (sources: string, note: string) =>
  renderToStaticMarkup(
    <ContentContext.Provider value={en}>
      <ReportContext.Provider value={{ openNode: () => undefined }}>
        <FigureFrame title="Title" sources={sources} note={note}>
          <svg />
        </FigureFrame>
      </ReportContext.Provider>
    </ContentContext.Provider>,
  )
    .split('<figcaption')[1]
    ?.replace(/<[^>]+>/g, '') ?? '';

describe('the caption of a figure', () => {
  it('gives a note once when the source line already holds it', () => {
    const text = caption('Bank (2026). A note on the data.', 'A note on the data.');
    expect(text.split('A note on the data.')).toHaveLength(2);
  });

  it('stops the source line after its last note marker when a note shows', () => {
    const one = caption('Bank (2026)[^1]. Words that repeat the note.', 'The note.');
    expect(one).toContain('The note.');
    expect(one).not.toContain('Words that repeat');
    // Two markers: the cut keeps both.
    const two = caption('A (2026)[^1]; B (2025)[^2]. Words after.', 'The note.');
    expect(two).toContain('B (2025)');
    expect(two).not.toContain('Words after');
  });

  it('keeps the full source line when no note shows', () => {
    expect(caption('Bank (2026)[^1]. Words after.', '')).toContain('Words after.');
  });
});
