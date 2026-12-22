import { describe, expect, it } from 'bun:test';
import { createCdpRelay, type RelayClient } from './cdp-relay';

function client() {
  const frames: unknown[] = [];
  const self: RelayClient & { frames: unknown[]; closed: boolean } = {
    frames,
    closed: false,
    send: (frame) => void frames.push(JSON.parse(frame)),
    close: () => void (self.closed = true),
  };
  return self;
}

function setup() {
  const browser: unknown[] = [];
  const relay = createCdpRelay({
    toBrowser: (frame) => void browser.push(JSON.parse(frame)),
    viewers: () => 2,
  });
  const lastBrowserId = () => (browser.at(-1) as { id: number }).id;
  return { relay, browser, lastBrowserId };
}

const READY = { method: 'TaubeLive.ready', params: { control: false } };
const send = (value: unknown) => JSON.stringify(value);

describe('createCdpRelay', () => {
  it('greets the first client and queues the next until the first leaves', () => {
    const { relay } = setup();
    const [first, second] = [client(), client()];
    relay.connect(first);
    relay.connect(second);
    expect(first.frames).toEqual([READY]);
    expect(second.frames).toEqual([]);
    relay.disconnect(first);
    expect(second.frames).toEqual([READY]);
  });

  it('maps command IDs to the browser and back', () => {
    const { relay, browser, lastBrowserId } = setup();
    const active = client();
    relay.connect(active);
    relay.fromClient(
      active,
      send({
        id: 7,
        method: 'Page.navigate',
        params: { url: 'https://example.test/' },
        sessionId: 'S1',
      }),
    );
    expect(browser).toEqual([
      {
        id: lastBrowserId(),
        method: 'Page.navigate',
        params: { url: 'https://example.test/' },
        sessionId: 'S1',
      },
    ]);
    relay.fromBrowser(send({ id: lastBrowserId(), result: { frameId: 'F' }, sessionId: 'S1' }));
    expect(active.frames.at(-1)).toEqual({ id: 7, result: { frameId: 'F' }, sessionId: 'S1' });
  });

  it('answers commands with desktop.manual-control while the owner has control, and tells the client', () => {
    const { relay, browser } = setup();
    const active = client();
    relay.connect(active);
    relay.setControl(true);
    relay.fromClient(active, send({ id: 1, method: 'Input.dispatchMouseEvent', params: {} }));
    expect(browser).toEqual([]);
    expect(active.frames.slice(1)).toEqual([
      { method: 'TaubeLive.control', params: { held: true } },
      { id: 1, error: { code: -32001, message: 'desktop.manual-control' } },
    ]);
    relay.setControl(false);
    relay.fromClient(active, send({ id: 2, method: 'Input.dispatchMouseEvent', params: {} }));
    expect(browser).toHaveLength(1);
  });

  it('greets a client that connects during takeover with the control state', () => {
    const { relay } = setup();
    relay.setControl(true);
    const active = client();
    relay.connect(active);
    expect(active.frames).toEqual([{ method: 'TaubeLive.ready', params: { control: true } }]);
  });

  it('drops a late answer to a client that left instead of handing it to the next one', () => {
    const { relay, lastBrowserId } = setup();
    const [first, second] = [client(), client()];
    relay.connect(first);
    relay.connect(second);
    relay.fromClient(first, send({ id: 1, method: 'Runtime.evaluate' }));
    const late = lastBrowserId();
    relay.disconnect(first);
    relay.fromBrowser(send({ id: late, result: {} }));
    expect(second.frames).toEqual([READY]);
  });

  it('sends browser events only to the active client', () => {
    const { relay } = setup();
    const [first, second] = [client(), client()];
    relay.connect(first);
    relay.connect(second);
    relay.fromBrowser(send({ method: 'Page.loadEventFired', params: {} }));
    expect(first.frames.at(-1)).toEqual({ method: 'Page.loadEventFired', params: {} });
    expect(second.frames).toEqual([]);
  });

  it('detaches the sessions a client attached when it leaves', () => {
    const { relay, browser, lastBrowserId } = setup();
    const active = client();
    relay.connect(active);
    relay.fromClient(
      active,
      send({ id: 1, method: 'Target.attachToTarget', params: { targetId: 'T', flatten: true } }),
    );
    relay.fromBrowser(send({ id: lastBrowserId(), result: { sessionId: 'S9' } }));
    relay.disconnect(active);
    expect(browser.at(-1)).toMatchObject({
      method: 'Target.detachFromTarget',
      params: { sessionId: 'S9' },
    });
  });

  it('answers a queued client that sends early with desktop.busy', () => {
    const { relay, browser } = setup();
    const [first, second] = [client(), client()];
    relay.connect(first);
    relay.connect(second);
    relay.fromClient(second, send({ id: 3, method: 'Page.reload' }));
    expect(second.frames).toEqual([{ id: 3, error: { code: -32002, message: 'desktop.busy' } }]);
    expect(browser).toEqual([]);
  });

  it('reports the desktop state for TaubeLive.status without asking the browser', () => {
    const { relay, browser } = setup();
    const active = client();
    relay.connect(active);
    relay.fromClient(active, send({ id: 4, method: 'TaubeLive.status' }));
    expect(active.frames.at(-1)).toEqual({ id: 4, result: { control: false, viewers: 2 } });
    expect(browser).toEqual([]);
  });

  it.each([
    ['not JSON', '{'],
    ['no numeric id', send({ id: 'x', method: 'Page.reload' })],
    ['no method', send({ id: 1 })],
  ])('closes a client that sends %s', (_name, frame) => {
    const { relay } = setup();
    const active = client();
    relay.connect(active);
    relay.fromClient(active, frame);
    expect(active.closed).toBe(true);
  });

  it('counts connected clients for the idle timer', () => {
    const { relay } = setup();
    const active = client();
    relay.connect(active);
    expect(relay.clients()).toBe(1);
    relay.disconnect(active);
    expect(relay.clients()).toBe(0);
  });
});
