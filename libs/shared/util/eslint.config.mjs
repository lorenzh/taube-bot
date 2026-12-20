import baseConfig from '../../../eslint.config.mjs';
import { formatFunctionsHomeConfig } from '../../../tools/workspace-rules/src/format-restrictions.mjs';

// The format functions live here, so only this library may use date-fns and Intl formatters.
export default [...baseConfig, formatFunctionsHomeConfig];
