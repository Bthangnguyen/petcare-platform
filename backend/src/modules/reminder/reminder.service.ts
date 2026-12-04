import crypto from 'node:crypto';
import { z } from 'zod';
import { badRequest, conflict, notFound } from '../../common/errors';
import { addDays, Clock, isIsoDate, localDate } from '../../common/time';
import type { NotificationService } from '../notification/notification.service';
import type { CreateReminderInput, ReminderPort } from './reminder.port';
import { OPEN_STATUSES, Reminder, ReminderRepository } from './reminder.repository';

/** The owner is notified this many days before the due date (UC17, step 3). */
export const FIRST_NOTICE_DAYS = 7;
export const SECOND_NOTICE_DAYS = 1;

export const postponeSchema = z.object({
  dueDate: z.string({ required_error: 'Vui lòng chọn ngày mới.' }).min(1, 'Vui lòng chọn ngày mới.').refine(isIsoDate, 'Ngày không hợp lệ.'),
});

/** What the reminders need to know about the pets of an owner (given by Pet Profile & Health Record). */
export type PetsOfOwner = (ownerId: string) => PetSummary[];
type PetSummary = { id: string; name: string; status: string };

export interface ReminderView extends Reminder {
  petName: string;
  /** days from today to the due date; negative when the date has passed */
  daysLeft: number;
}

const showDate = (iso: string) => iso.split('-').reverse().join('/');
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Rules of the care reminders (UC17) and of their in-app notices (the in-app part of UC18).
 * Realizes ReminderPort, which UC03 and UC16 use to create reminders.
 */
export class ReminderService implements ReminderPort {
  constructor(
    private readonly reminders: ReminderRepository,
    private readonly notifications: Pick<NotificationService, 'notify'>,
    private readonly clock: Clock,
    private readonly petsOfOwner: PetsOfOwner,
  ) {}

  /** UC17, basic flow. A1: a reminder of the same pet, type and date is updated. A2: a past date gives an overdue reminder and a notice now. */
  createReminder(input: CreateReminderInput): Reminder {
    if (!isIsoDate(input.dueDate)) throw badRequest('Ngày đến hạn không hợp lệ.', { dueDate: 'Ngày đến hạn không hợp lệ.' });

    const existing = this.reminders.findSame(input.petId, input.careType, input.dueDate);
    if (existing) {
      // The status is kept: a reminder that the owner has completed or dismissed is not opened again.
      const updated: Reminder = { ...existing, title: input.title, source: input.source };
      this.reminders.update(updated);
      return updated;
    }

    const now = this.clock.now();
    const overdue = input.dueDate < localDate(now);
    const reminder: Reminder = {
      id: crypto.randomUUID(),
      petId: input.petId,
      ownerId: input.ownerId,
      careType: input.careType,
      title: input.title,
      dueDate: input.dueDate,
      status: overdue ? 'OVERDUE' : 'PENDING',
      source: input.source,
      createdAt: now.toISOString(),
      notifiedAt: null,
    };
    this.reminders.insert(reminder);
    const pet = this.activePetOf(reminder);
    return overdue && pet ? this.sendNotice(reminder, pet.name, now) : reminder;
  }

  /**
   * The daily job (UC18, step 1): sends the notices whose time has come and marks the overdue reminders.
   * A notice is sent once 7 days before and once 1 day before the due date; if the job did not run on that day, the next run
   * sends it. Completed or dismissed reminders and reminders of archived pets get no notice (UC18, A2).
   * Running the job again on the same day sends nothing new.
   * @returns the number of notices that were sent
   */
  processDailyDueReminders(now: Date = this.clock.now()): number {
    const today = localDate(now);
    let sent = 0;
    // The pets are read once per owner in a run, not once per reminder.
    const petsByOwner = new Map<string, PetSummary[]>();
    for (const reminder of this.reminders.findOpenDueUntil(addDays(today, FIRST_NOTICE_DAYS))) {
      const pet = this.activePetOf(reminder, petsByOwner);
      if (!pet) continue;

      if (reminder.dueDate < today) {
        if (reminder.status === 'OVERDUE') continue; // the overdue notice has been sent
        this.sendNotice({ ...reminder, status: 'OVERDUE' }, pet.name, now);
        sent += 1;
        continue;
      }

      const secondNoticeFrom = addDays(reminder.dueDate, -SECOND_NOTICE_DAYS);
      const stageStart = today >= secondNoticeFrom ? secondNoticeFrom : addDays(reminder.dueDate, -FIRST_NOTICE_DAYS);
      if (reminder.notifiedAt && localDate(new Date(reminder.notifiedAt)) >= stageStart) continue;
      this.sendNotice({ ...reminder, status: 'NOTIFIED' }, pet.name, now);
      sent += 1;
    }
    return sent;
  }

