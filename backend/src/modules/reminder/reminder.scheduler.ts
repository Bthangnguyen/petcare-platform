import { Clock, localDate, localTime } from '../../common/time';
import type { ReminderService } from './reminder.service';

/** Local time (UTC+7) from which the daily scan of the reminders runs (UC18, step 1). */
export const DAILY_SCAN_TIME = '08:00';

/**
 * Runs the daily scan once per day, at the first check at or after 08:00. If the server was off at 08:00, the scan runs after the next start.
 * Started by server.ts only (not by createApp), so that tests control the time themselves.
 */
export class ReminderScheduler {
  private lastRunDate: string | null = null;

  constructor(
    private readonly reminders: Pick<ReminderService, 'processDailyDueReminders'>,
    private readonly clock: Clock,
  ) {}

  /** @returns the number of notices that were sent, or null when no scan was due */
  tick(): number | null {
    const now = this.clock.now();
    const today = localDate(now);
    if (this.lastRunDate === today || localTime(now) < DAILY_SCAN_TIME) return null;
    const sent = this.reminders.processDailyDueReminders(now);
    this.lastRunDate = today; // set after the scan: a scan that failed is tried again at the next check
    return sent;
  }

  /** Checks now and then every interval. @returns a function that stops the checks */
  start(intervalMs = 60_000): () => void {
    const run = () => {
      try {
        const sent = this.tick();
        if (sent !== null) console.log(`Daily reminder scan: ${sent} notice(s) sent.`);
      } catch (e) {
        console.error('Daily reminder scan failed:', e);
      }
    };
    run();
    const timer = setInterval(run, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }
}
