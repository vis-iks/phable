import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'public/vendor/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
    },
  },
  { files: ['server.js', 'src/**', 'test/**', 'tools/**', 'scripts/**', 'eslint.config.js'], languageOptions: { globals: globals.node } },
  // src/room.js and friends also run inside the browser when a tab hosts a LAN room
  { files: ['src/room.js', 'src/layout.js', 'src/physics.js', 'src/games/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['public/**'], languageOptions: { globals: { ...globals.browser, qrcode: 'readonly' } } },
];
