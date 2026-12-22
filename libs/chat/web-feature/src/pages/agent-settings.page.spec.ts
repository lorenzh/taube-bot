import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import { provideI18n } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';
import { agent } from '../testing';
import AgentSettingsPage from './agent-settings.page';

const url = '/api/agents/writer';
const writer = { ...agent(), instruction: 'Write clearly.', model: 'old', effort: 'low' };
const ready = [
  { target: 'claude', models: ['old'], efforts: ['low'] },
  { target: 'codex', models: ['new'], efforts: ['high'] },
];

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideI18n(),
      provideRouter([]),
      provideSpartanHlm(),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(AgentSettingsPage);
  fixture.componentRef.setInput('id', 'writer');
  fixture.detectChanges();
  return { fixture, http, root: fixture.nativeElement as HTMLElement };
}

async function render(targets = ready, record = writer) {
  const { fixture, http, root } = setup();
  http.expectOne(url).flush(record);
  http.expectOne('/api/logins/targets').flush(targets);

  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(root.querySelector('header h1')?.textContent?.trim()).toBeTruthy();
    expect(root.querySelectorAll('ta-select-row')).toHaveLength(4);
  });
  const rows = fixture.debugElement
    .queryAll(By.directive(SelectRow))
    .map((el) => el.injector.get(SelectRow));
  const choose = (index: number, value: string) => {
    rows[index]?.valueChange.emit(value);
    fixture.detectChanges();
  };
  const button = (id: string) =>
    root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`) as HTMLButtonElement;
  return { fixture, http, rows, choose, button, root };
}

describe('agent settings', () => {
  it('names the agent in the header and links directly back to its chat', async () => {
    const { root } = await render();
    const header = root.querySelector('header');
    expect(header?.textContent).toContain('Writer');
    expect(header?.querySelector('h1')?.textContent).toContain('Agent-Einstellungen');
    expect(header?.querySelector('a')?.getAttribute('href')).toBe('/agents/writer');
  });

  it('shows localized defaults and ignores a late save after changing agents', async () => {
    const { fixture, http, root, choose, button } = await render();
    choose(2, '');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.textContent).toContain('Standard');
    });
    button('save').click();
    fixture.detectChanges();
    http.expectNone(url);
    button('confirm').click();
    const patch = http.expectOne({ method: 'PATCH', url });
    expect(patch.request.body).toEqual({ effort: null });
    fixture.componentRef.setInput('id', 'coder');
    fixture.detectChanges();
    http.expectOne('/api/agents/coder').flush(agent('coder', 'Coder'));
    http.expectOne('/api/logins/targets').flush(ready);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.textContent).toContain('Coder');
    });
    patch.flush({ ...writer, effort: null });
    await fixture.whenStable();
    expect(root.textContent).toContain('Coder');
    expect(root.textContent).not.toContain('Writer');
    http.verify();
  });
  it('sends an explicitly reselected effort even when both backends use the same ID', async () => {
    const { fixture, http, choose, button } = await render([
      { target: 'codex', models: [], efforts: ['low'] },
    ]);
    choose(0, 'codex');
    choose(2, 'low');
    button('save').click();
    fixture.detectChanges();
    button('confirm').click();
    const patch = http.expectOne({ method: 'PATCH', url });
    expect(patch.request.body).toEqual({ backend: 'codex', model: null, effort: 'low' });
    patch.flush({ ...writer, backend: 'codex', model: null });
    await fixture.whenStable();
    http.verify();
  });
  it('resets dependent choices, confirms before switching and keeps edits on a running turn', async () => {
    const { fixture, http, rows, choose, button, root } = await render();
    choose(0, 'codex');
    expect(rows[1]?.options().map((o) => o.value)).toEqual(['', 'new']);
    expect(rows[2]?.options().map((o) => o.value)).toEqual(['', 'high']);
    expect(rows[1]?.value()).toBe('');
    expect(rows[2]?.value()).toBe('');
    choose(1, 'new');
    button('save').click();
    fixture.detectChanges();
    http.expectNone(url);
    button('cancel').click();
    fixture.detectChanges();
    http.expectNone(url);
    button('save').click();
    fixture.detectChanges();
    button('confirm').click();
    const patch = http.expectOne({ method: 'PATCH', url });
    expect(patch.request.body).toEqual({ backend: 'codex', model: 'new', effort: null });
    patch.flush({ code: 'agents.turn-running' }, { status: 409, statusText: 'Conflict' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[role=alert]')).toBeTruthy();
    });
    expect(rows[1]?.value()).toBe('new');
    http.verify();
  });
  it('keeps unavailable selections and saves only the working mode without a confirmation', async () => {
    const { fixture, http, choose, button, root } = await render([]);
    expect(root.textContent).toContain('old');
    choose(3, 'self');
    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();
    expect(button('save').disabled).toBe(true);
    window.dispatchEvent(new Event('online'));
    fixture.detectChanges();
    button('save').click();
    const patch = http.expectOne({ method: 'PATCH', url });
    expect(patch.request.body).toEqual({ workingMode: 'self' });
    patch.flush({ ...writer, workingMode: 'self' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(button('save').disabled).toBe(true);
    });
    http.verify();
  });
});

describe('agent files', () => {
  it('links to both editors and limits source before highlighting', async () => {
    const { root } = await render([], {
      ...writer,
      instruction: '# Rules\nWrite clearly.\nHidden',
      setupScript: 'echo hello ' + 'x'.repeat(1000) + 'Hidden',
    });
    const rules = root.querySelector('a[aria-label="Anweisungen"]');
    const setupLink = root.querySelector('a[aria-label="Setup"]');
    expect(rules?.getAttribute('href')).toBe('/agents/writer/settings/instructions');
    expect(setupLink?.getAttribute('href')).toBe('/agents/writer/settings/setup');
    expect(rules?.querySelector('ta-source-view')?.textContent).toContain('Write clearly.');
    expect(setupLink?.querySelector('ta-source-view')?.textContent).toContain('echo hello');
    expect(root.textContent).not.toContain('Hidden');
    expect(root.querySelector('textarea')).toBeNull();
  });

  it.each([
    ['ok', 'Kein Setup-Skript'],
    ['not-a-file', 'keine reguläre Datei'],
    ['too-large', 'größer als 16 KiB'],
  ] as const)(
    'explains empty instructions and setup state %s',
    async (setupScriptState, message) => {
      const { root } = await render([], { ...writer, instruction: '', setupScriptState });
      expect(root.textContent).toContain('Keine Anweisungen');
      expect(root.textContent).toContain(message);
      expect(root.querySelector('ta-source-view')).toBeNull();
    },
  );

  it('asks before discarding runtime changes and blocks navigation during a save', async () => {
    const { fixture, choose, button, http } = await render();
    const page = fixture.componentInstance;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(page.canDeactivate()).toBe(true);
    choose(3, 'self');
    expect(page.canDeactivate()).toBe(false);
    confirm.mockReturnValue(true);
    expect(page.canDeactivate()).toBe(true);
    button('save').click();
    expect(page.canDeactivate()).toBe(false);
    http.expectOne(url).flush({ ...writer, workingMode: 'self' });
    await fixture.whenStable();
    expect(page.canDeactivate()).toBe(true);
    expect(confirm).toHaveBeenCalledWith('Ungespeicherte Einstellungen verwerfen?');
    expect(confirm).toHaveBeenCalledTimes(2);
    confirm.mockRestore();
  });

  it.each(['agent', 'targets'])('offers a retry when loading %s fails', async (failure) => {
    const { fixture, http, root } = setup();
    const record = http.expectOne(url);
    const targets = http.expectOne('/api/logins/targets');
    expect(record.request.timeout).toBe(15_000);
    expect(targets.request.timeout).toBe(15_000);
    if (failure === 'agent') {
      record.error(new ProgressEvent('timeout'));
      targets.flush(ready);
    } else {
      record.flush(writer);
      targets.error(new ProgressEvent('timeout'));
    }
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[role=alert]')).toBeTruthy();
    });
    expect(root.querySelector('ta-agent-file-preview')).toBeNull();
    root.querySelector('button')?.click();
    http.expectOne(url).flush(writer);
    http.expectOne('/api/logins/targets').flush(ready);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('ta-source-view')?.textContent).toContain(writer.instruction);
    });
    http.verify();
  });
});
