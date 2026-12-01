import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app';
import { openDatabase } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';

test('UC16 staff can draft and submit a result, and only the owner sees it in UC04', async () => {
  const now = new Date('2026-12-01T08:00:00+07:00');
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
    const staff = await login('hang.staff@example.com');
    const unrelatedStaff = await login('hung.vet@example.com');
    const owner = await login('an.owner@example.com');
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
    assert.equal((await call(`${path}/result`, staff, result)).body.data.status, 'SUBMITTED');
    assert.equal((await call(path, staff)).body.data.booking.status, 'COMPLETED');
    assert.equal((await call(history, owner)).body.data[0].findings, result.findings);
    const notifications = (await call('/notifications', owner)).body.data.items;
    assert.equal(notifications.filter((notice: { type: string }) => notice.type === 'RESULT_ADDED').length, 1);
    assert.equal((await call(`${path}/result`, staff, result)).status, 409);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    db.close();
  }
});
