import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, test } from 'node:test';
import { createApp } from '../src/app';
import { openDatabase, type Db } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';

// Monday 2026-11-30 08:00 UTC+7
const nowMs = Date.parse('2026-11-30T08:00:00+07:00');
let db: Db;
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base: string;

class Client {
  cookie = '';
  async call(method: string, path: string, body?: unknown) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set && set.includes('sid=')) this.cookie = set.split(';')[0]!;
    return { status: res.status, body: (await res.json()) as any };
  }
  login(email: string, password = DEMO_PASSWORD) {
    return this.call('POST', '/api/auth/login', { email, password });
  }
}

beforeEach(async () => {
  db = openDatabase(':memory:');
  seedDemoData(db, new Date(nowMs));
  const app = createApp(db, { now: () => new Date(nowMs) });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  db?.close();
});

test('UC14 creates staff member with STAFF account, sends temp password to outbox, and allows login', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');

  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const opts = (await lan.call('GET', `/api/facility-owner/staff/options?facilityId=${spa.id}`)).body.data;
  const serviceId = opts.services[0].id;

  const created = await lan.call('POST', '/api/facility-owner/staff', {
    facilityId: spa.id,
    name: 'Nguyễn Minh Tuấn',
    email: 'tuan.staff@example.com',
    phone: '0905111222',
    position: 'GROOMER',
    serviceIds: [serviceId],
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.name, 'Nguyễn Minh Tuấn');
  assert.equal(created.body.data.email, 'tuan.staff@example.com');
  assert.ok(created.body.data.userId);
  assert.equal(created.body.data.services.length, 1);

  // Verify listed under GET /staff
  const list = await lan.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`);
  assert.equal(list.status, 200);
  assert.ok(list.body.data.some((s: any) => s.id === created.body.data.id));

  // Verify email in dev outbox and extract temp password
  const outbox = await new Client().call('GET', '/api/dev/outbox');
  assert.equal(outbox.status, 200);
  const mail = outbox.body.data.find((m: any) => m.to === 'tuan.staff@example.com');
  assert.ok(mail);
  const match = mail.body.match(/Mật khẩu tạm:\s*(\S+)/);
  assert.ok(match && match[1]);

  // Staff logs in using the temporary password
  const staffClient = new Client();
  const loginRes = await staffClient.login('tuan.staff@example.com', match[1]);
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.body.data.role, 'STAFF');
});

test('UC14 adding a weekly shift immediately updates UC08 availability slots for that staff member', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');

  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const opts = (await lan.call('GET', `/api/facility-owner/staff/options?facilityId=${spa.id}`)).body.data;
  const spa2 = opts.services.find((s: any) => s.name === 'Tắm vệ sinh');
  assert.ok(spa2);

  // Create new staff member with no shifts yet
  const created = await lan.call('POST', '/api/facility-owner/staff', {
    facilityId: spa.id,
    name: 'Lê Hoàng Anh',
    email: 'anh.staff@example.com',
    phone: '0905333444',
    position: 'GROOMER',
    serviceIds: [spa2.id],
  });
  assert.equal(created.status, 201);
  const staffId = created.body.data.id;

  // Sunday 2026-12-06 (weekday = 0): existing spa staff only work Mon-Sat, so Sunday has 0 slots before adding shift
  const availBefore = await new Client().call('GET', `/api/facilities/${spa.id}/availability?serviceId=${spa2.id}&date=2026-12-06`);
  assert.equal(availBefore.status, 200);
  assert.equal(availBefore.body.data.slots.length, 0);

  // Add Sunday shift 09:00 - 11:00
  const shiftRes = await lan.call('POST', `/api/facility-owner/staff/${staffId}/shifts`, {
    weekday: 0,
    startTime: '09:00',
    endTime: '11:00',
  });
  assert.equal(shiftRes.status, 201);

  // Now Sunday availability shows slots for Lê Hoàng Anh
  const availAfter = await new Client().call('GET', `/api/facilities/${spa.id}/availability?serviceId=${spa2.id}&date=2026-12-06`);
  assert.equal(availAfter.status, 200);
  assert.ok(availAfter.body.data.slots.length > 0);
  assert.ok(availAfter.body.data.slots.every((slot: any) => slot.staff.some((s: any) => s.id === staffId)));
});

test('UC14 A1 rejects duplicate email (409) and A2 rejects overlapping shifts (409 with conflicting shift)', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');

  // A1: email already in use
  const dupEmail = await lan.call('POST', '/api/facility-owner/staff', {
    facilityId: spa.id,
    name: 'Trùng Email',
    email: 'hang.staff@example.com',
    phone: '0905555666',
    position: 'GROOMER',
    serviceIds: [],
  });
  assert.equal(dupEmail.status, 409);
  assert.equal(dupEmail.body.error.code, 'EMAIL_TAKEN');

  // A2: overlapping shift on existing staff member Phạm Thanh Hằng (already has Mon 08:00-12:00)
  const staffList = (await lan.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`)).body.data;
  const hang = staffList.find((s: any) => s.name === 'Phạm Thanh Hằng');
  assert.ok(hang);

  const overlap = await lan.call('POST', `/api/facility-owner/staff/${hang.id}/shifts`, {
    weekday: 1,
    startTime: '11:00',
    endTime: '13:00',
  });
  assert.equal(overlap.status, 409);
  assert.equal(overlap.body.error.code, 'SHIFT_OVERLAP');
  assert.ok(overlap.body.error.details.conflictingShift);
  assert.equal(overlap.body.error.details.conflictingShift.startTime, '08:00');
  assert.equal(overlap.body.error.details.conflictingShift.endTime, '12:00');

  // Adjacent (non-overlapping) shift 17:00-19:00 is allowed
  const adjacent = await lan.call('POST', `/api/facility-owner/staff/${hang.id}/shifts`, {
    weekday: 1,
    startTime: '17:00',
    endTime: '19:00',
  });
  assert.equal(adjacent.status, 201);
});

