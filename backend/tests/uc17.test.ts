import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { createApp } from '../src/app';
import { AppError } from '../src/common/errors';
import { openDatabase, type Db } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';
import type { CreateReminderInput } from '../src/modules/reminder/reminder.port';
import { ReminderScheduler } from '../src/modules/reminder/reminder.scheduler';
import type { ReminderService } from '../src/modules/reminder/reminder.service';

/** UC17 Care reminders. "Today" is 2026-12-01; the daily job is called with its own date. */
const NOW = Date.parse('2026-12-01T09:00:00+07:00');

let db: Db;
let base = '';
let app: ReturnType<typeof createApp>;
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

class Client {
  cookie = '';
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const cookie = res.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
    return { status: res.status, body: (await res.json()) as any };
  }
  async login(email = 'an.owner@example.com') {
    assert.equal((await this.call('POST', '/api/auth/login', { email, password: DEMO_PASSWORD })).status, 200);
    return this;
  }
}

beforeEach(async () => {
  db = openDatabase(':memory:');
  seedDemoData(db, new Date(NOW));
  app = createApp(db, { now: () => new Date(NOW) });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.on('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  db.close();
});

const service = () => app.locals.reminders as ReminderService;
/** Runs the daily job as on the given day at 08:00 (UTC+7). */
const scan = (date: string) => service().processDailyDueReminders(new Date(`${date}T08:00:00+07:00`));
const ownerId = (email = 'an.owner@example.com') => (db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string }).id;
const petId = (name: 'Milo' | 'Mướp') => (db.prepare('SELECT id FROM pets WHERE name = ?').get(name) as { id: string }).id;
const clearReminders = () => db.prepare('DELETE FROM reminders').run();
const rows = () => db.prepare('SELECT * FROM reminders ORDER BY due_date, rowid').all() as any[];
const notices = (reminderId: string) =>
  db.prepare(`SELECT * FROM notifications WHERE type = 'CARE_REMINDER' AND reference_type = 'REMINDER' AND reference_id = ? ORDER BY rowid`).all(reminderId) as any[];
const input = (over: Partial<CreateReminderInput> = {}): CreateReminderInput => ({
  petId: petId('Milo'),
  ownerId: ownerId(),
  careType: 'CHECKUP',
  dueDate: '2026-12-20',
  title: 'Khám định kỳ',
  source: 'SERVICE_RESULT',
  ...over,
});
const vaccinate = (client: Client, name: string, revaccinationDate?: string, injectionDate = '2026-11-30') =>
  client.call('POST', `/api/pets/${petId('Milo')}/vaccinations`, { vaccineName: name, injectionDate, ...(revaccinationDate ? { revaccinationDate } : {}) });

