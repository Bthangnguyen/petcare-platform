import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, test } from 'node:test';
import { createApp } from '../src/app';
import { openDatabase, type Db } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';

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
  login(email: string) {
    return this.call('POST', '/api/auth/login', { email, password: DEMO_PASSWORD });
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

test('UC13 creates valid services on owned facilities (including pending) and lists active + deactivated services', async () => {
  const lan = new Client();
  assert.equal((await lan.login('lan.fo@example.com')).status, 200);

  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  assert.equal(facilitiesRes.status, 200);
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const pending = facilitiesRes.body.data.find((f: any) => f.status === 'PENDING_APPROVAL');
  assert.ok(spa && pending);

  // List services of spa includes both active and deactivated (seeded by uc13)
  const listBefore = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  assert.equal(listBefore.status, 200);
  assert.ok(listBefore.body.data.some((s: any) => s.active === true));
  assert.ok(listBefore.body.data.some((s: any) => s.active === false));

  // Create grooming service on pending facility
  const createdPending = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: pending.id,
    name: 'Tắm dưỡng lông cao cấp',
    type: 'GROOMING',
    durationMinutes: 60,
    price: 210000,
    description: 'Dùng dầu gội hữu cơ.',
  });
  assert.equal(createdPending.status, 201);
  assert.equal(createdPending.body.data.active, true);
  assert.equal(createdPending.body.data.durationMinutes, 60);
  assert.equal(createdPending.body.data.capacity, null);

  // Create boarding service on spa
  const createdBoarding = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: 'Lưu trú mèo phòng VIP',
    type: 'BOARDING',
    price: 280000,
    capacity: 6,
    description: 'Phòng kính có camera.',
  });
  assert.equal(createdBoarding.status, 201);
  assert.equal(createdBoarding.body.data.capacity, 6);
  assert.equal(createdBoarding.body.data.durationMinutes, null);

  // Before pending facility is approved, pet owner cannot find it in search
  const searchBefore = await new Client().call('GET', '/api/facilities?q=T%E1%BA%AFm+d%C6%B0%E1%BB%A1ng+l%C3%B4ng');
  assert.equal(searchBefore.body.data.length, 0);

  // After facility is approved, pet owner can find the service and book it (once staff & shift exist)
  db.prepare("UPDATE facilities SET status = 'APPROVED' WHERE id = ?").run(pending.id);
  const searchAfter = await new Client().call('GET', '/api/facilities?q=T%E1%BA%AFm+d%C6%B0%E1%BB%A1ng+l%C3%B4ng');
  assert.equal(searchAfter.body.data.length, 1);
  assert.equal(searchAfter.body.data[0].id, pending.id);

  db.prepare("INSERT INTO staff_members (id, facility_id, user_id, name, position) VALUES ('st-pending', ?, NULL, 'NV Mới', 'GROOMER')").run(pending.id);
  db.prepare('INSERT INTO staff_services (staff_id, service_id) VALUES (?, ?)').run('st-pending', createdPending.body.data.id);
  db.prepare("INSERT INTO shifts (id, staff_id, weekday, start_time, end_time) VALUES ('sh-pending', 'st-pending', 2, '08:00', '17:00')").run();

  const petOwner = new Client();
  await petOwner.login('an.owner@example.com');
  const pets = await petOwner.call('GET', '/api/pets');
  const booking = await petOwner.call('POST', '/api/bookings', {
    petId: pets.body.data[0].id,
    serviceId: createdPending.body.data.id,
    date: '2026-12-01', // Tuesday (weekday 2)
    time: '09:00',
  });
  assert.equal(booking.status, 201);
  assert.equal(booking.body.data.price, 210000);
});

