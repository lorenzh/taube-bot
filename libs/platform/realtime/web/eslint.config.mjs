import nx from '@nx/eslint-plugin';
import baseConfig from '../../../../eslint.config.mjs';
import { noFixedTextConfigs } from '../../../../tools/workspace-rules/src/template-text.mjs';

// No templates yet; every web project checks templates for fixed text all the same (spec §10.4).
export default [...nx.configs['flat/angular-template'], ...baseConfig, ...noFixedTextConfigs];
