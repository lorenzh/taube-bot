// Applies the stored design and language before Angular starts, so nothing flickers (§11.3).
// A file of its own, not an inline script: the Content Security Policy allows no inline script.
// Key and shape: libs/settings/web-data-access/src/lib/device-settings.constants.ts;
// languages: LANGUAGES in libs/shared/contracts/src/format-settings.ts.
(() => {
  let device = {};
  try {
    device = JSON.parse(localStorage.getItem('taube-bot.device.v1')) || {};
  } catch {
    // Unreadable storage: the defaults apply.
  }
  const root = document.documentElement;
  const deviceIsDark = matchMedia('(prefers-color-scheme: dark)').matches;
  root.classList.toggle(
    'dark',
    device.theme === 'dark' || (device.theme !== 'light' && deviceIsDark),
  );
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', root.classList.contains('dark') ? '#0a0a0a' : '#ffffff');
  root.lang = ['de', 'en'].includes(device.language) ? device.language : 'de';
})();