test('UC14 A3 blocks deleting staff or shift with future bookings, allows deleting when no future bookings', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const staffList = (await lan.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`)).body.data;

  // Phạm Thanh Hằng has a CONFIRMED booking today (Monday 2026-11-30 16:00-17:00)
  const hang = staffList.find((s: any) => s.name === 'Phạm Thanh Hằng');
  assert.ok(hang);

  const delStaffBlocked = await lan.call('DELETE', `/api/facility-owner/staff/${hang.id}`);
  assert.equal(delStaffBlocked.status, 409);
  assert.equal(delStaffBlocked.body.error.code, 'STAFF_HAS_FUTURE_BOOKINGS');

  // Monday afternoon shift 13:00-17:00 covers the 16:00-17:00 booking -> blocked
  const monAfternoon = hang.shifts.find((sh: any) => sh.weekday === 1 && sh.startTime === '13:00');
  assert.ok(monAfternoon);
  const delShiftBlocked = await lan.call('DELETE', `/api/facility-owner/shifts/${monAfternoon.id}`);
  assert.equal(delShiftBlocked.status, 409);
  assert.equal(delShiftBlocked.body.error.code, 'SHIFT_HAS_FUTURE_BOOKINGS');

  // Monday morning shift 08:00-12:00 has no future booking -> allowed
  const monMorning = hang.shifts.find((sh: any) => sh.weekday === 1 && sh.startTime === '08:00');
  assert.ok(monMorning);
  const delShiftOk = await lan.call('DELETE', `/api/facility-owner/shifts/${monMorning.id}`);
  assert.equal(delShiftOk.status, 200);

  // Staff member with no future bookings (Võ Quốc Bảo only has a past COMPLETED booking) -> allowed
  const bao = staffList.find((s: any) => s.name === 'Võ Quốc Bảo');
  assert.ok(bao);
  const delBaoOk = await lan.call('DELETE', `/api/facility-owner/staff/${bao.id}`);
  assert.equal(delBaoOk.status, 200);
});

test('UC14 prevents another facility owner from viewing or modifying staff and shifts of a facility they do not own', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const staffList = (await lan.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`)).body.data;
  const hang = staffList.find((s: any) => s.name === 'Phạm Thanh Hằng');
  const shift = hang.shifts[0];

  const hung = new Client();
  await hung.login('hung.fo@example.com');

  assert.equal((await hung.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`)).status, 403);
  assert.equal((await hung.call('GET', `/api/facility-owner/staff/options?facilityId=${spa.id}`)).status, 403);
  assert.equal(
    (
      await hung.call('POST', '/api/facility-owner/staff', {
        facilityId: spa.id,
        name: 'Trái phép',
        email: 'unauth.staff@example.com',
        phone: '0905777888',
        position: 'GROOMER',
        serviceIds: [],
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await hung.call('POST', `/api/facility-owner/staff/${hang.id}/shifts`, {
        weekday: 0,
        startTime: '09:00',
        endTime: '12:00',
      })
    ).status,
    403,
  );
  assert.equal((await hung.call('DELETE', `/api/facility-owner/shifts/${shift.id}`)).status, 403);
  assert.equal((await hung.call('DELETE', `/api/facility-owner/staff/${hang.id}`)).status, 403);
});

test('UC14 validates staff and shift inputs with Vietnamese field errors and rejects cross-facility services', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const bubble = facilities.find((f: any) => f.name === 'Bubble Pet Grooming');
  const bubbleOpts = (await lan.call('GET', `/api/facility-owner/staff/options?facilityId=${bubble.id}`)).body.data;

  // Missing facilityId on options endpoint
  const missingFacility = await lan.call('GET', '/api/facility-owner/staff/options');
  assert.equal(missingFacility.status, 400);
  assert.equal(missingFacility.body.error.fields.facilityId, 'Vui lòng chọn cơ sở.');

  // Missing required fields on POST /staff
  const missingFields = await lan.call('POST', '/api/facility-owner/staff', {});
  assert.equal(missingFields.status, 400);
  assert.equal(missingFields.body.error.fields.facilityId, 'Vui lòng chọn cơ sở.');
  assert.equal(missingFields.body.error.fields.name, 'Vui lòng nhập tên nhân viên.');
  assert.equal(missingFields.body.error.fields.email, 'Vui lòng nhập e-mail.');
  assert.equal(missingFields.body.error.fields.phone, 'Vui lòng nhập số điện thoại.');

  // Cross-facility serviceIds rejected
  const crossService = await lan.call('POST', '/api/facility-owner/staff', {
    facilityId: spa.id,
    name: 'Nhân viên thử',
    email: 'cross.staff@example.com',
    phone: '0905888999',
    position: 'GROOMER',
    serviceIds: [bubbleOpts.services[0].id],
  });
  assert.equal(crossService.status, 400);
  assert.ok(crossService.body.error.fields.serviceIds);

  // Invalid shift inputs (boolean weekday, missing times, endTime <= startTime)
  const staffList = (await lan.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`)).body.data;
  const hang = staffList.find((s: any) => s.name === 'Phạm Thanh Hằng');

  const badShift = await lan.call('POST', `/api/facility-owner/staff/${hang.id}/shifts`, {
    weekday: false,
  });
  assert.equal(badShift.status, 400);
  assert.equal(badShift.body.error.fields.weekday, 'Thứ phải là số nguyên từ 0 đến 6.');
  assert.equal(badShift.body.error.fields.startTime, 'Vui lòng chọn giờ bắt đầu.');
  assert.equal(badShift.body.error.fields.endTime, 'Vui lòng chọn giờ kết thúc.');

  const reversedShift = await lan.call('POST', `/api/facility-owner/staff/${hang.id}/shifts`, {
    weekday: 0,
    startTime: '14:00',
    endTime: '12:00',
  });
  assert.equal(reversedShift.status, 400);
  assert.equal(reversedShift.body.error.fields.endTime, 'Giờ kết thúc phải sau giờ bắt đầu.');
});

