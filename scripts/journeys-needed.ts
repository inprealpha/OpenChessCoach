// Whether a PR can change what the Player journeys test. CI skips them when every changed file is on
// the list below: documents, agent instructions and process scripts that neither the app nor a journey
// reads. Any other file runs them, so a new kind of file is tested until it is listed here. A push to
// the default branch always runs them all.
//   git diff --name-only --no-renames <base> <head> | node scripts/journeys-needed.ts    prints yes or no
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const NOT_READ = [/^docs\//, /^[^/]+\.md$/, /^\.claude\//, /^\.github\//, /^scripts\//];
/** Files under those folders that the journeys do depend on. */
const READ = [
  // This workflow and this script decide how the journeys run: a change to them is proven by a full run.
  '.github/workflows/ci.yml',
  'scripts/journeys-needed.ts',
  // The journeys' global setup.
  'scripts/test/build-web.ts',
  // The service the sharing journeys send to.
  'scripts/usage-service/local.ts',
  'scripts/usage-service/page.ts',
  'scripts/usage-service/schema.sql',
  'scripts/usage-service/worker.ts',
];

/** No files at all means the list couldn't be read, so the journeys run. */
export function journeysNeeded(files: readonly string[]): boolean {
  return files.length === 0 || files.some((f) => READ.includes(f) || !NOT_READ.some((p) => p.test(f)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = readFileSync(0, 'utf8').split('\n').filter(Boolean);
  process.stdout.write(journeysNeeded(files) ? 'yes\n' : 'no\n');
}
