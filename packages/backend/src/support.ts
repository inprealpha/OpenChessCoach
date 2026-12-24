import { release } from 'node:os';
import { SYSTEM_NAMES, systemOf } from '@chess-coach/shared/usage';
import { appVersion } from './runtime.ts';

export type SupportIssue = 'unsupported-node' | 'invalid-options' | 'coach-unavailable' | 'port-in-use' | 'startup-failed';

/** Made from known fields only. Never include a raw exception, an option, a path or login state. */
export function aboutDesktop(): string {
  // Only the numbers: somebody who builds their own Linux may have named it after themselves.
  const version = /^[\d.]*\d/.exec(release())?.[0] ?? '';
  return `OpenChessCoach ${appVersion()} | ${SYSTEM_NAMES[systemOf(process.platform)]} ${version} ${process.arch} | Node ${process.versions.node}`;
}

export function supportSummary(issue?: SupportIssue): string {
  return `${aboutDesktop()}${issue ? ` | Issue: ${issue}` : ''}\n`;
}

export function supportOnError(issue: SupportIssue): string {
  return `For support, copy only the following line. Keep the startup screen private.\n${supportSummary(issue)}`;
}
