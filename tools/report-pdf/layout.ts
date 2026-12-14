// The layout pass of the report PDF. Chromium runs `layout` in the printed page, before the print:
// the function must hold all its code, because Playwright sends only its text to the browser.
//
// The templates are the pages of the design. Where the notes of a page do not fit at its foot,
// the pass moves the end of the page body to the next page of the same part, line by line, so
// that each note stays whole on the page of its call. Where no next page of the same part is
// there, it first makes the notes of that page smaller (never below 7 pt), then adds a page.
// The pass also makes the links of the notes, and it reports each fault that remains.

export interface LayoutInput {
  /** The label of the added link line of a note. */
  readonly linkLabel: string;
  /** The URL of a source document for each note number, from an exact match only. */
  readonly links: Readonly<Record<string, string>>;
}

export interface LayoutResult {
  readonly faults: string[];
  readonly internalLinks: number;
  readonly textUrls: number;
  readonly addedLinks: number;
  readonly notesWithNoLink: number;
  readonly pages: number;
}

export function layout({ linkLabel, links }: LayoutInput): LayoutResult {
  // A URL ends before a stop or a closing bracket of the sentence; a pair of brackets inside it stays.
  const URL = /https?:\/\/(?:\([^\s<()]*\)|[^\s<()])*(?:\([^\s<()]*\)|[^\s<.,;()])/g;
  const LINK = 'color: inherit; text-decoration: none';
  // The size and the leading of the notes, from the size of the design to 7 pt.
  const SIZES = [
    ['11px', '14.5px'],
    ['10.5px', '14px'],
    ['10px', '13.5px'],
    ['9.5px', '12.5px'],
  ] as const;
  // The size and the leading of the text of the introduction, when it must be smaller to fit on one page.
  const TEXT = [
    ['14px', '20px'],
    ['13.5px', '19px'],
    ['13px', '18.5px'],
    ['12.7px', '18px'],
  ] as const;
  // The first pages (cover, summary, contents with the list of figures) are fixed: no text comes into them
  // from another page.
  const FIXED = 3;
  // Each part starts on a new page: no part joins the page of the part before it.
  const JOIN = Infinity;

  const sheets = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('.sheet'));
  const sheetAt = (index: number): HTMLElement => {
    const sheet = sheets()[index];
    if (!sheet) throw new Error(`page ${index} is missing`);
    return sheet;
  };
  const columnOf = (sheet: Element): HTMLElement | undefined =>
    Array.from(sheet.querySelectorAll<HTMLElement>('div')).find((div) => {
      const height = parseInt(div.style.height, 10);
      return height > 900 && height < 1100 && div.style.flexDirection === 'column';
    });
  const columnAt = (index: number): HTMLElement => {
    const column = columnOf(sheetAt(index));
    if (!column) throw new Error(`page ${index} has no column`);
    return column;
  };
  const bodyOf = (column: HTMLElement): HTMLElement => column.children[0] as HTMLElement;
  const footOf = (column: HTMLElement): HTMLElement => column.children[1] as HTMLElement;
  const isRow = (el: Element): boolean =>
    (el as HTMLElement).style.gridTemplateColumns !== '' && el.children.length === 2;
  const rowsOf = (column: HTMLElement): HTMLElement[] =>
    Array.from(footOf(column).querySelectorAll<HTMLElement>(':scope > div > div')).filter(isRow);
  const numberOf = (row: Element): string => row.firstElementChild?.textContent.trim() ?? '';
  const over = (column: HTMLElement): boolean => column.scrollHeight > column.clientHeight;
  const folioOf = (sheet: Element): HTMLElement | null =>
    sheet.firstElementChild?.lastElementChild as HTMLElement | null;
  const isHeading = (el: Element): boolean =>
    el.matches('h1, h2, h3') || el.querySelector(':scope > h2, :scope > h3') !== null;
  const startsPart = (column: HTMLElement): boolean =>
    Array.from(bodyOf(column).children).some(
      (el) => el.matches('h2') || el.querySelector(':scope > h2'),
    );

  // 1. The links of the notes. Each URL of the text is a link, each "n. X" goes to note X, and a
  // note with no URL gets one link line when a document matches it exactly.
  let internalLinks = 0;
  let textUrls = 0;
  let addedLinks = 0;
  let notesWithNoLink = 0;
  const allRows = sheets().flatMap((sheet) => {
    const column = columnOf(sheet);
    return column ? rowsOf(column) : [];
  });
  for (const row of allRows) row.id = `note-${numberOf(row)}`;
  // The model of an empty block of notes: its box and its short rule.
  const model = allRows[0]?.parentElement ?? null;
  const wrap = (text: Text, pattern: RegExp, href: (match: string) => string | null): number => {
    let count = 0;
    let node = text;
    for (;;) {
      pattern.lastIndex = 0;
      const match = pattern.exec(node.data);
      if (!match) break;
      const target = href(match[0]);
      const rest: Text = node.splitText(match.index);
      const after = rest.splitText(match[0].length);
      if (target !== null) {
        const a = document.createElement('a');
        a.href = target;
        a.setAttribute('style', LINK);
        rest.replaceWith(a);
        a.append(rest);
        count += 1;
      }
      node = after;
    }
    return count;
  };
  const textNodes = (root: Node): Text[] => {
    const out: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) out.push(walker.currentNode as Text);
    return out;
  };
  for (const row of allRows) {
    const text = row.children[1] as HTMLElement;
    let urls = 0;
    for (const node of textNodes(text))
      urls += wrap(node, new RegExp(URL.source, 'g'), (url) => url);
    for (const node of textNodes(text))
      internalLinks += wrap(node, /\bn\. (\d+)/g, (match) => {
        const id = `note-${match.slice(3)}`;
        return document.getElementById(id) ? `#${id}` : null;
      });
    textUrls += urls;
    if (urls > 0) continue;
    const url = links[numberOf(row)];
    if (url === undefined) {
      notesWithNoLink += 1;
      continue;
    }
    const line = document.createElement('span');
    line.setAttribute('style', 'display: block');
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('style', LINK);
    a.textContent = url;
    line.append(`${linkLabel} `, a);
    text.append(line);
    addedLinks += 1;
  }

  // 2. Each note goes to the page of its call, in the order of the numbers.
  const rehome = (): void => {
    const all = sheets();
    const pageOfCall = new Map<string, HTMLElement>();
    for (const sheet of all) {
      const column = columnOf(sheet);
      if (!column) continue;
      for (const sup of Array.from(bodyOf(column).querySelectorAll('sup[data-fn]')))
        if (!pageOfCall.has(sup.getAttribute('data-fn') ?? ''))
          pageOfCall.set(sup.getAttribute('data-fn') ?? '', column);
    }
    for (const sheet of all) {
      const column = columnOf(sheet);
      if (!column) continue;
      for (const row of rowsOf(column)) {
        const home = pageOfCall.get(numberOf(row));
        if (home === undefined || home === column) continue;
        let box = footOf(home).firstElementChild as HTMLElement | null;
        if (box === null && model !== null) {
          box = model.cloneNode(false) as HTMLElement;
          const rule = model.firstElementChild;
          if (rule) box.append(rule.cloneNode(true));
          footOf(home).append(box);
        }
        const next = rowsOf(home).find((other) => Number(numberOf(other)) > Number(numberOf(row)));
        if (next) next.before(row);
        else box?.append(row);
      }
    }
    for (const sheet of all) {
      const column = columnOf(sheet);
      const box = column ? footOf(column).firstElementChild : null;
      if (column && box && rowsOf(column).length === 0) box.remove();
      const [size = '', leading = ''] = column?.dataset['notes']?.split(' ') ?? [];
      if (column && size !== '')
        for (const row of rowsOf(column)) {
          row.style.fontSize = size;
          row.style.lineHeight = leading;
        }
    }
  };

  // The start of each line of a paragraph, as a point in its text.
  const lines = (p: HTMLElement): { node: Text; offset: number }[] => {
    const out: { node: Text; offset: number }[] = [];
    let top = -Infinity;
    for (const node of textNodes(p)) {
      if (node.parentElement?.closest('sup')) continue;
      for (const word of node.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + 1);
        const rect = range.getClientRects()[0];
        if (rect && rect.top > top + 2) {
          out.push({ node, offset: word.index });
          top = rect.top;
        }
      }
    }
    return out;
  };
  const plain = (p: Element): string => {
    const copy = p.cloneNode(true) as Element;
    copy.querySelectorAll('sup').forEach((sup) => sup.remove());
    return copy.textContent.trim();
  };
  // A paragraph that ends with no stop goes on at the top of the next page.
  const goesOn = (p: Element, next: Element | null): boolean =>
    p.tagName === 'P' && next?.tagName === 'P' && !/[.!?:;»”"')\]…]$/.test(plain(p));

  // A new page after `sheet`: the same frame, with no body and no notes, and the next folio.
  const folioStyles = (): Map<number, string> => {
    const styles = new Map<number, string>();
    for (const other of sheets()) {
      const folio = folioOf(other);
      const number = Number(folio?.textContent);
      if (folio && Number.isInteger(number) && number > 0)
        styles.set(number % 2, folio.getAttribute('style') ?? '');
    }
    return styles;
  };
  const renumber = (from: number, step: 1 | -1, styles: Map<number, string>): void => {
    for (const other of sheets().slice(from)) {
      const folio = folioOf(other);
      const number = Number(folio?.textContent);
      if (!folio || !Number.isInteger(number) || number <= 0) continue;
      folio.textContent = String(number + step);
      folio.setAttribute('style', styles.get((number + step) % 2) ?? '');
    }
  };
  const addPage = (sheet: HTMLElement): void => {
    const styles = folioStyles();
    const copy = sheet.cloneNode(true) as HTMLElement;
    const column = columnOf(copy);
    if (!column) return;
    bodyOf(column).replaceChildren();
    footOf(column).replaceChildren();
    delete column.dataset['notes'];
    copy.setAttribute('data-added', '');
    sheet.after(copy);
    renumber(sheets().indexOf(copy), 1, styles);
  };

  // The notes of one page keep one size: the page keeps it, and each note that comes in takes it.
  const sized = (column: HTMLElement, [size, leading]: readonly [string, string]): void => {
    column.dataset['notes'] = `${size} ${leading}`;
    for (const row of rowsOf(column)) {
      row.style.fontSize = size;
      row.style.lineHeight = leading;
    }
  };

  // The type of the text pages: a denser body and bibliography keep the report short. The pass sets
  // it here, so that a change of the words of a template keeps it.
  for (const sheet of sheets().slice(FIXED)) {
    const column = columnOf(sheet);
    if (!column) continue;
    for (const el of Array.from(
      bodyOf(column).querySelectorAll<HTMLElement>(':scope > p, :scope > h3'),
    )) {
      if (el.style.fontSize === '15px') {
        el.style.fontSize = '13.5px';
        el.style.lineHeight = '19px';
        if (el.style.marginBottom === '12px') el.style.marginBottom = '10px';
      }
      if (el.tagName === 'H3' && el.style.marginTop === '32px') el.style.marginTop = '24px';
      if (el.style.maxWidth === '576px') el.style.maxWidth = '610px';
    }
    for (const entry of Array.from(bodyOf(column).querySelectorAll<HTMLElement>('p[id^="ref-"]'))) {
      // 9.4px is 7 pt, the floor of the print.
      entry.style.fontSize = '9.4px';
      entry.style.lineHeight = '10px';
      entry.style.marginBottom = '1px';
    }
    sized(column, SIZES[0]);
  }

  // The edge of a page: no margin above its first block, and none below its last one.
  const style = document.createElement('style');
  style.textContent =
    '[data-body] > :first-child { margin-top: 0 !important } [data-body] > :last-child { margin-bottom: 0 !important }';
  document.head.append(style);
  for (const sheet of sheets()) {
    const column = columnOf(sheet);
    if (!column) continue;
    bodyOf(column).setAttribute('data-body', '');
    // The body holds its floats, so that its height is the height of its content.
    bodyOf(column).style.display = 'flow-root';
  }

  rehome();
  const faults: string[] = [];

  // A block with `data-keep` is the title or the head of a table: it stays with the row after it.
  const keepNext = (el: Element): boolean =>
    isHeading(el) ||
    (el as HTMLElement).dataset['keep'] !== undefined ||
    (el.tagName === 'FIGURE' && getComputedStyle(el).float !== 'none');

  // The head and the tail of a paragraph, cut at the start of a line. The two halves of one cut
  // carry the same number.
  let cuts = 0;
  const cut = (
    p: HTMLElement,
    at: { node: Text; offset: number },
  ): { head: HTMLElement; tail: HTMLElement } => {
    const index = textNodes(p).indexOf(at.node);
    cuts += 1;
    const id = String(cuts);
    const copy = (keepTail: boolean): HTMLElement => {
      const c = p.cloneNode(true) as HTMLElement;
      const node = textNodes(c)[index];
      const range = document.createRange();
      if (keepTail) {
        range.setStart(c, 0);
        range.setEnd(node ?? c, node ? at.offset : 0);
      } else {
        range.setStart(node ?? c, node ? at.offset : 0);
        range.setEnd(c, c.childNodes.length);
      }
      range.deleteContents();
      c.setAttribute('data-cut', id);
      return c;
    };
    const head = copy(false);
    const tail = copy(true);
    tail.removeAttribute('id');
    tail.style.textIndent = '0';
    return { head, tail };
  };

  // The text of one page fills the page: the blocks that fit, then the lines of the next
  // paragraph that fit (three lines at least stay at the foot, three at least go to the next page).
  const fill = (column: HTMLElement, nextColumn: HTMLElement): void => {
    const body = bodyOf(column);
    const nextBody = bodyOf(nextColumn);
    let blocks = Array.from(body.children) as HTMLElement[];
    const lead = parseFloat(getComputedStyle(body.querySelector('p') ?? body).lineHeight) || 20;
    // The figures that go to the top of the next page, with the text after them filling this page.
    let deferred: HTMLElement[] = [];
    const put = (m: number, split?: { head: HTMLElement; tail: HTMLElement }): void => {
      body.replaceChildren(...blocks.slice(0, m), ...(split ? [split.head] : []));
      // The end of a cut paragraph comes first: a figure never stands inside a paragraph.
      nextBody.replaceChildren(
        ...(split ? [split.tail] : []),
        ...deferred,
        ...blocks.slice(m + (split ? 1 : 0)),
      );
      // A heading at the top of a page, after a float, goes beside the float.
      for (const top of [body, nextBody]) {
        const [a, b] = Array.from(top.children) as HTMLElement[];
        if (a && b && a.tagName === 'FIGURE' && keepNext(a) && isHeading(b)) b.style.clear = 'none';
      }
      // A page that starts in a table gets the head row of the table again.
      const top = nextBody.firstElementChild as HTMLElement | null;
      const below = top?.nextElementSibling as HTMLElement | null;
      const head = document.querySelector<HTMLElement>('[data-head]:not([data-head-copy])');
      if (
        top &&
        head &&
        top.dataset['head'] === undefined &&
        (top.dataset['row'] !== undefined ||
          (top.dataset['keep'] !== undefined && below?.dataset['row'] !== undefined))
      ) {
        const copy = head.cloneNode(true) as HTMLElement;
        copy.dataset['headCopy'] = '';
        nextBody.prepend(copy);
      }
      rehome();
    };
    const search = (): { m: number; split?: { head: HTMLElement; tail: HTMLElement } } => {
      let lo = 0;
      let hi = blocks.length;
      // A block with `data-break` starts a page: no block from it on stays on this page.
      const stop = blocks.findIndex((block, i) => i > 0 && block.dataset['break'] !== undefined);
      if (stop > 0) hi = stop;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        put(mid);
        if (over(column)) hi = mid - 1;
        else lo = mid;
      }
      if (lo === blocks.length) return { m: lo };
      const next = blocks[lo];
      if (next?.tagName === 'P') {
        put(lo + 1);
        const starts = lines(next);
        let low = 2;
        let high = starts.length - 3;
        let best: { head: HTMLElement; tail: HTMLElement } | undefined;
        while (low < high) {
          const mid = Math.ceil((low + high) / 2);
          const at = starts[mid];
          if (!at) break;
          const split = cut(next, at);
          put(lo, split);
          if (over(column)) high = mid - 1;
          else {
            low = mid;
            best = split;
          }
        }
        if (best) return { m: lo, split: best };
      }
      return { m: lo };
    };

    const gap = (): number =>
      footOf(column).getBoundingClientRect().top - body.getBoundingClientRect().bottom;
    // The best split of the blocks: a heading, or a float, stays with the block that follows it.
    const plan = (): {
      m: number;
      split?: { head: HTMLElement; tail: HTMLElement } | undefined;
      gap: number;
    } => {
      const found = search();
      const { split } = found;
      let { m } = found;
      if (!split) while (m > 0 && keepNext(blocks[m - 1] as Element)) m -= 1;
      put(m, split);
      return { m, split, gap: gap() };
    };
    let best = plan();
    // A figure that does not fit shrinks, with the figures before it on the page, to 85% at most.
    const squeeze = (): void => {
      const stuck = blocks[best.m];
      if (best.split || best.gap < 3 * lead || stuck?.tagName !== 'FIGURE' || keepNext(stuck))
        return;
      const group = [...blocks.slice(0, best.m), stuck].filter(
        (block) => block.tagName === 'FIGURE' && !keepNext(block),
      );
      const scale = [0.95, 0.9, 0.85].find((candidate) => {
        for (const figure of group) figure.style.zoom = String(candidate);
        put(best.m + 1);
        return !over(column);
      });
      if (scale === undefined) for (const figure of group) figure.style.zoom = '';
      else best = plan();
    };
    // The figure shrinks first, when that lets it stay on this page.
    squeeze();
    // A figure that does not fit goes to the top of the next page, and the text after it comes
    // back to fill this page.
    let swapped = false;
    for (let figures = 0; figures < 3 && !best.split && best.gap >= 3 * lead; figures += 1) {
      let at = best.m;
      while (blocks[at] && keepNext(blocks[at] as Element) && blocks[at]?.tagName !== 'FIGURE')
        at += 1;
      const figure = blocks[at];
      const after = blocks[at + 1];
      if (figure?.tagName !== 'FIGURE' || !after || after.tagName === 'FIGURE') break;
      const saved = blocks;
      const kept = deferred;
      if (keepNext(figure)) {
        // A float gives way to the paragraphs after it, and goes to the top of the next page.
        if (after.tagName !== 'P' || swapped) break;
        swapped = true;
        let end = at + 1;
        while (saved[end]?.tagName === 'P') end += 1;
        blocks = [...saved.slice(0, at), ...saved.slice(at + 1, end), figure, ...saved.slice(end)];
      } else {
        deferred = [...kept, figure];
        blocks = saved.filter((block) => block !== figure);
        // A float right after a heading gives way to the first paragraph that follows it.
        const float = blocks.findIndex(
          (block, i) => i >= at && block.tagName === 'FIGURE' && keepNext(block),
        );
        const text = blocks[float + 1];
        if (float > 0 && text?.tagName === 'P' && isHeading(blocks[float - 1] as Element))
          blocks = [
            ...blocks.slice(0, float),
            text,
            ...blocks.slice(float, float + 1),
            ...blocks.slice(float + 2),
          ];
      }
      let other = plan();
      // The figures keep their order: a figure that the text passes goes to the next page too.
      for (let again = 0; again < 3; again += 1) {
        const used = blocks.slice(0, other.m + (other.split ? 1 : 0));
        const passed = used.find((block) => block.tagName === 'FIGURE' && !keepNext(block));
        if (!passed || deferred.length === kept.length) break;
        deferred = [...deferred, passed];
        blocks = blocks.filter((block) => block !== passed);
        other = plan();
      }
      if (other.gap < best.gap - lead) best = other;
      else {
        deferred = kept;
        blocks = saved;
        best = plan();
        break;
      }
    }
    squeeze();
    // A hole above the notes shrinks when the notes get smaller and more text comes in.
    if (!best.split && best.gap > 4 * lead) {
      const before = best;
      let improved = false;
      for (const size of SIZES.slice(1)) {
        sized(column, size);
        const other = plan();
        if (other.gap < best.gap - lead) {
          best = other;
          improved = true;
        }
        if (best.gap <= 4 * lead) break;
      }
      if (!improved) {
        sized(column, SIZES[0]);
        best = before;
      }
    }
    if (best.m === 0 && !best.split) {
      // Nothing fits: the notes of the page get smaller, then the first block goes to the page.
      const size = SIZES.find((candidate) => {
        sized(column, candidate);
        put(1);
        return !over(column);
      });
      if (!size) sized(column, SIZES[0]);
      best = { m: 1, gap: 0 };
    }
    put(best.m, best.split);
    // A page that ends at a break has served it: the block starts the next page with no new break,
    // also when a figure of this page goes before it.
    const next = blocks[best.m];
    if (!best.split && next?.dataset['break'] !== undefined) delete next.dataset['break'];
    blocks = Array.from(nextBody.children) as HTMLElement[];
  };

  // The text of one part (from its first page to the page before the next part) flows page by
  // page, from the first page of the part.
  // With `join`, the next part follows the text of its page, and the flow goes on from there. The
  // result is the index of the last page of the flow.
  const flow = (first: number, join: boolean): number => {
    let end = first + 1;
    let starts = join ? 1 : 0;
    for (; end < sheets().length; end += 1) {
      const next = columnOf(sheetAt(end));
      if (!next) break;
      if (startsPart(next)) {
        if (starts === 0) break;
        starts -= 1;
      }
    }
    // The copies of the head row of a table go away: the new pages get their own.
    for (let j = first; j < end; j += 1)
      bodyOf(columnAt(j))
        .querySelectorAll('[data-head-copy]')
        .forEach((copy) => copy.remove());
    const host = bodyOf(columnAt(first));
    // On the first page too, a paragraph with no stop goes on in the next paragraph, before a figure.
    for (const el of Array.from(host.children)) {
      if (el.tagName !== 'P') continue;
      let last = el.previousElementSibling;
      while (last?.tagName === 'FIGURE') last = last.previousElementSibling;
      if (last && goesOn(last, el)) {
        last.append(' ', ...Array.from(el.childNodes));
        el.remove();
      }
    }
    for (let j = first + 1; j < end; j += 1) {
      const source = bodyOf(columnAt(j));
      while (source.firstElementChild) {
        const el = source.firstElementChild;
        // A figure between the two halves of a paragraph goes after the paragraph.
        let last = host.lastElementChild;
        while (last?.tagName === 'FIGURE' && el.tagName === 'P') last = last.previousElementSibling;
        if (last && goesOn(last, el)) {
          last.append(' ', ...Array.from(el.childNodes));
          el.remove();
        } else {
          // The title of a part that follows text has some room above it.
          if (join && isHeading(el) && host.children.length > 0)
            (el as HTMLElement).style.marginTop = '40px';
          host.append(el);
        }
      }
    }
    rehome();
    for (let k = first; k < 400; k += 1) {
      const column = columnAt(k);
      if (!over(column)) break;
      if (k + 1 >= end) {
        addPage(sheetAt(k));
        end += 1;
      }
      fill(column, columnAt(k + 1));
    }
    // A page with no body goes away.
    for (let k = end - 1; k > first; k -= 1) {
      const sheet = sheetAt(k);
      const column = columnAt(k);
      if (bodyOf(column).children.length > 0) continue;
      footOf(column).replaceChildren();
      const styles = folioStyles();
      sheet.remove();
      renumber(k, -1, styles);
      end -= 1;
    }
    return end - 1;
  };

  // The notes of a fixed page get smaller when they do not fit.
  for (const sheet of sheets().slice(0, FIXED)) {
    const column = columnOf(sheet);
    if (column && over(column) && !SIZES.some((size) => (sized(column, size), !over(column))))
      sized(column, SIZES[0]);
  }

  // The introduction fits on one page when it can: first the text, then the notes, get smaller.
  const intro = document.getElementById('sec-1')?.closest('.sheet');
  const introColumn = intro ? columnOf(intro) : undefined;
  if (introColumn) {
    // The float of the introduction needs no room below it.
    const float = bodyOf(introColumn).querySelector<HTMLElement>(':scope > figure');
    if (float) float.style.marginBottom = '0';
    const paragraphs = Array.from(bodyOf(introColumn).querySelectorAll<HTMLElement>(':scope > p'));
    const fitted = [null, ...TEXT].some((step) => {
      for (const p of paragraphs) {
        if (step) [p.style.fontSize, p.style.lineHeight] = step;
      }
      return SIZES.some((candidate) => {
        sized(introColumn, candidate);
        return !over(introColumn);
      });
    });
    if (!fitted) sized(introColumn, SIZES[0]);
  }

  // The label of the running header of each part title, read before the text moves.
  const labelOf = new Map<Element, string>();
  const headerOf = (column: HTMLElement): HTMLElement | null =>
    (column.previousElementSibling?.lastElementChild as HTMLElement | null) ?? null;
  for (const sheet of sheets()) {
    const column = columnOf(sheet);
    const label = column ? headerOf(column)?.textContent : undefined;
    if (column && label !== undefined)
      for (const h2 of Array.from(bodyOf(column).querySelectorAll('h2'))) labelOf.set(h2, label);
  }
  const room = (column: HTMLElement): number =>
    footOf(column).getBoundingClientRect().top - bodyOf(column).getBoundingClientRect().bottom;
  for (let index = FIXED; index < sheets().length; index += 1) {
    const column = columnOf(sheetAt(index));
    if (!column || !startsPart(column)) continue;
    // A part that ends on a page with much room left is followed by the next part on that page.
    let last = flow(index, false);
    for (let guard = 0; guard < 10; guard += 1) {
      const lastColumn = columnAt(last);
      const next = sheets()[last + 1];
      const nextColumn = next ? columnOf(next) : undefined;
      if (!nextColumn || !startsPart(nextColumn) || room(lastColumn) < JOIN) break;
      last = flow(last, true);
    }
  }

  // The running header of a page names the part of its first text.
  let current = '';
  for (const sheet of sheets()) {
    const column = columnOf(sheet);
    if (!column) continue;
    const titles = Array.from(bodyOf(column).querySelectorAll('h2'));
    const first = bodyOf(column).firstElementChild;
    const label =
      first && titles.length > 0 && (first.matches('h2') || first.querySelector('h2'))
        ? labelOf.get(titles[0] as Element)
        : current;
    const header = headerOf(column);
    if (header && label) header.textContent = label;
    const last = titles[titles.length - 1];
    current = (last ? labelOf.get(last) : undefined) ?? label ?? current;
  }

  // A hole on a page that is not the last page of its part: the last paragraph of the page before
  // goes down to this page, while the largest hole of the two pages gets smaller.
  const holeOf = (column: HTMLElement): number =>
    footOf(column).getBoundingClientRect().top - bodyOf(column).getBoundingClientRect().bottom;
  const opensPart = (column: HTMLElement): boolean => {
    const first = bodyOf(column).firstElementChild;
    return !!first && (first.matches('h2') || first.querySelector(':scope > h2') !== null);
  };
  for (let index = FIXED + 1, pass = 0; pass < 4; index += 1) {
    if (index >= sheets().length - 1) {
      index = FIXED;
      pass += 1;
      continue;
    }
    const column = columnOf(sheetAt(index));
    const previous = columnOf(sheetAt(index - 1));
    const following = columnOf(sheetAt(index + 1));
    if (!column || !previous || !following || opensPart(column) || opensPart(following)) continue;
    const lead =
      parseFloat(getComputedStyle(bodyOf(column).querySelector('p') ?? column).lineHeight) || 20;
    for (let step = 0; step < 6 && holeOf(column) > 3 * lead; step += 1) {
      const paragraphs = Array.from(bodyOf(previous).children).filter((el) => el.tagName === 'P');
      const moved = paragraphs[paragraphs.length - 1] as HTMLElement | undefined;
      if (!moved) break;
      // A paragraph above a table stays above it: the rows of the table do not go down with it.
      const below = moved.nextElementSibling as HTMLElement | null;
      if (below?.dataset['keep'] !== undefined || below?.dataset['row'] !== undefined) break;
      const worst = Math.max(holeOf(previous), holeOf(column));
      const origin = moved.nextElementSibling;
      const target = bodyOf(column);
      // The text that comes down goes above a figure at the top of the page, which follows it.
      const anchor = target.firstElementChild;
      const place = (el: Element): void => {
        if (anchor) anchor.before(el);
        else target.append(el);
      };
      const better = (): boolean =>
        !over(column) && !over(previous) && Math.max(holeOf(previous), holeOf(column)) < worst;
      // The whole paragraph goes down, with the heading before it.
      const [originalSize = SIZES[0][0], originalLeading = SIZES[0][1]] =
        column.dataset['notes']?.split(' ') ?? [];
      const head = moved.previousElementSibling;
      const unit = head && keepNext(head) ? [head, moved] : [moved];
      const first = unit[0];
      if (first && !(first.previousElementSibling && keepNext(first.previousElementSibling))) {
        for (const el of unit) place(el);
        rehome();
        // The notes of the page get smaller if that lets the text come in.
        if (better() || SIZES.slice(1).some((size) => (sized(column, size), better()))) continue;
        sized(column, [originalSize, originalLeading]);
        for (const el of unit) bodyOf(previous).insertBefore(el, origin);
        rehome();
      }
      // Else its last lines go down (3 lines at least stay, and 3 at least go).
      const starts = lines(moved);
      let chosen = 0;
      let smallest = worst;
      for (let s = starts.length - 3; s >= 3; s -= 1) {
        const at = starts[s];
        if (!at) continue;
        const { head, tail } = cut(moved, at);
        moved.replaceWith(head);
        place(tail);
        rehome();
        const now = Math.max(holeOf(previous), holeOf(column));
        if (
          !over(column) &&
          !over(previous) &&
          now < smallest &&
          lines(tail).length >= 3 &&
          lines(head).length >= 3
        ) {
          smallest = now;
          chosen = s;
        }
        tail.remove();
        head.replaceWith(moved);
      }
      const at = starts[chosen];
      if (chosen > 0 && at) {
        const { head, tail } = cut(moved, at);
        moved.replaceWith(head);
        place(tail);
      }
      rehome();
      break;
    }
  }

  // A page that the repair left too full gets smaller notes.
  for (const sheet of sheets()) {
    const column = columnOf(sheet);
    if (column && over(column) && !SIZES.some((size) => (sized(column, size), !over(column))))
      sized(column, SIZES[0]);
  }
  // A page that is not the last page of its part spreads a small hole over the space between
  // its blocks (80 px at most for each block).
  sheets().forEach((sheet, index) => {
    const column = columnOf(sheet);
    const next = sheets()[index + 1];
    const nextColumn = next ? columnOf(next) : undefined;
    const first = nextColumn ? bodyOf(nextColumn).firstElementChild : null;
    if (!column || !first || index < FIXED) return;
    if (first.matches('h2') || first.querySelector(':scope > h2')) return;
    const body = bodyOf(column);
    const blocks = Array.from(body.children) as HTMLElement[];
    const lead = parseFloat(getComputedStyle(body.querySelector('p') ?? body).lineHeight) || 20;
    const hole = footOf(column).getBoundingClientRect().top - body.getBoundingClientRect().bottom;
    if (blocks.length < 2 || hole < 2 * lead) return;
    const add = Math.min(80, hole / (blocks.length - 1));
    for (const block of blocks.slice(1)) block.style.paddingTop = `${add}px`;
  });

  // The two halves of a cut paragraph that end on one page are one paragraph again.
  for (const sheet of sheets()) {
    const column = columnOf(sheet);
    if (!column) continue;
    for (const el of Array.from(bodyOf(column).children)) {
      const last = el.previousElementSibling;
      const cutOf = last?.getAttribute('data-cut') ?? '';
      if (last && cutOf !== '' && cutOf === el.getAttribute('data-cut')) {
        last.append(' ', ...Array.from(el.childNodes));
        el.remove();
      }
    }
  }

  // 3. The page numbers of the contents and of the list of figures.
  for (const entry of Array.from(
    document.querySelectorAll<HTMLElement>('a[href^="#sec-"], a[href^="#fig-"]'),
  )) {
    if (entry.children.length < 3) continue;
    const target = document.getElementById(entry.getAttribute('href')?.slice(1) ?? '');
    const page = target?.closest('.sheet');
    const folio = page ? folioOf(page) : null;
    let number: Element | null = entry.lastElementChild;
    while (number?.firstElementChild) number = number.firstElementChild;
    if (folio && number) number.textContent = folio.textContent;
  }

  // 4. The checks: no clipped element, each note whole and on the page of its call.
  const all = sheets();
  all.forEach((sheet, index) => {
    const page = `page ${index + 1}`;
    for (const box of [sheet, ...Array.from(sheet.querySelectorAll<HTMLElement>('*'))]) {
      // The ASCII picture of the cover is a decoration, cut by its frame on purpose.
      if (box.closest('[aria-hidden="true"]')) continue;
      const style = getComputedStyle(box);
      if (style.overflow === 'visible' && box !== sheet) continue;
      if (box.querySelector('[aria-hidden="true"]')) {
        const frame = box.getBoundingClientRect();
        for (const inner of Array.from(box.querySelectorAll('*'))) {
          if (inner.closest('[aria-hidden="true"]')) continue;
          const rect = inner.getBoundingClientRect();
          if (rect.height > 0 && (rect.bottom > frame.bottom + 1 || rect.right > frame.right + 1))
            faults.push(`${page}: ${inner.tagName.toLowerCase()} is cut by the page`);
        }
      } else if (box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1)
        faults.push(
          `${page}: ${box.tagName.toLowerCase()} "${box.textContent.slice(0, 40)}" is cut`,
        );
    }
    const column = columnOf(sheet);
    if (!column) return;
    // A paragraph cut at the foot or at the top of a page keeps three lines at least on the page.
    const body = bodyOf(column);
    for (const [place, el] of [
      ['top', body.firstElementChild],
      ['foot', body.lastElementChild],
    ] as const)
      if (el?.tagName === 'P' && el.hasAttribute('data-cut') && lines(el as HTMLElement).length < 3)
        faults.push(`${page}: a paragraph has fewer than 3 lines at the ${place} of the page`);
    // A page that is not the last page of a part has no hole above its notes (4 lines at most).
    const nextColumn = all[index + 1] ? columnOf(all[index + 1] as Element) : undefined;
    const first = nextColumn ? bodyOf(nextColumn).firstElementChild : null;
    const endsPart = !first || first.matches('h2') || first.querySelector(':scope > h2') !== null;
    const lead = parseFloat(getComputedStyle(body.querySelector('p') ?? body).lineHeight) || 20;
    const hole = footOf(column).getBoundingClientRect().top - body.getBoundingClientRect().bottom;
    if (!endsPart && index >= FIXED && hole > 4 * lead)
      faults.push(`${page}: ${Math.round(hole / lead)} empty lines above the notes`);
    const bottom = column.getBoundingClientRect().bottom;
    for (const row of rowsOf(column)) {
      const number = numberOf(row);
      if (row.getBoundingClientRect().bottom > bottom + 1)
        faults.push(`${page}: note ${number} does not fit on the page`);
      const call = document.querySelector(`.sheet sup[data-fn="${number}"]`);
      if (call?.closest('.sheet') !== sheet)
        faults.push(`${page}: note ${number} is not on the page of its call`);
    }
  });
  // Each call has one note, and each note one call.
  const calls = Array.from(document.querySelectorAll('.sheet sup[data-fn]')).map(
    (sup) => sup.getAttribute('data-fn') ?? '',
  );
  const notes = Array.from(document.querySelectorAll('.sheet [id^="note-"]')).map((row) =>
    row.id.slice('note-'.length),
  );
  for (const number of new Set([...calls, ...notes]))
    if (calls.filter((call) => call === number).length !== 1 || !notes.includes(number))
      faults.push(`note ${number} has no row, no call, or more than one call`);
  return { faults, internalLinks, textUrls, addedLinks, notesWithNoLink, pages: all.length };
}
