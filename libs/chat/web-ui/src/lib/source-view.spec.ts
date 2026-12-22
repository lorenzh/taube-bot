import { TestBed } from '@angular/core/testing';
import { SourceView } from './source-view';

async function render(text: string, language: 'markdown' | 'bash') {
  const fixture = TestBed.createComponent(SourceView);
  fixture.componentRef.setInput('text', text);
  fixture.componentRef.setInput('language', language);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.textContent).toBe(text);
  return root;
}

describe('SourceView', () => {
  it('styles Markdown without dropping delimiters, indentation or line breaks', async () => {
    const root = await render('# Heading\r\n\n  - **bold** and `code`  \n', 'markdown');
    expect(root.querySelector('.font-semibold')?.textContent).toBe('# Heading');
    expect(root.querySelector('.font-bold')?.textContent).toBe('**bold**');
    expect(root.querySelector('.font-mono')?.textContent).toBe('`code`');
  });

  it('keeps fenced Markdown literal and never creates active content', async () => {
    const root = await render(
      '```md\n**literal**\n```\n![image](/url) <img src="/url"> <script>alert()</script> [link](/url)',
      'markdown',
    );
    expect(root.querySelector('.font-bold, img, script, a')).toBeNull();
    expect(root.querySelector('.font-mono')).toBeTruthy();
  });

  it('distinguishes shell strings from comments', async () => {
    const root = await render('echo "# hi" # comment\n', 'bash');
    expect(root.querySelector('.italic')?.textContent).toBe('# comment');
    expect(root.classList.contains('font-mono')).toBe(true);
  });

  it('bounds DOM work on dense input while retaining the whole source', async () => {
    const root = await render('`a` '.repeat(4096), 'markdown');
    expect(root.children.length).toBeLessThanOrEqual(1024);
  });
});
