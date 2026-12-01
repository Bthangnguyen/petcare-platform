import { addDays, localDate } from '../../common/time';
import type { SeedHook } from './context';

/**
 * UC17 Reminders: sample reminders of Milo and Mướp (dates relative to the day of the seed). Owner: Thắng.
 * The one that is due in 7 days has no notice yet: the first daily scan of the running server sends it.
 */
export const seedUc17: SeedHook = (db, ctx) => {
  const today = localDate(ctx.now);
  const ownerId = ctx.users['an.owner@example.com']!;
  const insert = db.prepare(
    `INSERT INTO reminders (id, pet_id, owner_id, care_type, title, due_date, status, source, created_at, notified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const rows: [string, string, string, string, string, string, string | null][] = [
    // pet, type of care, title, due date, status, source, time of the last notice
    [ctx.ids.milo!, 'VACCINATION', 'Tiêm nhắc: Vắc-xin 5 bệnh', addDays(today, 7), 'PENDING', 'SERVICE_RESULT', null],
    [ctx.ids.muop!, 'DEWORMING', 'Tẩy giun định kỳ', addDays(today, -3), 'OVERDUE', 'MANUAL', ctx.createdAt],
    [ctx.ids.milo!, 'CHECKUP', 'Khám sức khỏe định kỳ', addDays(today, 30), 'PENDING', 'MANUAL', null],
    // follows the vaccination record of Milo in seed.ts (UC03)
    [ctx.ids.milo!, 'VACCINATION', 'Tiêm nhắc: Vắc-xin dại', '2027-03-10', 'PENDING', 'MANUAL', null],
  ];
  rows.forEach(([petId, careType, title, dueDate, status, source, notifiedAt], i) => {
    insert.run(`seed-reminder-${i + 1}`, petId, ownerId, careType, title, dueDate, status, source, ctx.createdAt, notifiedAt);
  });
};
