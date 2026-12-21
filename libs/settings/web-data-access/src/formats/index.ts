// A second entry point: the format settings pull in the format functions (date-fns), which the
// initial bundle does not need. Features behind a lazy route import it from here.
export { FormatSettingsStore } from './format-settings.store';
