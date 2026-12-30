import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

const ONE_WAY_TO_THE_COACH = {
  group: ['@anthropic-ai/*', '@openai/*', '@opencode-ai/*', '@earendil-works/*', '**/coach/{real,codex,opencode,pi,fake,router}.ts'],
  message: 'Ask through CoachService (coach/service.ts). It counts the calls, keeps to the limits and checks every word and move.',
};

// What public/fonts/inter-latin.woff2 can draw, as in Fontsource's unicode-range for it.
const NOT_IN_OUR_FONTS = '/[^\\u0000-\\u00ff\\u2000-\\u206f\\u20ac\\u2122\\u2191\\u2193\\u2212]/';
const DRAW_IT = 'Our fonts lack this character. Draw it with score/Icon.svelte: for a font of the system, Chrome on Linux can lock up for good while it opens the screen, and each device shows another one.';

export default ts.config(
  {
    ignores: ['**/node_modules/', '**/dist/', 'packages/web/public/engine/', 'test-results/', 'playwright-report/', 'evidence/', '.verify/', 'data-prep/'],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports', disallowTypeAnnotations: false }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'svelte/no-useless-mustaches': ['error', { ignoreStringEscape: true }],
    },
  },
  {
    files: ['packages/web/**', 'e2e/**', 'site/**'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['packages/web/src/**'],
    rules: {
      'no-restricted-properties': ['error', { property: 'pushState', message: 'Set location.hash instead (router.push): after two pushState steps and one step Back, WebKit 26.0 crashes the page when it reloads.' },
        { property: 'showModal', message: 'Nothing opens over what the Player is doing to ask for something else. Put it on the page.' }],
    },
  },
  {
    files: ['packages/web/src/**'],
    ignores: ['packages/web/src/sw-template.js'],
    rules: {
      'no-restricted-syntax': ['error', ...['SvelteText[value=', 'Literal[value=', 'TemplateElement[value.cooked='].map((text) => ({ selector: `${text}${NOT_IN_OUR_FONTS}]`, message: DRAW_IT }))],
    },
  },
  {
    files: ['packages/web/src/**', 'packages/shared/src/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['**/backend/**', 'openchesscoach', 'openchesscoach/*'], message: 'The browser runs this. Ask the desktop through the protocol (packages/shared/src/protocol.ts).' },
        { group: ['node:*'], message: 'The browser runs this too, so it has no Node.' },
      ] }],
    },
  },
  {
    files: ['packages/backend/src/**'],
    ignores: ['packages/backend/src/coach/**', 'packages/backend/src/start.ts', 'packages/backend/src/verify/**', 'packages/backend/src/pi-check.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [ONE_WAY_TO_THE_COACH] }] },
  },
  {
    // The opponent, the Engine, Second chances and what is counted about the Player.
    files: ['engine/**', 'tempting-moves/**', 'imports/**', 'opponent.ts', 'player-level.ts', 'second-chances.ts', 'new-positions.ts', 'looks.ts', 'opening-moment.ts', 'how-common.ts', 'play-questions.ts', 'rating.ts', 'handlers/{chances,engine,games,play,profile}.ts']
      .map((path) => `packages/backend/src/${path}`),
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        ONE_WAY_TO_THE_COACH,
        { group: ['**/coach/service.ts', '**/coach/port.ts'], message: 'This works without a Coach and costs no Coach call: the Engine, Maia-3 or a count answers here.' },
      ] }],
    },
  },
  {
    files: ['packages/backend/src/**'],
    // The first line's files ask only this desktop, and server.ts hands `fetch` to those in the second.
    ignores: [
      'client.ts', 'running.ts', 'coachctl/**', 'verify/**', 'coach/opencode.ts', 'server.ts',
      'imports/sites.ts', 'newest.ts', 'tempting-moves/download.ts', 'tunnel.ts', 'usage.ts',
    ].map((path) => `packages/backend/src/${path}`),
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: 'Games and play stay on the desktop. A new place the app talks to needs the owner’s yes, and then a line in eslint.config.' }],
    },
  },
  {
    files: ['packages/backend/src/**'],
    ignores: ['packages/backend/src/{verify,coachctl}/**'],
    rules: {
      'no-restricted-syntax': ['error', { selector: 'ImportSpecifier[imported.name="tmpdir"]', message: 'On Linux every account of the computer can write there, and a Coach’s program runs the settings it finds. Use coachFolder() (paths.ts).' }],
    },
  },
  {
    files: ['packages/web/src/sw-template.js'],
    // The build replaces __FILES__ with the precache list.
    languageOptions: { globals: { ...globals.serviceworker, __FILES__: 'readonly' } },
  },
  {
    files: ['packages/web/public/engine-worker.js'],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] } },
  },
);
