import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import { provideI18n } from '@taube-bot/shared/i18n';
import { agent } from '../testing';
import AgentCreatePage from './agent-create.page';

const targets = [{ target: 'claude', models: [], efforts: [] }];
const url = '/api/logins/targets';
const post = { method: 'POST', url: '/api/agents' };

async function render(available: typeof targets | null = targets) {
  TestBed.configureTestingModule({
    providers: [
      provideI18n(),
      provideRouter([]),
      provideSpartanHlm(),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(AgentCreatePage);
  fixture.detectChanges();
  const request = http.expectOne(url);
  if (available) request.flush(available);
  else request.error(new ProgressEvent('error'));
  const root = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(root.querySelector('h2')?.textContent).toContain('Bot erstellen');
    expect(root.querySelector('input')).toBeTruthy();
  });
  const enter = (selector: string, value: string) => {
    const field = root.querySelector(selector) as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submit = root.querySelector('button[type=submit]') as HTMLButtonElement;
  return { fixture, http, root, navigate, enter, submit };
}

describe('agent creation', () => {
  it('does not redirect after leaving the form during creation', async () => {
    const { fixture, http, navigate, enter, submit } = await render();
    enter('input', 'Writer');
    submit.click();
    const pending = http.expectOne(post);
    fixture.destroy();
    pending.flush(agent());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(navigate).not.toHaveBeenCalled();
    http.verify();
  });
  it('explains the instruction byte limit', async () => {
    const { root, enter, submit } = await render();
    enter('input', 'Writer');
    enter('textarea', 'ü'.repeat(9000));
    expect(submit.disabled).toBe(true);
    expect(root.querySelector('[role=alert]')?.textContent).toContain('16 KiB');
  });
  it('creates once, then opens the chat with the server-assigned ID', async () => {
    const { fixture, http, navigate, enter, submit, root } = await render();
    expect(root.querySelectorAll('ta-select-row')).toHaveLength(4);
    expect(submit.disabled).toBe(true);
    enter('input', 'Writer');
    enter('textarea', '**Write clearly.**');
    expect(root.querySelector<HTMLLabelElement>('ta-agent-instruction label')?.control).toBe(
      root.querySelector('textarea'),
    );
    expect(root.querySelector('textarea')?.getAttribute('aria-label')).toBe(
      'Anweisungen (optional)',
    );
    expect(root.querySelector('ta-source-view')?.textContent).toBe('**Write clearly.**');
    submit.click();
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    const request = http.expectOne(post);
    expect(request.request.body).toMatchObject({
      name: 'Writer',
      instruction: '**Write clearly.**',
      backend: 'claude',
    });
    request.flush(agent('writer-2'));
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(['/agents', 'writer-2'], { replaceUrl: true }),
    );
    http.verify();
  });

  it('keeps edits on rejection and prevents offline submission', async () => {
    const { fixture, http, root, enter, submit, navigate } = await render();
    enter('input', 'Taube');
    submit.click();
    http
      .expectOne(post)
      .flush({ code: 'agents.reserved-id' }, { status: 409, statusText: 'Conflict' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('[role=alert]')?.textContent).toContain('Taube');
    });
    expect(root.querySelector('input')?.value).toBe('Taube');
    expect(navigate).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('offline'));
    fixture.detectChanges();
    expect(submit.disabled).toBe(true);
    http.verify();
  });

  it('rejects an oversized name without silently shortening the pasted value', async () => {
    const { root, enter, submit } = await render();
    const name = 'x'.repeat(65);
    enter('input', name);
    expect(root.querySelector('input')?.value).toBe(name);
    expect(root.querySelector('[role=alert]')?.textContent).toContain('64');
    expect(submit.disabled).toBe(true);
    enter('input', 'Writer');
    expect(root.querySelector('[role=alert]')).toBeNull();
    expect(submit.disabled).toBe(false);
  });

  it('distinguishes a failed lookup from a missing login', async () => {
    const { root, enter } = await render(null);
    enter('input', 'Writer');
    expect(root.querySelector('[role=alert]')?.textContent).toContain('antwortet nicht');
    expect(root.querySelector('a[href="/logins"]')).toBeNull();
    expect(root.querySelector('[data-testid=reload]')).toBeTruthy();
  });

  it('offers login settings and a retry when no backend is ready', async () => {
    const { fixture, http, root, enter, submit } = await render([]);
    enter('input', 'Writer');
    expect(submit.disabled).toBe(true);
    expect(root.querySelector('a[href="/logins"]')).toBeTruthy();
    root.querySelector<HTMLButtonElement>('[data-testid=reload]')?.click();
    http.expectOne(url).flush(targets);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(submit.disabled).toBe(false);
    });
    http.verify();
  });
});
