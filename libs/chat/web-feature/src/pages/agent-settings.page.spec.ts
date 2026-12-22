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

async function render(targets = ready) {
  const { fixture, http, root } = setup();
  http.expectOne(url).flush(writer);
  http.expectOne('/api/logins/targets').flush(targets);

  await vi.waitFor(() => {
    fixture.detectChanges();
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
  const field = root.querySelector('textarea') as HTMLTextAreaElement;
  const enter = (value: string) => {
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  return { fixture, http, rows, choose, button, root, field, enter };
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

describe('agent instructions', () => {
  it('displays the current text and saves edits and deletion without starting a session', async () => {
    const { fixture, http, root, field, enter, button } = await render([]);
    expect(field.value).toBe(writer.instruction);
    expect(root.textContent).toContain('Anweisungen (optional)');
    expect(root.textContent).toContain('neue Sitzung');
    enter('Temporary');
    enter(writer.instruction);
    expect(button('save').disabled).toBe(true);
    for (const instruction of ['  Draft\ntext  ', '']) {
      enter(instruction);
      button('save').click();
      button('save').click();
      fixture.detectChanges();
      expect(field.disabled).toBe(true);
      const patch = http.expectOne({ method: 'PATCH', url });
      expect(patch.request.timeout).toBe(15_000);
      expect(patch.request.body).toEqual({ instruction });
      patch.flush({ ...writer, instruction });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(field.disabled).toBe(false);
        expect(button('save').disabled).toBe(true);
        expect(field.value).toBe(instruction);
      });
    }
    http.verify();
  });

  it('rejects oversized UTF-8 input without clipping and confirms combined edits', async () => {
    const { fixture, http, root, field, enter, choose, button } = await render();
    const instruction = 'ü'.repeat(8192);
    enter(instruction + 'x');
    expect(field.value).toBe(instruction + 'x');
    expect(button('save').disabled).toBe(true);
    expect(root.querySelector('[role=alert]')?.textContent).toContain('16 KiB');
    enter(instruction);
    choose(2, '');
    button('save').click();
    fixture.detectChanges();
    http.expectNone(url);
    expect(field.disabled).toBe(true);
    button('confirm').click();
    const patch = http.expectOne({ method: 'PATCH', url });
    expect(patch.request.body).toEqual({ instruction, effort: null });
    patch.flush({ ...writer, instruction, effort: null });
    await fixture.whenStable();
    http.verify();
  });

  it('preserves a draft on failure for retry', async () => {
    const { fixture, http, root, field, enter, button } = await render();
    enter('Keep this');
    button('save').click();
    http.expectOne(url).error(new ProgressEvent('timeout'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[role=alert]')?.textContent).toContain('antwortet nicht');
    });
    expect(field.value).toBe('Keep this');
    button('save').click();
    const patch = http.expectOne({ method: 'PATCH', url });
    expect(patch.request.body).toEqual({ instruction: 'Keep this' });
    patch.flush({ ...writer, instruction: 'Keep this' });
    await fixture.whenStable();
    http.verify();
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
    expect(root.querySelector('textarea')).toBeNull();
    root.querySelector('button')?.click();
    http.expectOne(url).flush(writer);
    http.expectOne('/api/logins/targets').flush(ready);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('textarea')?.value).toBe(writer.instruction);
    });
    http.verify();
  });
});