describe('UC17 – creating reminders', () => {
  test('the demo data gives the owner four reminders with the pet name and the days left', async () => {
    const owner = await new Client().login();
    const list = await owner.call('GET', '/api/reminders');
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.body.data.map((r: any) => [r.petName, r.dueDate, r.daysLeft, r.status]),
      [
        ['Mướp', '2026-11-28', -3, 'OVERDUE'],
        ['Milo', '2026-12-08', 7, 'PENDING'],
        ['Milo', '2026-12-31', 30, 'PENDING'],
        ['Milo', '2027-03-10', 99, 'PENDING'],
      ],
    );
    const onlyMuop = await owner.call('GET', `/api/reminders?petId=${petId('Mướp')}`);
    assert.deepEqual(onlyMuop.body.data.map((r: any) => r.petName), ['Mướp']);
  });

  test('UC03: a vaccination with a re-vaccination date creates a reminder; without that date it creates none', async () => {
    clearReminders();
    const owner = await new Client().login();
    assert.equal((await vaccinate(owner, 'Vắc-xin Care')).status, 201);
    assert.equal(rows().length, 0);

    assert.equal((await vaccinate(owner, 'Vắc-xin Care', '2027-01-15')).status, 201);
    const [reminder] = rows();
    assert.equal(rows().length, 1);
    assert.equal(reminder.care_type, 'VACCINATION');
    assert.equal(reminder.due_date, '2027-01-15');
    assert.equal(reminder.title, 'Tiêm nhắc: Vắc-xin Care');
    assert.equal(reminder.status, 'PENDING');
    assert.equal(reminder.owner_id, ownerId());
    assert.equal(notices(reminder.id).length, 0);
  });

  test('A1: a reminder of the same pet, type and date is updated, also when it comes from UC16', async () => {
    clearReminders();
    const owner = await new Client().login();
    await vaccinate(owner, 'Vắc-xin Care', '2027-01-15');
    await vaccinate(owner, 'Vắc-xin Care (mũi 2)', '2027-01-15');
    assert.equal(rows().length, 1);
    assert.equal(rows()[0].title, 'Tiêm nhắc: Vắc-xin Care (mũi 2)');

    // the port that UC16 uses
    service().createReminder(input({ careType: 'VACCINATION', dueDate: '2027-01-15', title: 'Tiêm nhắc theo phiếu kết quả' }));
    assert.equal(rows().length, 1);
    assert.equal(rows()[0].title, 'Tiêm nhắc theo phiếu kết quả');
    assert.equal(rows()[0].source, 'SERVICE_RESULT');

    service().createReminder(input({ careType: 'DEWORMING', dueDate: '2027-01-15' }));
    service().createReminder(input({ careType: 'VACCINATION', dueDate: '2027-01-15', petId: petId('Mướp') }));
    assert.equal(rows().length, 3);
  });

  test('A1: an update does not open a completed reminder again', () => {
    clearReminders();
    const first = service().createReminder(input());
    service().complete(ownerId(), first.id);
    const again = service().createReminder(input({ title: 'Khám lại' }));
    assert.equal(again.id, first.id);
    assert.equal(again.status, 'COMPLETED');
    assert.equal(rows().length, 1);
  });

  test('A2: a past re-vaccination date gives an overdue reminder and one notice at once', async () => {
    clearReminders();
    const owner = await new Client().login();
    assert.equal((await vaccinate(owner, 'Vắc-xin dại', '2026-11-01', '2025-11-01')).status, 201);
    const [reminder] = rows();
    assert.equal(reminder.status, 'OVERDUE');
    assert.equal(notices(reminder.id).length, 1);
    const [notice] = notices(reminder.id);
    assert.equal(notice.user_id, ownerId());
    assert.equal(notice.title, 'Lịch chăm sóc đã quá hạn');
    assert.equal(notice.message, 'Milo: Tiêm nhắc: Vắc-xin dại – đã quá hạn từ ngày 01/11/2026.');
    const inbox = await owner.call('GET', '/api/notifications');
    assert.ok(inbox.body.data.items.some((n: any) => n.referenceId === reminder.id));

    await vaccinate(owner, 'Vắc-xin dại', '2026-11-01', '2025-11-01');
    assert.equal(scan('2026-12-01'), 0);
    assert.equal(notices(reminder.id).length, 1);
  });

  test('the port rejects a date that does not exist', () => {
    assert.throws(
      () => service().createReminder(input({ dueDate: '2026-02-30' })),
      (e: unknown) => e instanceof AppError && e.status === 400,
    );
  });
});

