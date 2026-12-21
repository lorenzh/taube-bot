import { MARKDOWN_PIECE_CHARS } from '@taube-bot/shared/contracts';
import { createMarkdownEngine } from './markdown-engine';
import { renderPieces } from './render-pieces';

const html = (markdown: string) => renderPieces(markdown).join('');

describe('renderPieces', () => {
  it('§10.4: renders headings, lists, a table, a quote and highlighted code', () => {
    const out = html(
      [
        '# Titel',
        '',
        '- eins',
        '- zwei',
        '',
        '| a | b |',
        '| - | - |',
        '| 1 | 2 |',
        '',
        '> Zitat',
        '',
        '```ts',
        'const x = 1;',
        '```',
      ].join('\n'),
    );

    expect(out).toContain('<h1>Titel</h1>');
    expect(out).toContain('<li>eins</li>');
    expect(out).toContain('<table>');
    expect(out).toContain('<blockquote>');
    expect(out).toContain('<span class="hljs-keyword">const</span>');
  });

  it.each(['unknown', '', 'constructor', 'ts"><img src=x>'])(
    '§10.4: shows %s code as escaped text',
    (language) => {
      const out = html(['~~~' + language, '<img src=x>', '~~~'].join('\n'));
      expect(out).toBe('<pre><code>&lt;img src=x&gt;\n</code></pre>\n');
    },
  );

  it('§10.4: keeps large blocks plain and limits markup expansion', () => {
    for (const code of ['const x = 1;'.repeat(800), '1,'.repeat(4000)]) {
      expect(html(['~~~ts', code, '~~~'].join('\n'))).toBe(
        '<pre><code>' + code + '\n</code></pre>\n',
      );
    }
  });

  it('§10.4: shows raw HTML as text, in a block and inline', () => {
    const out = html('<script>alert(1)</script>\n\nText <img src=x onerror=alert(1)> mehr');

    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it.each(['https://example.org/a?b=1&c=2', 'http://example.org', 'mailto:me@example.org'])(
    '§10.4: keeps a link to %s',
    (href) => {
      expect(html(`[Text](${href})`)).toContain(
        `<a href="${href.replaceAll('&', '&amp;')}">Text</a>`,
      );
    },
  );

  it.each([
    ['javascript:alert(1)', 'a javascript: address'],
    ['JaVaScRiPt:alert(1)', 'a mixed-case javascript: address'],
    ['data:text/html,<b>x</b>', 'a data: address'],
    ['./notes.md', 'a relative path'],
    ['#anchor', 'an anchor'],
  ])('§10.4: shows the text only for %s (%s)', (href) => {
    const out = html(`[Klick](${href})`);

    expect(out).not.toContain('<a');
    expect(out).toContain('Klick');
  });

  it('§10.4: never loads an image; an address becomes a link, a script address only its text', () => {
    const remote = html('![Logo](https://example.org/logo.png)');
    const script = html('![Böse](javascript:alert(1))');

    expect(remote).not.toContain('<img');
    expect(remote).toContain('<a href="https://example.org/logo.png">Logo</a>');
    expect(script).not.toContain('<img');
    expect(script).not.toContain('<a');
    expect(script).toContain('Böse');
  });

  it('shows a task list as text, without a form control', () => {
    const out = html('- [x] fertig\n- [ ] offen');

    expect(out).not.toContain('<input');
    expect(out).toContain('[x] fertig');
    expect(out).toContain('[ ] offen');
  });

  it('answers a short text with one piece and an empty text with none', () => {
    expect(renderPieces('Hallo')).toEqual(['<p>Hallo</p>\n']);
    expect(renderPieces('')).toEqual([]);
  });

  it('§10.4: splits a long text into pieces of whole blocks that add up to the whole render', () => {
    const paragraph = `${'Wort '.repeat(200)}\n\n`;
    const markdown = paragraph.repeat(Math.ceil((MARKDOWN_PIECE_CHARS * 3) / paragraph.length));

    const pieces = renderPieces(markdown);

    expect(pieces.length).toBeGreaterThan(2);
    for (const piece of pieces) expect(piece.startsWith('<p>')).toBe(true);
    expect(pieces.join('')).toBe(createMarkdownEngine().parse(markdown));
  });
});
