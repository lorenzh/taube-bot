import type { RealtimeSocket } from '@taube-bot/platform/realtime/web';

const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';

/** A WebSocket the spec drives by hand: the server's messages go in through `receive`. */
export class FakeSocket implements RealtimeSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  closed = false;
  private seq = 0;

  constructor(readonly url: string) {}

  close(): void {
    this.closed = true;
    this.onclose?.(new CloseEvent('close', { code: 1000 }));
  }

  hello(): void {
    this.receive({ kind: 'hello', stream: STREAM, seq: 0 });
  }

  /** Pushes an event of the chat catalog with the next sequence number. */
  push(type: string, payload: unknown): void {
    this.seq += 1;
    this.receive({ kind: 'event', seq: this.seq, type, payload });
  }

  private receive(message: unknown): void {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
}