test('UC14-B2 and UC14-B7 reject coerced weekday values and distinguish empty vs malformed shift times', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const staffList = (await lan.call('GET', `/api/facility-owner/staff?facilityId=${spa.id}`)).body.data;
  const bao = staffList.find((s: any) => s.name === 'Võ Quốc Bảo');
  assert.ok(bao);

  for (const badWeekday of ['   ', [], [null], [3], '0x2', '1e0', true]) {
    const res = await lan.call('POST', `/api/facility-owner/staff/${bao.id}/shifts`, {
      weekday: badWeekday,
      startTime: '09:00',
      endTime: '11:00',
    });
    assert.equal(res.status, 400, `Expected 400 for weekday=${JSON.stringify(badWeekday)}`);
    assert.equal(res.body.error.fields.weekday, 'Thứ phải là số nguyên từ 0 đến 6.');
  }

  // Valid numeric string "0" is still accepted
  const validStringWeekday = await lan.call('POST', `/api/facility-owner/staff/${bao.id}/shifts`, {
    weekday: '0',
    startTime: '09:00',
    endTime: '11:00',
  });
  assert.equal(validStringWeekday.status, 201);

  // UC14-B7: empty/blank time strings return required messages, malformed strings return format messages
  const emptyTimes = await lan.call('POST', `/api/facility-owner/staff/${bao.id}/shifts`, {
    weekday: 0,
    startTime: '',
    endTime: '   ',
  });
  assert.equal(emptyTimes.status, 400);
  assert.equal(emptyTimes.body.error.fields.startTime, 'Vui lòng chọn giờ bắt đầu.');
  assert.equal(emptyTimes.body.error.fields.endTime, 'Vui lòng chọn giờ kết thúc.');

  const malformedTimes = await lan.call('POST', `/api/facility-owner/staff/${bao.id}/shifts`, {
    weekday: 0,
    startTime: '25:00',
    endTime: 'bad',
  });
  assert.equal(malformedTimes.status, 400);
  assert.equal(malformedTimes.body.error.fields.startTime, 'Giờ bắt đầu không hợp lệ (HH:mm).');
  assert.equal(malformedTimes.body.error.fields.endTime, 'Giờ kết thúc không hợp lệ (HH:mm).');
});

