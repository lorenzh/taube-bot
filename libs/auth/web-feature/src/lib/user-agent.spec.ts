import { describeUserAgent } from './user-agent';

// Synthetic user agents in the shape the browsers send them.
const PIXEL_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const LINUX_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const MAC_FIREFOX =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0';

describe('describeUserAgent', () => {
  it('§11.4: names the browser and the system of a device in the list', () => {
    expect(
      [PIXEL_CHROME, LINUX_CHROME, WINDOWS_EDGE, IPHONE_SAFARI, MAC_FIREFOX].map(describeUserAgent),
    ).toEqual([
      { browser: 'Chrome', system: 'Android' },
      { browser: 'Chrome', system: 'Linux' },
      { browser: 'Edge', system: 'Windows' },
      { browser: 'Safari', system: 'iOS' },
      { browser: 'Firefox', system: 'macOS' },
    ]);
  });

  it('§11.4: a session without a user agent has no description', () => {
    expect(describeUserAgent(null)).toEqual({ browser: null, system: null });
  });
});
