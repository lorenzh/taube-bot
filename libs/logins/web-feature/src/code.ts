import { LoginCommand } from '@taube-bot/logins/contracts';

export function takeCode(input: HTMLInputElement, id: string) {
  const code = input.value.trim();
  input.value = '';
  const parsed = LoginCommand.safeParse({ action: 'code', backend: 'claude', code, id });
  return parsed.success ? parsed.data : undefined;
}
