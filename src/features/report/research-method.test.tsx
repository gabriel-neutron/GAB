import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnnexMethod } from './research-method';

describe('Annex A on the About page', () => {
  const html = renderToString(<AnnexMethod />);

  it('shows the sections of the final text with their codes, and their anchors', () => {
    expect(html).toMatch(/A\.1(<!-- -->)? (<!-- -->)?The database/);
    expect(html).toContain('id="annex-a-2"');
  });

  it('turns a note marker into its short reference and a key into bold text', () => {
    expect(html).not.toMatch(/\[\^|\*\*/);
    expect(html).toContain('(UK Ministry of Defence');
    expect(html).toContain('<strong class="font-medium">Persons:</strong>');
  });
});
