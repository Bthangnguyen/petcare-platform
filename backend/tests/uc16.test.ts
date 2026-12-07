import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app';
import { openDatabase } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';
import { ReminderService } from '../src/modules/reminder/reminder.service';

test('UC16 validates and submits health data, hides drafts and retains corrections in UC04', async (t) => {
  let now = new Date('2026-12-01T08:00:00+07:00');
  // app.ts gives UC16 the real ReminderService (UC17); the spy counts the calls and still runs it.
  const reminder = t.mock.method(ReminderService.prototype, 'createReminder');
  const db = openDatabase(':memory:');
  seedDemoData(db, now);
  const server = createApp(db, { now: () => now }).listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    async function call(path: string, cookie?: string, body?: unknown) {
      const response = await fetch(base + `/api${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }
    async function login(email: string) {
      const result = await call('/auth/login', undefined, { email, password: DEMO_PASSWORD });
      assert.equal(result.status, 200);
      assert.ok(result.cookie);
      return result.cookie;
    }
    let staff = await login('hang.staff@example.com');
    const unrelatedStaff = await login('hung.vet@example.com');
    let owner = await login('an.owner@example.com');
    const unrelatedOwner = await login('binh.owner@example.com');
    const path = '/staff/bookings/uc16-demo-booking';
    const bookings = await call('/staff/bookings', staff);
    assert.equal(bookings.status, 200);
    assert.ok(bookings.body.data.some((b: { id: string }) => b.id === 'uc16-demo-booking'));
    const detail = await call(path, staff);
    assert.equal(detail.status, 200);
    const history = `/pets/${detail.body.data.pet.pet.id}/health`;
    assert.equal((await call(path, unrelatedStaff)).status, 403);
    assert.equal((await call(path, owner)).status, 403);
    assert.equal((await call(history, unrelatedOwner)).status, 404);

    const result = { findings: 'Không ghi nhận bất thường', notes: 'Đã hoàn tất dịch vụ', recommendations: 'Theo dõi thêm' };
    assert.equal((await call(`${path}/result`, unrelatedStaff, result)).status, 403);
    assert.equal((await call(`${path}/result`, staff, { ...result, saveDraft: true })).body.data.status, 'DRAFT');
    assert.deepEqual((await call(history, owner)).body.data, []);
    assert.equal((await call(path, staff)).body.data.booking.status, 'CHECKED_IN');
    const beforeDraft = (await call(`/pets/${detail.body.data.pet.pet.id}`, owner)).body.data;
    const draftHealth = { weightKg: 15, vaccineName: 'Vắc-xin đang nhập', vaccineDate: '', vaccineNextDueDate: '' };
    const savedDraft = await call(`${path}/result`, staff, { ...result, saveDraft: true, draftHealth });
    assert.equal(savedDraft.status, 200);
    assert.deepEqual(savedDraft.body.data.draftHealth, draftHealth);
    assert.deepEqual((await call(path, staff)).body.data.result.draftHealth, draftHealth);
    assert.deepEqual((await call(history, owner)).body.data, []);
    const afterDraft = (await call(`/pets/${detail.body.data.pet.pet.id}`, owner)).body.data;
    assert.deepEqual(afterDraft.weights, beforeDraft.weights);
    assert.deepEqual(afterDraft.vaccinations, beforeDraft.vaccinations);
    assert.equal(reminder.mock.callCount(), 0);
    assert.deepEqual(db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE type = 'RESULT_ADDED'").get(), { n: 0 });
    const clearedHealth = { weightKg: null, vaccineName: '', vaccineDate: '', vaccineNextDueDate: '' };
    assert.equal((await call(`${path}/result`, staff, { ...result, saveDraft: true, draftHealth: clearedHealth })).status, 200);
    assert.deepEqual((await call(path, staff)).body.data.result.draftHealth, clearedHealth);
    assert.equal((await call(`${path}/result`, staff, { ...result, saveDraft: true, draftHealth })).status, 200);
    now = new Date(now.getTime() + 25 * 3_600_000); // The correction window starts at submission, not draft creation.
    staff = await login('hang.staff@example.com');
    owner = await login('an.owner@example.com');
    const vaccine = { name: 'Vắc-xin thử', date: '2026-12-01' };
    const unconfirmed = await call(`${path}/result`, staff, { ...result, weightKg: 15, vaccine });
    assert.equal(unconfirmed.status, 400);
    assert.ok(unconfirmed.body.error.fields.confirmWeight);
    assert.ok(unconfirmed.body.error.fields.confirmNoDueDate);
    assert.equal((await call(path, staff)).body.data.booking.status, 'CHECKED_IN');
    assert.deepEqual((await call(history, owner)).body.data, []);
    assert.equal(reminder.mock.callCount(), 0);
    assert.deepEqual((await call(path, staff)).body.data.result.draftHealth, draftHealth);

    const rejectedSubmission = await call(`${path}/result`, staff, {
      ...result, weightKg: 15, confirmWeight: true,
      vaccine: { name: 'Ngày tiêm sai', date: '2099-01-01' }, confirmNoDueDate: true,
    });
    assert.equal(rejectedSubmission.status, 400);
    assert.deepEqual((await call(path, staff)).body.data.result.draftHealth, draftHealth);
    assert.deepEqual((await call(`/pets/${detail.body.data.pet.pet.id}`, owner)).body.data.weights, beforeDraft.weights);

    const submitted = await call(`${path}/result`, staff, {
      ...result, weightKg: 15, confirmWeight: true, vaccine: { ...vaccine, nextDueDate: '2027-12-01' },
    });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.data.status, 'SUBMITTED');
    assert.deepEqual(db.prepare('SELECT COUNT(*) AS n FROM health_record_drafts').get(), { n: 0 });
    assert.equal((await call(path, staff)).body.data.result.draftHealth, undefined);
    const submittedDetail = (await call(path, staff)).body.data;
    assert.equal(submittedDetail.booking.status, 'COMPLETED');
    assert.equal(submittedDetail.history[0].facilityName, detail.body.data.booking.facility.name);
    const ownerHistory = (await call(history, owner)).body.data;
    assert.equal(ownerHistory[0].findings, result.findings);
    assert.equal(ownerHistory[0].facilityId, detail.body.data.booking.facility.id);
    const health = (await call(`/pets/${detail.body.data.pet.pet.id}`, owner)).body.data;
    assert.equal(health.weights.at(-1).weightKg, 15);
    assert.ok(health.vaccinations.some((row: { vaccineName: string; source: string }) =>
      row.vaccineName === vaccine.name && row.source === 'SERVICE_RESULT'));
    assert.equal(reminder.mock.callCount(), 1);
    assert.deepEqual(reminder.mock.calls[0]?.arguments[0], {
      petId: detail.body.data.pet.pet.id, ownerId: detail.body.data.booking.ownerId,
      careType: 'VACCINATION', dueDate: '2027-12-01', title: 'Tiêm nhắc Vắc-xin thử', source: 'SERVICE_RESULT',
    });
    // The reminder exists once, from the service result, and the owner sees it in UC17.
    const reminders = (await call(`/reminders?petId=${detail.body.data.pet.pet.id}`, owner)).body.data
      .filter((row: { dueDate: string; careType: string }) => row.dueDate === '2027-12-01' && row.careType === 'VACCINATION');
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0].source, 'SERVICE_RESULT');
    assert.equal(reminders[0].status, 'PENDING');
    const notifications = (await call('/notifications', owner)).body.data.items;
    assert.equal(notifications.filter((notice: { type: string }) => notice.type === 'RESULT_ADDED').length, 1);
    assert.equal((await call(`${path}/result`, staff, result)).status, 409);

    now = new Date(now.getTime() + 23 * 3_600_000);
    staff = await login('hang.staff@example.com');
    owner = await login('an.owner@example.com');
    const correction = { ...result, findings: 'Kết quả đã chỉnh sửa', expectedVersion: 1 };
    assert.equal((await call(`${path}/result`, staff, { ...correction, weightKg: 14 })).status, 400);
    assert.equal((await call(`${path}/result`, staff, { ...correction, vaccine })).status, 400);
    assert.equal((await call(path, staff)).body.data.canCorrect, true);
    assert.equal((await call(`${path}/result`, staff, correction)).body.data.version, 2);
    assert.equal((await call(`${path}/result`, staff, correction)).body.error.code, 'RESULT_VERSION_CHANGED');
    assert.equal((await call(history, owner)).body.data[0].findings, correction.findings);
    assert.deepEqual(db.prepare('SELECT findings, version FROM health_record_versions').all(), [{ findings: result.findings, version: 1 }]);
    assert.equal(reminder.mock.callCount(), 1);
    now = new Date(now.getTime() + 2 * 3_600_000);
    staff = await login('hang.staff@example.com');
    assert.equal((await call(path, staff)).body.data.canCorrect, false);
    assert.equal((await call(`${path}/result`, staff, { ...correction, expectedVersion: 2 })).body.error.code, 'CORRECTION_EXPIRED');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    db.close();
  }
});