test('UC13 A1 editing price does not change the price of existing bookings', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const servicesRes = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  const spa2 = servicesRes.body.data.find((s: any) => s.name === 'Tắm vệ sinh');
  assert.ok(spa2);
  assert.equal(spa2.price, 150000);

  // Verify existing booking has old price 150000
  const petOwner = new Client();
  await petOwner.login('an.owner@example.com');
  const beforeBookings = await petOwner.call('GET', '/api/bookings/mine');
  const existingBooking = beforeBookings.body.data.upcoming.find((b: any) => b.service.id === spa2.id);
  assert.ok(existingBooking);
  assert.equal(existingBooking.price, 150000);

  // Update service price to 190000
  const updated = await lan.call('PUT', `/api/facility-owner/services/${spa2.id}`, {
    name: spa2.name,
    type: spa2.type,
    durationMinutes: spa2.durationMinutes,
    price: 190000,
    description: spa2.description,
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.price, 190000);

  // Existing booking still keeps 150000
  const afterBookings = await petOwner.call('GET', '/api/bookings/mine');
  const unchangedBooking = afterBookings.body.data.upcoming.find((b: any) => b.id === existingBooking.id);
  assert.equal(unchangedBooking.price, 150000);
});

test('UC13 A2 deactivating a service hides it from search and availability without affecting existing bookings', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const servicesRes = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  const spa2 = servicesRes.body.data.find((s: any) => s.name === 'Tắm vệ sinh');
  assert.ok(spa2);

  // Available before deactivation
  const availBefore = await new Client().call('GET', `/api/facilities/${spa.id}/availability?serviceId=${spa2.id}&date=2026-12-01`);
  assert.equal(availBefore.status, 200);
  assert.ok(availBefore.body.data.slots.length > 0);

  // Deactivate
  const deact = await lan.call('POST', `/api/facility-owner/services/${spa2.id}/deactivate`);
  assert.equal(deact.status, 200);
  assert.equal(deact.body.data.active, false);

  // Still visible to facility owner with active = false
  const ownerList = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  assert.equal(ownerList.body.data.find((s: any) => s.id === spa2.id).active, false);

  // Hidden from facility detail & search
  const detail = await new Client().call('GET', `/api/facilities/${spa.id}`);
  assert.ok(!detail.body.data.services.some((s: any) => s.id === spa2.id));
  const search = await new Client().call('GET', '/api/facilities?q=T%E1%BA%AFm+v%E1%BB%87+sinh');
  assert.equal(search.body.data.length, 0);

  // Availability returns 404 for deactivated service
  const availAfter = await new Client().call('GET', `/api/facilities/${spa.id}/availability?serviceId=${spa2.id}&date=2026-12-01`);
  assert.equal(availAfter.status, 404);

  // Existing booking on spa2 is unaffected
  const petOwner = new Client();
  await petOwner.login('an.owner@example.com');
  const bookings = await petOwner.call('GET', '/api/bookings/mine');
  assert.ok(bookings.body.data.upcoming.some((b: any) => b.service.id === spa2.id && b.status === 'CONFIRMED'));
});

test('UC13 A3 rejects invalid service data with per-field errors', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');

  // Price <= 0 and missing durationMinutes for GROOMING
  const invalid1 = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: 'Dịch vụ lỗi',
    type: 'GROOMING',
    price: 0,
  });
  assert.equal(invalid1.status, 400);
  assert.ok(invalid1.body.error.fields.price);
  assert.ok(invalid1.body.error.fields.durationMinutes);

  // Duplicate name in same facility (case-insensitive)
  const dup = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: '  tắm vệ sinh  ',
    type: 'GROOMING',
    durationMinutes: 60,
    price: 160000,
  });
  assert.equal(dup.status, 400);
  assert.ok(dup.body.error.fields.name);

  // BOARDING without capacity
  const invalidBoarding = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: 'Lưu trú lỗi',
    type: 'BOARDING',
    price: 200000,
  });
  assert.equal(invalidBoarding.status, 400);
  assert.ok(invalidBoarding.body.error.fields.capacity);

  // Empty name and empty/null price return Vietnamese per-field errors together
  const emptyFields = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: '   ',
    type: 'GROOMING',
    durationMinutes: 60,
    price: null,
  });
  assert.equal(emptyFields.status, 400);
  assert.equal(emptyFields.body.error.fields.name, 'Vui lòng nhập tên dịch vụ.');
  assert.equal(emptyFields.body.error.fields.price, 'Giá dịch vụ phải là số nguyên lớn hơn 0.');
});

