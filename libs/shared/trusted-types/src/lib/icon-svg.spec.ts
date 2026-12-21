import { describe, expect, it } from 'bun:test';
import { lucideSettings, lucideX } from '@ng-icons/lucide';
import { isIconSvg } from './icon-svg';

const SVG_OPEN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor">';

describe('isIconSvg', () => {
  it.each([
    ['lucideSettings', lucideSettings],
    ['lucideX', lucideX],
  ])('§10.4: accepts the icon %s the app ships', (_name, svg) => {
    expect(isIconSvg(svg)).toBe(true);
  });

  it.each([
    ['CSS on the svg', '<svg style="background:url(/asset)"></svg>'],
    ['a paint URL', '<svg><path fill="url(/asset)"></path></svg>'],
    ['an element name', '<svg id="app"></svg>'],
    ['a script element', `${SVG_OPEN}<script>window.__xss = 1</script></svg>`],
    ['an event handler on the svg', '<svg onload="window.__xss = 1"></svg>'],
    [
      'an event handler on a shape',
      `${SVG_OPEN}<path onclick="window.__xss = 1" d="M0 0"></path></svg>`,
    ],
    ['an uppercase event handler', '<svg ONLOAD="window.__xss = 1"></svg>'],
    ['a mixed-case event handler', '<svg onLoad="window.__xss = 1"></svg>'],
    ['an uppercase href', `${SVG_OPEN}<path HREF="javascript:1" d="M0 0"></path></svg>`],
    ['a link', `${SVG_OPEN}<a href="javascript:window.__xss = 1"><path d="M0 0"></path></a></svg>`],
    ['an href on a shape', `${SVG_OPEN}<path href="javascript:1" d="M0 0"></path></svg>`],
    ['a foreignObject', `${SVG_OPEN}<foreignObject><img src="x"></foreignObject></svg>`],
    ['an image', `${SVG_OPEN}<image href="https://tracker.example/x.png"></image></svg>`],
    ['a nested svg', `${SVG_OPEN}<svg></svg></svg>`],
    ['a value that opens a tag', '<svg viewBox="0 0 24 24"><b>"></svg>'],
    ['a value with an entity', '<svg viewBox="&#x6a;avascript:1"></svg>'],
    ['markup before the svg', `<img src="x" onerror="window.__xss = 1">${SVG_OPEN}</svg>`],
    ['markup after the svg', `${SVG_OPEN}</svg><img src="x">`],
    ['a plain image', '<img src="x" onerror="window.__xss = 1">'],
    ['empty text', ''],
  ])('§10.4: refuses %s', (_name, markup) => {
    expect(isIconSvg(markup)).toBe(false);
  });
});
