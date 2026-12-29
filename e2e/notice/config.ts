import base from '../../playwright.config.ts';
export default { ...base, testDir: '.', globalSetup: undefined, workers: 1, timeout: 240_000, outputDir: '../../test-results', use: {} };

