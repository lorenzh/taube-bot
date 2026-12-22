// Scripts `ta browser` runs in the page with Runtime.evaluate. Page content is untrusted:
// the snapshot reports text and labels, never password values.

export const SNAPSHOT_LIMITS = { elements: 200, text: 20_000, name: 120, value: 200 } as const;

const INTERACTIVE = [
  'a[href]',
  'button',
  'input:not([type=hidden])',
  'textarea',
  'select',
  'summary',
  '[role=button]',
  '[role=link]',
  '[role=checkbox]',
  '[role=tab]',
  '[role=menuitem]',
  '[contenteditable=""]',
  '[contenteditable=true]',
].join(',');

/** Numbers the visible interactive elements (`data-taube-ref`) and reads the page text. */
export const SNAPSHOT_SCRIPT = `(() => {
  const limits = ${JSON.stringify(SNAPSHOT_LIMITS)};
  const clean = (text) => String(text || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden';
  };
  const secret = (el) => el.type === 'password';
  const name = (el) => clean(el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText)
    || el.innerText || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt')).slice(0, limits.name);
  document.querySelectorAll('[data-taube-ref]').forEach((el) => el.removeAttribute('data-taube-ref'));
  const elements = [];
  for (const el of document.querySelectorAll(${JSON.stringify(INTERACTIVE)})) {
    if (elements.length >= limits.elements) break;
    if (el.disabled || !visible(el)) continue;
    const ref = elements.length + 1;
    el.setAttribute('data-taube-ref', String(ref));
    const item = { ref, tag: el.tagName.toLowerCase(), name: name(el) };
    if (el.getAttribute('role')) item.role = el.getAttribute('role');
    if (el.tagName === 'INPUT') item.type = el.type;
    if (el.href) item.href = String(el.href).slice(0, 300);
    if (el.type === 'checkbox' || el.type === 'radio') item.checked = el.checked;
    if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !secret(el) && el.type !== 'checkbox' && el.type !== 'radio') {
      item.value = String(el.value).slice(0, limits.value);
    }
    elements.push(item);
  }
  const text = document.body ? document.body.innerText : '';
  return { url: location.href, title: document.title, text: text.slice(0, limits.text),
    truncated: text.length > limits.text, elements };
})()`;

/** Scrolls the element into view and returns its centre in CSS pixels, or null. */
export const centreScript = (ref: number): string => `(() => {
  const el = document.querySelector('[data-taube-ref="${ref}"]');
  if (!el) return null;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
})()`;

/** Selects the current content of a text field, so typed text replaces it. */
export const selectScript = (ref: number): string => `(() => {
  const el = document.querySelector('[data-taube-ref="${ref}"]');
  if (el && typeof el.select === 'function') el.select();
  return true;
})()`;

export const PAGE_STATE_SCRIPT = `({ url: location.href, title: document.title, ready: document.readyState,
  visible: document.visibilityState === 'visible', width: innerWidth, height: innerHeight })`;
