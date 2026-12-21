const SHAPES = 'path|circle|rect|line|polyline|polygon|ellipse';
/** Lucide geometry, colors and its one static stroke-width declaration. */
const GEOMETRY = String.raw`(?:viewBox|d|points|cx|cy|r|rx|ry|x[12]?|y[12]?|width|height|stroke-width)="[a-zA-Z0-9., +%-]*"`;
const PAINT = String.raw`(?:stroke|fill|stroke-linecap|stroke-linejoin)="(?:none|currentColor|round)"`;
const STYLE = String.raw`style="stroke-width:var\(--ng-icon__stroke-width, 2\)"`;
const ATTRIBUTE = String.raw`(?: (?:${GEOMETRY}|${PAINT}|${STYLE}|xmlns="http://www.w3.org/2000/svg"))`;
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
