import type { Db } from '../../db/database';
import type { CareType, ReminderSource } from './reminder.port';

export type ReminderStatus = 'PENDING' | 'NOTIFIED' | 'OVERDUE' | 'COMPLETED' | 'DISMISSED';

/** Statuses of a reminder that still waits for the care to be done. */
export const OPEN_STATUSES: ReminderStatus[] = ['PENDING', 'NOTIFIED', 'OVERDUE'];

export interface Reminder {
  id: string;
  petId: string;
  ownerId: string;
  careType: CareType;
  title: string;
  /** local date, YYYY-MM-DD */
  dueDate: string;
  status: ReminderStatus;
  source: ReminderSource;
  createdAt: string;
  /** time of the last notice of this reminder (ISO); null when no notice was sent for the current due date */
  notifiedAt: string | null;
}

const map = (r: any): Reminder => ({
  id: r.id,
  petId: r.pet_id,
  ownerId: r.owner_id,
  careType: r.care_type,
  title: r.title,
  dueDate: r.due_date,
  status: r.status,
  source: r.source,
  createdAt: r.created_at,
  notifiedAt: r.notified_at,
});

/** Persists Reminder (table reminders). */
export class ReminderRepository {
  constructor(private readonly db: Db) {}

  insert(r: Reminder): void {
    this.db
      .prepare(
        `INSERT INTO reminders (id, pet_id, owner_id, care_type, title, due_date, status, source, created_at, notified_at)
         VALUES (@id, @petId, @ownerId, @careType, @title, @dueDate, @status, @source, @createdAt, @notifiedAt)`,
      )
      .run(r);
  }

  update(r: Reminder): void {
    this.db
      .prepare('UPDATE reminders SET title = @title, source = @source, due_date = @dueDate, status = @status, notified_at = @notifiedAt WHERE id = @id')
      .run({ id: r.id, title: r.title, source: r.source, dueDate: r.dueDate, status: r.status, notifiedAt: r.notifiedAt });
  }

  findById(id: string): Reminder | undefined {
    const r = this.db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
    return r ? map(r) : undefined;
  }

  /** The reminder of the same pet, type of care and due date (UC17, A1), whatever its status. */
  findSame(petId: string, careType: CareType, dueDate: string): Reminder | undefined {
    const r = this.db.prepare('SELECT * FROM reminders WHERE pet_id = ? AND care_type = ? AND due_date = ? ORDER BY created_at LIMIT 1').get(petId, careType, dueDate);
    return r ? map(r) : undefined;
  }

  findByOwner(ownerId: string, petId?: string): Reminder[] {
    const rows = petId
      ? this.db.prepare('SELECT * FROM reminders WHERE owner_id = ? AND pet_id = ? ORDER BY due_date, created_at, rowid').all(ownerId, petId)
      : this.db.prepare('SELECT * FROM reminders WHERE owner_id = ? ORDER BY due_date, created_at, rowid').all(ownerId);
    return rows.map(map);
  }

  /** Open reminders whose due date is on or before the given date (the overdue ones included). */
  findOpenDueUntil(date: string): Reminder[] {
    return this.db
      .prepare(`SELECT * FROM reminders WHERE status IN ('PENDING', 'NOTIFIED', 'OVERDUE') AND due_date <= ? ORDER BY due_date, created_at, rowid`)
      .all(date)
      .map(map);
  }
}
