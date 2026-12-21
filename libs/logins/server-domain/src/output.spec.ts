import { describe, it, expect } from 'bun:test';
import { loginPrompt, tokenFrom } from './output';

describe('§11.7: pinned CLI transcripts, synthetic values', () => {
  it('codex 0.177.4 strips terminal colors and accepts a device code', () => {
    const text =
      'Open https://auth.openai.com/codex/device\r\nEnter code:\n\x1b[34mABCD-12345\x1b[0m\r\n';
    expect(loginPrompt('codex', text)).toMatchObject({
      url: 'https://auth.openai.com/codex/device',
      code: 'ABCD-12345',
    });
  });
  it('grok 1.0.116 recognizes a device link and code', () => {
    expect(
      loginPrompt('grok', 'Visit https://accounts.x.ai/device\nCode: ABCD-EFGH\n'),
    ).toMatchObject({ url: 'https://accounts.x.ai/device', code: 'ABCD-EFGH' });
  });
  it('claude 2.1.353 separates an authorization link from token output', () => {
    const token = 'sk-ant-oat01-' + 'synthetic'.repeat(7);
    const text = 'Open https://claude.ai/oauth/authorize?state=xyz\r\n' + token + '\r\n';
    expect(loginPrompt('claude', text).url).toBe('https://claude.ai/oauth/authorize?state=xyz');
    expect(tokenFrom(text)).toBe(token);
    expect(JSON.stringify(loginPrompt('claude', text))).not.toContain('synthetic');
  });
  it('masks fallback lines, including partial secrets, control strings and deceptive links', () => {
    const text =
      'Waiting for login\nhttps://claude.ai.example.test/oauth/authorize\naccess_token=synthetic\n\x1b]8;;https://example.test\x07\nsecret-tail';
    const display = loginPrompt('claude', text);
    expect(display.url).toBeNull();
    expect(display.output).toContain('Waiting for login');
    expect(JSON.stringify(display)).not.toMatch(/synthetic|example.test|secret-tail/);
  });
});

it('§11.7: filters unrecognized bearer data, token query strings and complete echoes', () => {
  const display = loginPrompt(
    'claude',
    'Waiting for login\nToken: synthetic\nhttps://claude.ai/oauth/authorize?token=synthetic\n',
  );
  expect(JSON.stringify(display)).not.toContain('synthetic');
  expect(display.url).toBeNull();
});
