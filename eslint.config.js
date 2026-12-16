import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  { files: ['js/**'], languageOptions: { globals: globals.browser } },
  { files: ['server.mjs', 'test/**'], languageOptions: { globals: globals.node } },
];
