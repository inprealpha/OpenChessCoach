import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

// node:sqlite prints an ExperimentalWarning in every test process on Node 22; keep the output to the
// results (the test workers inherit this).
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --disable-warning=ExperimentalWarning`.trim();

/** The files that walk every Lesson with the Engine: small files, and the longest to run. */
const LONGEST = /\/lesson-(engine-\d|kept-back)\.test\.ts$/;

/**
 * Starts the longest files first. With no earlier run to go by, as in CI, Vitest starts the largest
 * files first, which left these for last, each keeping one worker busy while the others had nothing
 * left to do.
 */
class LongestFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const sorted = await super.sort(files);
    return [...sorted.filter((f) => LONGEST.test(f.moduleId)), ...sorted.filter((f) => !LONGEST.test(f.moduleId))];
  }
}

// Golden tests of the pure chess logic and protocol tests against verify-mode instances.
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'],
    globalSetup: ['scripts/test/build-web.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: 'forks',
    // Its files import each other without an extension, which Node refuses and Vite reads.
    server: { deps: { inline: ['@scoriiu/fenshot'] } },
    sequence: { sequencer: LongestFirst },
    // Vitest leaves a core free, for the person at the machine. Nobody is at CI's.
    ...(process.env.CI ? { maxWorkers: '100%' } : {}),
  },
});
