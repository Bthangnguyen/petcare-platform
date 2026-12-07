/**
 * ReminderPort (SAD, section 4.6): what the other use cases need from the reminders (UC17).
 * UC16 calls createReminder after a result with a next due date; UC03 calls it for a vaccination with a re-vaccination date.
 * app.ts gives the use cases ReminderService (reminder.service.ts); NoopReminders is for code that runs without reminders.
 * A reminder of the same pet, type of care and due date is updated, not created twice.
 */
export type CareType = 'VACCINATION' | 'DEWORMING' | 'CHECKUP' | 'GROOMING';
export type ReminderSource = 'MANUAL' | 'SERVICE_RESULT' | 'AI_EXTRACTION';

export interface CreateReminderInput {
  petId: string;
  ownerId: string;
  careType: CareType;
  /** local date, YYYY-MM-DD */
  dueDate: string;
  title: string;
  source: ReminderSource;
}

export interface ReminderPort {
  createReminder(input: CreateReminderInput): void;
}

/** A port that does nothing (the default of a service that is built without reminders). */
export class NoopReminders implements ReminderPort {
  createReminder(_input: CreateReminderInput): void {
    // intentionally empty
  }
}
