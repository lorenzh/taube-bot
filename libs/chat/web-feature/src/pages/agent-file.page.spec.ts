import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideI18n } from '@taube-bot/shared/i18n';
import { agent } from '../testing';
import AgentFilePage from './agent-file.page';

const url = '/api/agents/writer';
const writer = {
  ...agent(),
  instruction: '# Rules\n**bold** and `code`',
  setupScript: 'echo hello',
};

async function render(field: 'instruction' | 'setupScript', record = writer) {
  TestBed.configureTestingModule({
    providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(AgentFilePage);
  const http = TestBed.inject(HttpTestingController);
  fixture.componentRef.setInput('id', 'writer');
  fixture.componentRef.setInput('field', field);
  fixture.detectChanges();
  http.expectOne(url).flush(record);
  const root = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(root.querySelector('header')?.textContent).toContain('Writer');
    expect(root.querySelector('h1')?.textContent).toContain(
      field === 'instruction' ? 'Anweisungen' : 'Setup',
    );
  });
  const button = (id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
  const edit = (value: string) => {
    const area = root.querySelector('textarea') as HTMLTextAreaElement;
    expect(area.value).toBe(record[field]);
    area.value = value;
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  return { fixture, root, http, button, edit };
}

describe('per-agent files', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.inject(HttpTestingController).verify();
  });
  it('formats Markdown as the owner types and keeps the draft on cancelled navigation', async () => {
    const { fixture, root, edit, button } = await render('instruction');
    const area = root.querySelector('textarea');
    expect(area?.getAttribute('aria-label')).toBe('Anweisungen');
    expect(button('edit')).toBeNull();
    expect(button('preview')).toBeNull();
    expect(button('save')?.disabled).toBe(true);
    const mirror = root.querySelector('ta-source-view[aria-hidden=true]');
    expect(mirror?.textContent).toBe(writer.instruction);
    expect(root.querySelector('a')?.getAttribute('href')).toBe('/agents/writer/settings');
    edit('## Revised');
    expect(mirror?.textContent).toBe('## Revised');
    expect(button('save')?.disabled).toBe(false);
    const discard = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(fixture.componentInstance.canDeactivate()).toBe(false);
    expect(discard).toHaveBeenCalledOnce();
    expect(root.querySelector('textarea')).toBe(area);
    expect(area?.value).toBe('## Revised');
  });
  it('keeps the setup editor mounted while saving and after success', async () => {
    const { fixture, edit, button, root, http } = await render('setupScript');
    const area = root.querySelector('textarea');
    const setupScript = 'echo "hello" # revised';
    edit(setupScript);
    expect(root.querySelector('ta-source-view')?.textContent).toBe(setupScript);
    button('save')?.click();
    fixture.detectChanges();
    expect(area?.disabled).toBe(true);
    expect(button('save')?.disabled).toBe(true);
    http.expectOne(url).flush(writer);
    const save = await vi.waitFor(() => http.expectOne(url));
    expect(save.request.body).toEqual({ setupScript });
    save.flush({ ...writer, setupScript });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(area?.disabled).toBe(false);
    });
    expect(root.querySelector('textarea')).toBe(area);
    expect(area?.value).toBe(setupScript);
    expect(button('save')?.disabled).toBe(true);
  });
  it('blocks oversized shell input and offline saves', async () => {
    const { fixture, edit, button, root } = await render('setupScript');
    edit('ü'.repeat(8193));
    expect(button('save')?.disabled).toBe(true);
    expect(root.querySelector('[role=alert]')?.textContent).toContain('16 KiB');
    const area = root.querySelector('textarea') as HTMLTextAreaElement;
    area.value = 'echo ok';
    area.dispatchEvent(new Event('input'));
    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();
    expect(button('save')?.disabled).toBe(true);
    window.dispatchEvent(new Event('online'));
    fixture.detectChanges();
    expect(button('save')?.disabled).toBe(false);
  });
  it.each(['too-large', 'not-a-file'] as const)(
    'never offers an empty replacement for %s',
    async (setupScriptState) => {
      const { root, button } = await render('setupScript', {
        ...writer,
        setupScript: '',
        setupScriptState,
      });
      expect(root.querySelector('[role=alert]')).toBeTruthy();
      expect(button('edit')).toBeNull();
      expect(button('save')).toBeNull();
      expect(root.querySelector('textarea')).toBeNull();
    },
  );
});