describe('UC17 – the daily job', () => {
  test('one notice 7 days before, one 1 day before and one when the reminder is overdue', () => {
    clearReminders();
    const { id } = service().createReminder(input({ dueDate: '2026-12-20' }));
    assert.equal(scan('2026-12-12'), 0, '8 days before');
    assert.equal(scan('2026-12-13'), 1, '7 days before');
    assert.equal(rows()[0].status, 'NOTIFIED');
    assert.equal(scan('2026-12-13'), 0, 'the same day again');
    assert.equal(scan('2026-12-14'), 0);
    assert.equal(scan('2026-12-18'), 0);
    assert.equal(scan('2026-12-19'), 1, '1 day before');
    assert.equal(scan('2026-12-20'), 0, 'on the due date');
    assert.equal(scan('2026-12-21'), 1, 'overdue');
    assert.equal(rows()[0].status, 'OVERDUE');
    assert.equal(scan('2026-12-22'), 0);
    assert.deepEqual(
      notices(id).map((n) => n.message),
      [
        'Milo: Khám định kỳ – đến hạn ngày 20/12/2026 (còn 7 ngày).',
        'Milo: Khám định kỳ – đến hạn ngày 20/12/2026 (còn 1 ngày).',
        'Milo: Khám định kỳ – đã quá hạn từ ngày 20/12/2026.',
      ],
    );
  });

  test('a notice that was missed (the server was off) is sent by the next run, once', () => {
    clearReminders();
    const late = service().createReminder(input({ dueDate: '2026-12-20' }));
    assert.equal(scan('2026-12-17'), 1);
    assert.equal(scan('2026-12-18'), 0);
    assert.equal(scan('2026-12-19'), 1);
    assert.equal(notices(late.id).length, 2);

    const sameDay = service().createReminder(input({ careType: 'GROOMING', dueDate: '2026-12-26' }));
    assert.equal(scan('2026-12-26'), 2, 'the new one is due today, the old one is overdue');
    assert.match(notices(sameDay.id)[0].message, /\(hôm nay\)/);
  });

  test('completed or dismissed reminders and reminders of archived pets get no notice', async () => {
    clearReminders();
    const done = service().createReminder(input({ dueDate: '2026-12-08' }));
    const dropped = service().createReminder(input({ careType: 'GROOMING', dueDate: '2026-12-08' }));
    const archived = service().createReminder(input({ petId: petId('Mướp'), dueDate: '2026-12-08' }));
    service().complete(ownerId(), done.id);
    service().dismiss(ownerId(), dropped.id);
    const owner = await new Client().login();
    assert.equal((await owner.call('POST', `/api/pets/${petId('Mướp')}/archive`)).status, 200);

    assert.equal(scan('2026-12-01'), 0);
    assert.equal(scan('2026-12-09'), 0);
    const overdueOfArchived = service().createReminder(input({ petId: petId('Mướp'), careType: 'DEWORMING', dueDate: '2026-11-01' }));
    for (const r of [done, dropped, archived, overdueOfArchived]) assert.equal(notices(r.id).length, 0);
  });

  test('the scheduler runs the job once a day, from 08:00 (UTC+7)', () => {
    let now = new Date('2026-12-02T07:59:00+07:00');
    const runs: string[] = [];
    let failNext = false;
    const scheduler = new ReminderScheduler(
      {
        processDailyDueReminders: (at?: Date) => {
          if (failNext) {
            failNext = false;
            throw new Error('database is busy');
          }
          runs.push(at!.toISOString());
          return 2;
        },
      },
      { now: () => now },
    );
    const at = (local: string) => {
      now = new Date(`${local}:00+07:00`);
      return scheduler.tick();
    };
    assert.equal(scheduler.tick(), null, 'before 08:00');
    assert.equal(at('2026-12-02T08:00'), 2);
    assert.equal(at('2026-12-02T08:01'), null);
    assert.equal(at('2026-12-02T23:59'), null);
    assert.equal(at('2026-12-03T07:00'), null);
    assert.equal(at('2026-12-03T13:30'), 2, 'the server was started late');
    failNext = true;
    assert.throws(() => at('2026-12-04T08:00'), /busy/);
    assert.equal(at('2026-12-04T08:01'), 2, 'a failed run is tried again');
    assert.equal(runs.length, 3);
  });

  test('the development route runs the job now', async () => {
    const client = new Client();
    const first = await client.call('POST', '/api/dev/reminders/scan');
    assert.equal(first.status, 200);
    assert.equal(first.body.data.sent, 1, 'the demo reminder that is due in 7 days');
    assert.equal((await client.call('POST', '/api/dev/reminders/scan')).body.data.sent, 0);
    assert.equal(notices('seed-reminder-1').length, 1);
  });
});