  /** The reminders of the owner, the earliest due date first. */
  list(ownerId: string, petId?: string): ReminderView[] {
    const today = localDate(this.clock.now());
    const names = new Map(this.petsOfOwner(ownerId).map((p) => [p.id, p.name]));
    return this.reminders.findByOwner(ownerId, petId).map((r) => ({ ...r, petName: names.get(r.petId) ?? '', daysLeft: daysBetween(today, r.dueDate) }));
  }

  complete(ownerId: string, reminderId: string): Reminder {
    const reminder: Reminder = { ...this.openReminderOf(ownerId, reminderId), status: 'COMPLETED' };
    this.reminders.update(reminder);
    return reminder;
  }

  dismiss(ownerId: string, reminderId: string): Reminder {
    const reminder: Reminder = { ...this.openReminderOf(ownerId, reminderId), status: 'DISMISSED' };
    this.reminders.update(reminder);
    return reminder;
  }

  /** Moves the due date to a later day; the notices are planned again for the new date. */
  postpone(ownerId: string, reminderId: string, newDueDate: string): Reminder {
    const current = this.openReminderOf(ownerId, reminderId);
    if (newDueDate <= localDate(this.clock.now()) || newDueDate <= current.dueDate) {
      throw badRequest('Dữ liệu chưa hợp lệ.', { dueDate: 'Ngày mới phải sau hôm nay và sau ngày đến hạn hiện tại.' });
    }
    if (this.reminders.findSame(current.petId, current.careType, newDueDate)) {
      throw conflict('REMINDER_EXISTS', 'Đã có một nhắc lịch cùng loại vào ngày này.');
    }
    const reminder: Reminder = { ...current, dueDate: newDueDate, status: 'PENDING', notifiedAt: null };
    this.reminders.update(reminder);
    return reminder;
  }

  /** The open reminder of the owner; a reminder of somebody else is reported as not found. */
  private openReminderOf(ownerId: string, reminderId: string): Reminder {
    const reminder = this.reminders.findById(reminderId);
    if (!reminder || reminder.ownerId !== ownerId) throw notFound('Không tìm thấy nhắc lịch.');
    if (!OPEN_STATUSES.includes(reminder.status)) throw conflict('REMINDER_CLOSED', 'Nhắc lịch này đã được hoàn thành hoặc đã bỏ qua.');
    return reminder;
  }

  /** The pet of the reminder when it is active (archived pets get no notice); `cache` keeps the pets of each owner during a run. */
  private activePetOf(reminder: Reminder, cache?: Map<string, PetSummary[]>): PetSummary | undefined {
    let pets = cache?.get(reminder.ownerId);
    if (!pets) {
      pets = this.petsOfOwner(reminder.ownerId);
      cache?.set(reminder.ownerId, pets);
    }
    const pet = pets.find((p) => p.id === reminder.petId);
    return pet?.status === 'ACTIVE' ? pet : undefined;
  }

  /** Writes the in-app notice and remembers when it was sent. */
  private sendNotice(reminder: Reminder, petName: string, now: Date): Reminder {
    const days = daysBetween(localDate(now), reminder.dueDate);
    const overdue = days < 0;
    const when = overdue
      ? `đã quá hạn từ ngày ${showDate(reminder.dueDate)}`
      : `đến hạn ngày ${showDate(reminder.dueDate)} (${days === 0 ? 'hôm nay' : `còn ${days} ngày`})`;
    this.notifications.notify(
      reminder.ownerId,
      'CARE_REMINDER',
      overdue ? 'Lịch chăm sóc đã quá hạn' : 'Nhắc lịch chăm sóc',
      `${petName}: ${reminder.title} – ${when}.`,
      { type: 'REMINDER', id: reminder.id },
    );
    const updated: Reminder = { ...reminder, notifiedAt: now.toISOString() };
    this.reminders.update(updated);
    return updated;
  }
}
