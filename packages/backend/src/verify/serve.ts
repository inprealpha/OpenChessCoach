// The verify-mode process that `npm run verify` starts in the background. It runs one instance
// and records itself in its run file; SIGTERM stops it and removes its data folder.
import { parseArgs, quietSqliteWarning } from '../runtime.ts';

quietSqliteWarning();
const { pairUrl } = await import('../network.ts');
const { startVerifyInstance } = await import('./instance.ts');
const { readRun, writeRun } = await import('./runs.ts');
type Seed = import('./runs.ts').Seed;
type NewPosition = import('../new-positions.ts').NewPosition;

const { flags } = parseArgs(process.argv.slice(2));
const runFile = String(flags['run-file']);
const run = readRun(runFile);
if (!run) {
  process.stderr.write(`No run file at ${runFile}.\n`);
  process.exit(2);
}

try {
  // The real Coach only when the run asked for it (npm run verify -- --real-coach).
  const coachPort = run.coach === 'real' ? new (await import('../coach/real.ts')).RealCoach() : undefined;
  // Several Engines and what earlier runs found: the same answers as one Engine, sooner.
  const memory = flags['engine-memory'];
  const engineStarter = async () => {
    const [{ remembering, memoryOnDisk }, { EnginePool }] = await Promise.all([import('./remembered-engine.ts'), import('../engine/pool.ts')]);
    return remembering(await EnginePool.forDesktop(), memoryOnDisk(String(memory)));
  };
  const { default: pupil } = await import('../../../../data/pupil.json', { with: { type: 'json' } });
  const { default: newPositions } = await import('../../../../data/new-positions.json', { with: { type: 'json' } });
  const instance = await startVerifyInstance({
    pupilPositions: pupil.positions,
    newPositions: newPositions.positions as unknown as NewPosition[],
    ...(coachPort ? { coachPort } : {}),
    ...(memory ? { engineStarter } : {}),
    seed: run.seed as Seed,
    dataDir: run.dataDir,
    ...(flags.port ? { port: Number(flags.port) } : {}),
    log: (line) => process.stdout.write(`${line}\n`),
  });
  writeRun(runFile, {
    ...run,
    status: 'ready',
    pid: process.pid,
    url: instance.url,
    pairUrl: pairUrl(instance.url, instance.code),
    code: instance.code,
    token: instance.token,
  });
  let stopping = false;
  const stop = async (): Promise<void> => {
    if (stopping) return;
    stopping = true;
    await instance.stop({ keepData: true });
    writeRun(runFile, { ...(readRun(runFile) ?? run), status: 'stopped' });
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
} catch (err) {
  writeRun(runFile, { ...run, status: 'failed', error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
}
