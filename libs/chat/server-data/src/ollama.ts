const SOCKET = '/run/taube-ollama/api.sock';
export async function callSummaryProvider(
  path: 'tags' | 'chat',
  body?: unknown,
  transport = { unix: SOCKET, timeout: body ? 60000 : 1500 },
): Promise<unknown> {
  const response = await fetch('http://localhost/api/' + path, {
    unix: transport.unix,
    redirect: 'error',
    signal: AbortSignal.timeout(transport.timeout),
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.ok || !response.body) throw Error('Provider unavailable');
  const reader = response.body.getReader();
  let result = '';
  let bytes = 0;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      result += decoder.decode(chunk.value, { stream: true });
      bytes += chunk.value.byteLength;
      if (bytes > 262144) throw Error('Response too large');
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(result + decoder.decode()) as unknown;
}
