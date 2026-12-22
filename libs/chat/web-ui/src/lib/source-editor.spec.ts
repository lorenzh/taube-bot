import { TestBed } from '@angular/core/testing';
import { SourceEditor } from './source-editor';

async function render(text: string) {
  const fixture = TestBed.createComponent(SourceEditor);
  fixture.componentRef.setInput('label', 'Instructions');
  fixture.componentRef.setInput('language', 'markdown');
  fixture.componentRef.setInput('text', text);
  fixture.componentInstance.edited.subscribe((value) =>
    fixture.componentRef.setInput('text', value),
  );
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const area = root.querySelector('textarea') as HTMLTextAreaElement;
  const mirror = root.querySelector('ta-source-view') as HTMLElement;
  return { root, area, mirror, fixture };
}

describe('inline highlighting', () => {
  it('updates while typing without replacing the input or moving the selection', async () => {
    const { fixture, area, mirror, root } = await render('# Start');
    expect(area.value).toBe('# Start');
    expect(area.getAttribute('aria-label')).toBe('Instructions');
    expect(mirror.getAttribute('aria-hidden')).toBe('true');
    area.focus();
    area.value = '**Bold** <img src=x>\n';
    area.setSelectionRange(2, 6);
    area.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(mirror.textContent).toBe(area.value);
    expect(mirror.querySelector('.font-bold')?.textContent).toBe('**Bold**');
    expect(root.querySelector('img')).toBeNull();
    expect(document.activeElement).toBe(area);
    expect([area.selectionStart, area.selectionEnd]).toEqual([2, 6]);
  });
  it('matches textarea line endings and scroll offsets', async () => {
    const { area, mirror } = await render('one\r\ntwo\r');
    expect(mirror.textContent).toBe(area.value);
    area.scrollTop = 80;
    area.scrollLeft = 8;
    area.dispatchEvent(new Event('scroll'));
    expect(mirror.scrollTop).toBe(80);
    expect(mirror.scrollLeft).toBe(8);
  });
  it('uses native text while composing and skips highlighting oversized drafts', async () => {
    const { fixture, area, mirror } = await render('draft');
    area.dispatchEvent(new Event('compositionstart'));
    await fixture.whenStable();
    expect(mirror.hidden).toBe(true);
    area.dispatchEvent(new Event('compositionend'));
    await fixture.whenStable();
    expect(mirror.hidden).toBe(false);
    fixture.componentRef.setInput('invalid', true);
    await fixture.whenStable();
    expect(mirror.hidden).toBe(true);
    expect(mirror.textContent).toBe('');
    expect(area.value).toBe('draft');
  });
});