test('UC14-B3 blocks deleting staff and shift when an overtime CHECKED_IN or IN_PROGRESS booking exists', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const opts = (await lan.call('GET', `/api/facility-owner/staff/options?facilityId=${spa.id}`)).body.data;
  const serviceId = opts.services[0].id;
  const petRow = db.prepare('SELECT id, owner_id FROM pets LIMIT 1').get() as { id: string; owner_id: string };
  assert.ok(petRow);

  for (const status of ['IN_PROGRESS', 'CHECKED_IN'] as const) {
    const created = await lan.call('POST', '/api/facility-owner/staff', {
      facilityId: spa.id,
      name: `NV ${status}`,
      email: `overtime.${status.toLowerCase()}@example.com`,
      phone: '0905123456',
      position: 'GROOMER',
      serviceIds: [serviceId],
    });
    assert.equal(created.status, 201);
    const staffId = created.body.data.id;

    // Add Sunday shift 06:00-08:00 and insert an overtime booking on Sunday 2026-11-29 06:30-07:30 (endAt < now)
    const shiftRes = await lan.call('POST', `/api/facility-owner/staff/${staffId}/shifts`, {
      weekday: 0,
      startTime: '06:00',
      endTime: '08:00',
    });
    assert.equal(shiftRes.status, 201);
    const shiftId = shiftRes.body.data.id;

    db.prepare(
      `INSERT INTO bookings (id, owner_id, pet_id, facility_id, service_id, staff_id, start_at, end_at, status, price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `overtime-${status}`,
      petRow.owner_id,
      petRow.id,
      spa.id,
      serviceId,
      staffId,
      new Date('2026-11-29T06:30:00+07:00').toISOString(),
      new Date('2026-11-29T07:30:00+07:00').toISOString(),
      status,
      100000,
      new Date('2026-11-28T08:00:00+07:00').toISOString(),
    );

    const delStaff = await lan.call('DELETE', `/api/facility-owner/staff/${staffId}`);
    assert.equal(delStaff.status, 409);
    assert.equal(delStaff.body.error.code, 'STAFF_HAS_FUTURE_BOOKINGS');

    const delShift = await lan.call('DELETE', `/api/facility-owner/shifts/${shiftId}`);
    assert.equal(delShift.status, 409);
    assert.equal(delShift.body.error.code, 'SHIFT_HAS_FUTURE_BOOKINGS');
  }
});

test('UC14-B4 detects exact instant overlap for bookings ending at midnight 23:00-00:00', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilities = (await lan.call('GET', '/api/facility-owner/facilities')).body.data;
  const spa = facilities.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const opts = (await lan.call('GET', `/api/facility-owner/staff/options?facilityId=${spa.id}`)).body.data;
  const serviceId = opts.services[0].id;
  const petRow = db.prepare('SELECT id, owner_id FROM pets LIMIT 1').get() as { id: string; owner_id: string };
  assert.ok(petRow);

  const created = await lan.call('POST', '/api/facility-owner/staff', {
    facilityId: spa.id,
    name: 'NV Ca Đêm',
    email: 'night.staff@example.com',
    phone: '0905654321',
    position: 'GROOMER',
    serviceIds: [serviceId],
  });
  assert.equal(created.status, 201);
  const staffId = created.body.data.id;

  // Monday 22:00-23:59 shift and Tuesday 00:00-08:00 shift
  const monLate = await lan.call('POST', `/api/facility-owner/staff/${staffId}/shifts`, {
    weekday: 1,
    startTime: '22:00',
    endTime: '23:59',
  });
  assert.equal(monLate.status, 201);

  const tueEarly = await lan.call('POST', `/api/facility-owner/staff/${staffId}/shifts`, {
    weekday: 2,
    startTime: '00:00',
    endTime: '08:00',
  });
  assert.equal(tueEarly.status, 201);

  // Booking on Monday 2026-11-30 23:00 -> Tuesday 2026-12-01 00:00 (UTC+7)
  db.prepare(
    `INSERT INTO bookings (id, owner_id, pet_id, facility_id, service_id, staff_id, start_at, end_at, status, price, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    'midnight-booking-1',
    petRow.owner_id,
    petRow.id,
    spa.id,
    serviceId,
    staffId,
    new Date('2026-11-30T23:00:00+07:00').toISOString(),
    new Date('2026-12-01T00:00:00+07:00').toISOString(),
    'CONFIRMED',
    150000,
    new Date('2026-11-30T08:00:00+07:00').toISOString(),
  );

  const delMonLate = await lan.call('DELETE', `/api/facility-owner/shifts/${monLate.body.data.id}`);
  assert.equal(delMonLate.status, 409);
  assert.equal(delMonLate.body.error.code, 'SHIFT_HAS_FUTURE_BOOKINGS');

  // Tuesday 00:00-08:00 starts at exact end instant -> non-overlapping -> allowed
  const delTueEarly = await lan.call('DELETE', `/api/facility-owner/shifts/${tueEarly.body.data.id}`);
  assert.equal(delTueEarly.status, 200);
});

test('UC14-B6 rejects malformed or blank facilityId query parameter on GET /staff', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');

  const multiParam = await lan.call('GET', '/api/facility-owner/staff?facilityId=a&facilityId=b');
  assert.equal(multiParam.status, 400);
  assert.equal(multiParam.body.error.fields.facilityId, 'Mã cơ sở không hợp lệ.');

  const blankParam = await lan.call('GET', '/api/facility-owner/staff?facilityId=%20');
  assert.equal(blankParam.status, 400);
  assert.equal(blankParam.body.error.fields.facilityId, 'Mã cơ sở không hợp lệ.');

  const emptyParam = await lan.call('GET', '/api/facility-owner/staff?facilityId=');
  assert.equal(emptyParam.status, 400);
  assert.equal(emptyParam.body.error.fields.facilityId, 'Mã cơ sở không hợp lệ.');

  // Omitting facilityId entirely still lists all staff across owned facilities
  const allStaff = await lan.call('GET', '/api/facility-owner/staff');
  assert.equal(allStaff.status, 200);
  assert.ok(Array.isArray(allStaff.body.data) && allStaff.body.data.length > 0);
});
