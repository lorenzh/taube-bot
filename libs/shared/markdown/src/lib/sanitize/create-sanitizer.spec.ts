import { createSanitizer } from './create-sanitizer';

const sanitize = createSanitizer(window);

describe('createSanitizer', () => {
  it('keeps what Markdown produces', () => {
    const html =
      '<h2>T</h2><p><strong>a</strong> <em>b</em> <code>c</code></p><ol start="3"><li>x</li></ol>';

    expect(sanitize(html)).toBe(html);
  });

  it('§10.4: preserves only recognized token classes inside code', () => {
    const token = '<span class="hljs-keyword">const</span>';
    expect(sanitize('<pre><code>' + token + '</code></pre>')).toContain(token);
    expect(sanitize(token)).not.toContain('class');
    expect(sanitize('<code><span class="hljs-keyword fixed">x</span></code>')).not.toContain(
      'class',
    );
    expect(sanitize('<code><span class="fixed">x</span></code>')).not.toContain('class');
  });

  it.each([
    ['a script element', '<p>a</p><script>window.pwned = 1</script>', '<p>a</p>'],
    ['an event handler', '<p onclick="window.pwned = 1">a</p>', '<p>a</p>'],
    ['an image with onerror', '<img src="x" onerror="window.pwned = 1">', ''],
    ['an svg with onload', '<svg onload="window.pwned = 1"><circle r="5"></circle></svg>', ''],
    ['an svg script', '<svg><script>window.pwned = 1</script></svg>', ''],
    ['an iframe', '<iframe src="https://example.org"></iframe>', ''],
    ['a form', '<form action="https://example.org"><input name="q"></form>', ''],
    ['math markup', '<math><mi>x</mi></math>', ''],
    ['a style attribute', '<p style="position:fixed;inset:0">a</p>', '<p>a</p>'],
    ['a class and an id', '<p class="x" id="y">a</p>', '<p>a</p>'],
    ['a data attribute', '<p data-x="1">a</p>', '<p>a</p>'],
  ])('§10.4: removes %s', (_case, dirty, clean) => {
    expect(sanitize(dirty)).toBe(clean);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java&#x09;script:alert(1)',
    'jav&#x61;script:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'ftp://example.org/file',
    '//example.org/path',
    '/relative',
  ])('§10.4: drops the address %s of a link', (href) => {
    const out = sanitize(`<a href="${href}">Text</a>`);

    expect(out).not.toContain('href');
    expect(out).toContain('Text');
  });

  it('§10.4: gives every link a new tab without a handle on this page', () => {
    const out = sanitize(
      '<a href="https://example.org/a">eins</a> <a href="mailto:me@example.org">zwei</a>',
    );

    const links = new DOMParser().parseFromString(out, 'text/html').querySelectorAll('a');
    expect(links).toHaveLength(2);
    for (const link of Array.from(links)) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('§10.4: overrides a target and rel the agent wrote', () => {
    const out = sanitize('<a href="https://example.org" target="_self" rel="opener">x</a>');

    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('opener"');
  });

  it('removes a link target set on an element that is not a link', () => {
    expect(sanitize('<p target="_blank" rel="x">a</p>')).toBe('<p>a</p>');
  });
});
