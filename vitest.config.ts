import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

// node:sqlite prints an ExperimentalWarning in every test process on Node 22; keep the output to the
// results (the test workers inherit this).
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --disable-warning=ExperimentalWarning`.trim();

// Cold CI runs sort by file size. These two small files walk *every* Lesson with
// Stockfish; starting them last leaves the other workers idle for nearly a minute.
class CiSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const slow = (file: TestSpecification) => Number(/\/lesson-(engine|kept-back)\.test\.ts$/.test(file.moduleId));
    return (await super.sort(files)).sort((a, b) => slow(b) - slow(a));
  }
}

// Golden tests of the pure chess logic and protocol tests against verify-mode instances (ADR 0006).
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'],
    globalSetup: ['scripts/test/build-web.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: 'forks',
    sequence: process.env.CI ? { sequencer: CiSequencer } : {},
  },
});
