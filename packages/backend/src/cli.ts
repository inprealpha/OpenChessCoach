// Entry point of `npx openchesscoach`. The real work is in start.ts, loaded after the SQLite
// warning is silenced (static imports would load node:sqlite first).
import { supportOnError, supportSummary } from './support.ts';
import { nodeTooOld, quietSqliteWarning } from './runtime.ts';

// Support needs no provider, port, pairing code or access to the Player's data.
const args = process.argv.slice(2);
if (args.includes('--support')) {
  process.stdout.write(supportSummary(args));
  process.exit(0);
}

// Before loading the desktop: an older Node.js would fail on node:sqlite with an error nobody can act on.
const tooOld = nodeTooOld();
if (tooOld) {
  process.stderr.write(`\n✗ ${tooOld}\n\n${supportOnError('unsupported-node')}`);
  process.exit(1);
}
quietSqliteWarning();
await import('./start.ts');
