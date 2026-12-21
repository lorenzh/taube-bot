const SHAPES = 'path|circle|rect|line|polyline|polygon|ellipse';
/** `name="value"` without `on…` handlers, namespaces (`xlink:href`), `href`, and values that could open a tag or an entity. */
const ATTRIBUTE = String.raw`(?: (?!on|href)[a-zA-Z][a-zA-Z-]*="[^"<>&]*")`;
const SHAPE = String.raw`<(?:${SHAPES})${ATTRIBUTE}*></(?:${SHAPES})>`;
// Case-insensitive on purpose: HTML reads `ONLOAD` as `onload`.
const ICON = new RegExp(String.raw`^<svg${ATTRIBUTE}*>(?:${SHAPE})*</svg>$`, 'i');

/**
 * Whether `markup` is a plain icon: one `<svg>` of drawing shapes, with attributes of the usual
 * kind and nothing that runs, loads or nests. The icon libraries (Lucide through `ng-icon`) put
 * their images into the page as HTML strings; this decides which strings the browser accepts.
 */
export function isIconSvg(markup: string): boolean {
  return ICON.test(markup);
}
