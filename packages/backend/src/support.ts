import { COACH_PROVIDERS } from '@chess-coach/shared/protocol';
import { appVersion } from './runtime.ts';

export type SupportIssue = 'unsupported-node' | 'invalid-options' | 'coach-unavailable' | 'port-in-use' | 'startup-failed';

/** Build from known fields only. Never include a raw exception, any other option or login state. */
export function supportSummary(args: readonly string[], issue?: SupportIssue): string {
  const index = args.findIndex((a) => a === '--coach' || a.startsWith('--coach='));
  const requested = index < 0 ? undefined : args[index] === '--coach' ? args[index + 1] : args[index]?.slice('--coach='.length);
  const coach = [...COACH_PROVIDERS, 'off'].find((p) => p === requested?.trim().toLowerCase()) ?? 'unspecified';
  const fields = [`OpenChessCoach ${appVersion()}`, `${process.platform} ${process.arch}`, `Node ${process.versions.node}`, `Coach requested: ${coach}`];
  if (issue) fields.push(`Issue: ${issue}`);
  return fields.join(' | ') + '\n';
}

export function supportOnError(issue: SupportIssue): string {
  return `For support, copy only the following line. Keep the startup screen private.\n${supportSummary(process.argv.slice(2), issue)}`;
}
