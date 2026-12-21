import { DockerEvent } from '../docker-types';
import type { DockerHttp } from '../http/docker-http';
import { readLines } from '../stream/lines';

/** Query of `GET /events`: Docker's filters as a JSON map of lists. */
export function eventsPath(filters: Readonly<Record<string, readonly string[]>>): string {
  return `/events?filters=${encodeURIComponent(JSON.stringify(filters))}`;
}

/**
 * Docker's event stream as parsed events, one JSON object per line. Lines that
 * do not parse are skipped. Ends when Docker closes the stream or `signal` aborts.
 */
export async function* dockerEvents(
  http: DockerHttp,
  filters: Readonly<Record<string, readonly string[]>>,
  signal: AbortSignal,
): AsyncGenerator<DockerEvent> {
  const body = await http.stream(eventsPath(filters), signal);
  if (!body.ok) {
    return;
  }
  try {
    for await (const line of readLines(body.value)) {
      const parsed = DockerEvent.safeParse(JSON.parse(line));
      if (parsed.success) yield parsed.data;
    }
  } catch {
    // An aborted or broken stream ends the iteration; the caller reconnects.
  }
}