test('UC13 rejects editing or deactivating a service when facilityId does not match the service facility', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const bubble = facilitiesRes.body.data.find((f: any) => f.name === 'Bubble Pet Grooming');
  assert.ok(spa && bubble);

  const spaServices = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  const bubbleServices = await lan.call('GET', `/api/facility-owner/services?facilityId=${bubble.id}`);
  assert.ok(spaServices.body.data.every((s: any) => s.facilityId === spa.id));
  assert.ok(bubbleServices.body.data.every((s: any) => s.facilityId === bubble.id));

  const spaService = spaServices.body.data.find((s: any) => s.active === true);
  assert.ok(spaService);

  // Mismatched facilityId on PUT must fail and leave service unchanged
  const badUpdate = await lan.call('PUT', `/api/facility-owner/services/${spaService.id}`, {
    facilityId: bubble.id,
    name: 'Đổi tên nhầm cơ sở',
    type: spaService.type,
    durationMinutes: spaService.durationMinutes,
    price: 999000,
    description: spaService.description,
  });
  assert.equal(badUpdate.status, 400);

  // Mismatched facilityId on deactivate must fail and keep service active
  const badDeactivate = await lan.call('POST', `/api/facility-owner/services/${spaService.id}/deactivate`, {
    facilityId: bubble.id,
  });
  assert.equal(badDeactivate.status, 400);

  const spaAfter = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  const unchanged = spaAfter.body.data.find((s: any) => s.id === spaService.id);
  assert.equal(unchanged.name, spaService.name);
  assert.equal(unchanged.price, spaService.price);
  assert.equal(unchanged.active, true);

  // Matching facilityId succeeds
  const okUpdate = await lan.call('PUT', `/api/facility-owner/services/${spaService.id}`, {
    facilityId: spa.id,
    name: spaService.name,
    type: spaService.type,
    durationMinutes: spaService.durationMinutes,
    price: spaService.price + 10000,
    description: spaService.description,
  });
  assert.equal(okUpdate.status, 200);
  assert.equal(okUpdate.body.data.price, spaService.price + 10000);

  const okDeactivate = await lan.call('POST', `/api/facility-owner/services/${spaService.id}/deactivate`, {
    facilityId: spa.id,
  });
  assert.equal(okDeactivate.status, 200);
  assert.equal(okDeactivate.body.data.active, false);
});

