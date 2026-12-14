import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const revision = 'cc0fe8e113c7b378de7a68998d1051558a621c22';
const checksum = '550e8219cfb1842a7ee1673978e11f5dcc0ea9b538a5bcea10f4dbb22e6463e6';
const modules = [
  'packages/backend/src/clock.ts',
  'packages/backend/src/db.ts',
  'packages/backend/src/profile.ts',
  'packages/backend/src/coach/fake.ts',
  'packages/backend/src/coach/prompts.ts',
  'packages/backend/src/coach/service.ts',
  'packages/backend/src/engine/node-engine.ts',
  'packages/backend/src/engine/service.ts',
  'packages/shared/src/chess.ts',
  'packages/shared/src/coach/brief.ts',
  'packages/shared/src/coach/engine-tool.ts',
];
const files = [
  'package-lock.json',
  ...modules,
  'packages/shared/src/coach/guard.ts',
  'packages/shared/src/coach/explain.ts',
];

export async function load() {
  assert.ok(process.env.OCC_PATH, 'Set OCC_PATH to the OpenChessCoach checkout');
  const root = resolve(process.env.OCC_PATH);
  const digest = createHash('sha256');
  for (const path of files) {
    digest.update(path).update('\0').update(readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n')).update('\0');
  }
  assert.equal(digest.digest('hex'), checksum, `Use OpenChessCoach ${revision} with its lockfile and installed dependencies`);
  const api = {};
  for (const path of modules) Object.assign(api, await import(pathToFileURL(join(root, path)).href));
  return api;
}
