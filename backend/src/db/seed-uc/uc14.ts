import crypto from 'node:crypto';
import type { SeedHook } from './context';

/** UC14 Manage staff and shifts: sample staff member on the pending facility for demo. Owner: Trường. */
export const seedUc14: SeedHook = (db, ctx) => {
  if (!ctx.ids.pending) return;
  const staffId = crypto.randomUUID();
  db.prepare('INSERT INTO staff_members (id, facility_id, user_id, name, position) VALUES (?, ?, NULL, ?, ?)').run(
    staffId,
    ctx.ids.pending,
    'Nguyễn Hoàng Nam',
    'GROOMER',
  );
  db.prepare('INSERT INTO shifts (id, staff_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?, ?)').run(
    crypto.randomUUID(),
    staffId,
    1,
    '08:00',
    '12:00',
  );
};