test('UC13 prevents another facility owner from viewing or modifying services of a facility they do not own', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const lanFacilities = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = lanFacilities.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const lanServices = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  const spaService = lanServices.body.data[0];

  const hung = new Client();
  await hung.login('hung.fo@example.com');

  assert.equal((await hung.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`)).status, 403);
  assert.equal(
    (
      await hung.call('POST', '/api/facility-owner/services', {
        facilityId: spa.id,
        name: 'Dịch vụ trái phép',
        type: 'GROOMING',
        durationMinutes: 30,
        price: 100000,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await hung.call('PUT', `/api/facility-owner/services/${spaService.id}`, {
        name: 'Sửa trái phép',
        type: 'GROOMING',
        durationMinutes: 30,
        price: 100000,
      })
    ).status,
    403,
  );
  assert.equal((await hung.call('POST', `/api/facility-owner/services/${spaService.id}/deactivate`)).status, 403);
});

test('UC13-B1 rejects Vietnamese uppercase and NFD duplicate service names in the same facility', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');

  const upperDup = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: 'TẮM VỆ SINH',
    type: 'GROOMING',
    durationMinutes: 60,
    price: 160000,
  });
  assert.equal(upperDup.status, 400);
  assert.equal(upperDup.body.error.fields.name, 'Tên dịch vụ đã tồn tại trong cơ sở này.');

  const nfdDup = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: 'Tắm vệ sinh'.normalize('NFD'),
    type: 'GROOMING',
    durationMinutes: 60,
    price: 160000,
  });
  assert.equal(nfdDup.status, 400);
  assert.equal(nfdDup.body.error.fields.name, 'Tên dịch vụ đã tồn tại trong cơ sở này.');
});

test('UC13-B3 and UC13-B4 reject coerced arrays, non-decimal numbers, unsafe integers and out-of-range values', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');

  for (const badPayload of [
    { name: 'Arr price', type: 'GROOMING', price: [200000], durationMinutes: 60 },
    { name: 'Arr dur', type: 'GROOMING', price: 200000, durationMinutes: ['60'] },
    { name: 'Hex price', type: 'GROOMING', price: '0x64', durationMinutes: 60 },
    { name: 'Sci price', type: 'GROOMING', price: '1e5', durationMinutes: 60 },
    { name: 'Unsafe price', type: 'GROOMING', price: 1e25, durationMinutes: 60 },
    { name: 'Unsafe dur', type: 'GROOMING', price: 200000, durationMinutes: 1e20 },
    { name: 'Over max dur', type: 'GROOMING', price: 200000, durationMinutes: 1441 },
    { name: 'Over max price', type: 'GROOMING', price: 100_000_001, durationMinutes: 60 },
    { name: 'Over max cap', type: 'BOARDING', price: 200000, capacity: 10_001 },
  ]) {
    const res = await lan.call('POST', '/api/facility-owner/services', {
      facilityId: spa.id,
      ...badPayload,
    });
    assert.equal(res.status, 400, `Expected 400 for ${badPayload.name}`);
  }
});

test('UC13-B5 returns Vietnamese validation errors with zero English Zod leakage', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');
  const spaServices = await lan.call('GET', `/api/facility-owner/services?facilityId=${spa.id}`);
  const spaService = spaServices.body.data[0];

  const responses = [
    await lan.call('POST', '/api/facility-owner/services', { name: 'Thiếu cơ sở', type: 'GROOMING', price: 100000, durationMinutes: 30 }),
    await lan.call('POST', '/api/facility-owner/services', { facilityId: 123, name: 'Sai kiểu', type: 'GROOMING', price: 100000, durationMinutes: 30 }),
    await lan.call('POST', '/api/facility-owner/services', []),
    await lan.call('PUT', `/api/facility-owner/services/${spaService.id}`, {
      facilityId: '   ',
      name: spaService.name,
      type: spaService.type,
      price: 150000,
      durationMinutes: 60,
    }),
    await lan.call('POST', `/api/facility-owner/services/${spaService.id}/deactivate`, { facilityId: '   ' }),
    await lan.call('POST', `/api/facility-owner/services/${spaService.id}/deactivate`, []),
  ];

  for (const res of responses) {
    assert.equal(res.status, 400);
    const serialized = JSON.stringify(res.body.error);
    assert.ok(!/Required|Expected|String must/i.test(serialized), `Unexpected English Zod text: ${serialized}`);
  }
});

test('UC13-B10 rejects array or blank facilityId query parameters on GET /services', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');

  const dupQuery = await lan.call('GET', '/api/facility-owner/services?facilityId=a&facilityId=b');
  assert.equal(dupQuery.status, 400);
  assert.equal(dupQuery.body.error.fields.facilityId, 'Mã cơ sở không hợp lệ.');

  const blankQuery = await lan.call('GET', '/api/facility-owner/services?facilityId=%20');
  assert.equal(blankQuery.status, 400);
  assert.equal(blankQuery.body.error.fields.facilityId, 'Mã cơ sở không hợp lệ.');
});

test('UC13-B11 reports overlong name/description together with price and duration errors in one 400 response', async () => {
  const lan = new Client();
  await lan.login('lan.fo@example.com');
  const facilitiesRes = await lan.call('GET', '/api/facility-owner/facilities');
  const spa = facilitiesRes.body.data.find((f: any) => f.name === 'Happy Paws Pet Spa');

  const res = await lan.call('POST', '/api/facility-owner/services', {
    facilityId: spa.id,
    name: 'a'.repeat(121),
    description: 'b'.repeat(501),
    type: 'GROOMING',
    price: 0,
    durationMinutes: null,
  });
  assert.equal(res.status, 400);
  assert.ok(res.body.error.fields.name);
  assert.ok(res.body.error.fields.description);
  assert.ok(res.body.error.fields.price);
  assert.ok(res.body.error.fields.durationMinutes);
});
