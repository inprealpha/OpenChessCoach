// Most Players play chess on their phone, so the main menu on a desktop browser offers to pair one,
// until one is paired. Settings pairs a phone at any time.
import { isPhoneOrTablet } from '@chess-coach/shared/devices';
import type { PhoneStatus } from '@chess-coach/shared/protocol';
import { all, type Db } from './db.ts';

export function phoneStatus(db: Db): PhoneStatus {
  const names = all<{ name: string }>(db, 'SELECT DISTINCT name FROM devices WHERE revoked_at IS NULL');
  return { paired: names.some((d) => isPhoneOrTablet(d.name)) };
}