describe('UC17 – actions of the pet owner', () => {
  test('the owner completes or dismisses an open reminder; a closed reminder cannot change', async () => {
    const owner = await new Client().login();
    const done = await owner.call('POST', '/api/reminders/seed-reminder-2/complete');
    assert.equal(done.status, 200);
    assert.equal(done.body.data.status, 'COMPLETED');
    const dismissed = await owner.call('POST', '/api/reminders/seed-reminder-3/dismiss');
    assert.equal(dismissed.status, 200);
    assert.equal(dismissed.body.data.status, 'DISMISSED');
    for (const path of ['seed-reminder-2/complete', 'seed-reminder-2/dismiss', 'seed-reminder-3/complete']) {
      const again = await owner.call('POST', `/api/reminders/${path}`);
      assert.equal(again.status, 409, path);
      assert.equal(again.body.error.code, 'REMINDER_CLOSED');
    }
    const postponed = await owner.call('POST', '/api/reminders/seed-reminder-3/postpone', { dueDate: '2027-02-01' });
    assert.equal(postponed.status, 409);
  });

  test('postponing needs a later date and plans the notices again', async () => {
    const owner = await new Client().login();
    const path = '/api/reminders/seed-reminder-1/postpone'; // due 2026-12-08
    for (const dueDate of [undefined, '', '2026-02-30', '2026-12-01', '2026-12-08', '2026-12-05']) {
      const bad = await owner.call('POST', path, { dueDate });
      assert.equal(bad.status, 400, String(dueDate));
      assert.ok(bad.body.error.fields.dueDate, String(dueDate));
    }
    for (const dueDate of [undefined, '']) {
      const missing = await owner.call('POST', path, { dueDate });
      assert.equal(missing.body.error.fields.dueDate, 'Vui lòng chọn ngày mới.', String(dueDate));
    }
    const taken = await owner.call('POST', path, { dueDate: '2027-03-10' });
    assert.equal(taken.status, 409);
    assert.equal(taken.body.error.code, 'REMINDER_EXISTS');

    assert.equal(scan('2026-12-01'), 1);
    const moved = await owner.call('POST', path, { dueDate: '2026-12-22' });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.data.status, 'PENDING');
    assert.equal(moved.body.data.notifiedAt, null);
    assert.equal(scan('2026-12-08'), 0);
    assert.equal(scan('2026-12-15'), 1);
    assert.equal(notices('seed-reminder-1').length, 2);
  });

  test('an overdue reminder becomes pending again when it is postponed', async () => {
    const owner = await new Client().login();
    const moved = await owner.call('POST', '/api/reminders/seed-reminder-2/postpone', { dueDate: '2026-12-02' });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.data.status, 'PENDING');
    assert.equal(scan('2026-12-01'), 2, 'the demo reminder due in 7 days and the postponed one, due tomorrow');
  });

  test('reminders are private to their owner', async () => {
    const other = await new Client().login('binh.owner@example.com');
    assert.deepEqual((await other.call('GET', '/api/reminders')).body.data, []);
    assert.deepEqual((await other.call('GET', `/api/reminders?petId=${petId('Milo')}`)).body.data, []);
    for (const [action, body] of [
      ['complete', undefined],
      ['dismiss', undefined],
      ['postpone', { dueDate: '2027-02-01' }],
    ] as const) {
      assert.equal((await other.call('POST', `/api/reminders/seed-reminder-1/${action}`, body)).status, 404, action);
    }
    assert.equal(rows().find((r) => r.id === 'seed-reminder-1').status, 'PENDING');
    assert.equal((await new Client().call('GET', '/api/reminders')).status, 401);
    const admin = await new Client().login('admin@example.com');
    assert.equal((await admin.call('POST', '/api/reminders/seed-reminder-1/complete')).status, 403);
    const owner = await new Client().login();
    assert.equal((await owner.call('POST', '/api/reminders/unknown/complete')).status, 404);
  });
});
