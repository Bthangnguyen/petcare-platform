import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, test } from 'node:test';
import { createApp } from '../src/app';
import { openDatabase, type Db } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';
import { REVIEW_EDIT_WINDOW_MS, ReviewRatingService } from '../src/modules/review/review.service';
import { ReviewRepository } from '../src/modules/review/review.repository';
import { FacilityRepository } from '../src/modules/facility/facility.repository';
import { FacilityCatalogService } from '../src/modules/facility/facility.service';

let db: Db;
let now: number;
let base: string;
let completed: { id: string; facility_id: string };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
class Client {
  cookie = '';
  async call(method: string, path: string, body?: unknown) {
    const result = await fetch(base + path, { method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const cookie = result.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
    return { status: result.status, body: await result.json() as any };
  }
  async login(email = 'an.owner@example.com') {
    assert.equal((await this.call('POST', '/api/auth/login', { email, password: DEMO_PASSWORD })).status, 200);
    return this;
  }
}
beforeEach(async () => {
  now = Date.parse('2026-12-01T10:00:00+07:00');
  db = openDatabase(':memory:'); seedDemoData(db, new Date(now));
  completed = db.prepare("SELECT id, facility_id FROM bookings WHERE status='COMPLETED' LIMIT 1").get() as typeof completed;
  server = createApp(db, { now: () => new Date(now) }).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.on('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  db?.close();
});
const create = (client: Client, extra: Record<string, unknown> = {}) => client.call('POST', '/api/reviews', {
  bookingId: completed.id, rating: 5, comment: '  Chăm sóc rất tốt!  ', ...extra,
});
// Exercise the port independently of the composition-root patch owned by Thắng.
const catalogWithRatings = () => new FacilityCatalogService(new FacilityRepository(db), new ReviewRatingService(new ReviewRepository(db)));

test('UC20 publishes one review, updates both catalog views and supports rating sorting', async () => {
  const owner = await new Client().login();
  const created = await create(owner, { authorId: 'forged', facilityId: 'forged', status: 'HIDDEN' });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.comment, 'Chăm sóc rất tốt!');
  assert.equal(created.body.data.status, 'PUBLISHED');
  assert.equal(created.body.data.facilityId, completed.facility_id);
  assert.notEqual(created.body.data.authorId, 'forged');
  assert.equal((await create(owner)).body.error.code, 'REVIEW_EXISTS');
  const visitor = new Client();
  const published = await visitor.call('GET', `/api/reviews/facility/${completed.facility_id}`);
  assert.equal(published.status, 200); assert.equal(published.body.data.average, 5); assert.equal(published.body.data.count, 1);
  assert.equal(published.body.data.items[0].bookingId, undefined);
  assert.equal(published.body.data.items[0].authorId, undefined);
  const catalog = catalogWithRatings();
  const detail = catalog.getFacilityDetail(completed.facility_id);
  assert.equal(detail.ratingAverage, 5); assert.equal(detail.ratingCount, 1);
  const search = catalog.searchFacilities({ sort: 'ratingDesc' });
  assert.equal(search[0]!.id, completed.facility_id);
  assert.equal(search[0]!.averageRating, 5);
  assert.equal((await visitor.call('GET', '/api/facilities?sort=ratingDesc')).status, 200);
});

test('UC20 rejects visitors, other roles, another owner and every incomplete booking status', async () => {
  assert.equal((await create(new Client())).status, 401);
  assert.equal((await new Client().call('GET', '/api/reviews/mine')).status, 401);
  for (const email of ['lan.fo@example.com', 'admin@example.com', 'hang.staff@example.com']) {
    const client = await new Client().login(email);
    assert.equal((await create(client)).status, 403);
    assert.equal((await client.call('GET', '/api/reviews/mine')).status, 403);
    assert.equal((await client.call('PUT', '/api/reviews/unknown', { rating: 4 })).status, 403);
  }
  assert.equal((await create(await new Client().login('binh.owner@example.com'))).status, 404);
  const owner = await new Client().login();
  for (const status of ['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'CANCELLED', 'NO_SHOW']) {
    db.prepare('UPDATE bookings SET status=? WHERE id=?').run(status, completed.id);
    const result = await create(owner);
    assert.equal(result.status, 409, status); assert.equal(result.body.error.code, 'BOOKING_NOT_COMPLETED');
  }
  assert.equal((await create(owner, { bookingId: 'missing' })).status, 404);
});

test('UC20 validates rating, text and booking fields before writing', async () => {
  const owner = await new Client().login();
  for (const rating of [0, 6, 2.5, '5', null]) assert.equal((await create(owner, { rating })).status, 400);
  for (const comment of ['x'.repeat(2001), 123, null]) assert.equal((await create(owner, { comment })).status, 400);
  assert.equal((await create(owner, { bookingId: '' })).status, 400);
  assert.equal((await owner.call('POST', '/api/reviews', {})).status, 400);
  assert.equal((await create(owner, { comment: '' })).status, 201);
});

test('UC20 hides banned words, excludes them from averages, and allows a clean edit to publish', async () => {
  const owner = await new Client().login();
  const result = await create(owner, { comment: 'Dịch vụ VCL!', rating: 1 });
  assert.equal(result.status, 201); assert.equal(result.body.data.status, 'HIDDEN');
  assert.match(result.body.data.message, /chờ kiểm duyệt/);
  const publicPath = `/api/reviews/facility/${completed.facility_id}`;
  const hidden = (await new Client().call('GET', publicPath)).body.data;
  assert.equal(hidden.count, 0); assert.equal(hidden.average, null); assert.equal(hidden.items.length, 0);
  assert.ok((await owner.call('GET', '/api/reviews/mine')).body.data.some((review: any) => review.id === result.body.data.id && review.status === 'HIDDEN'));
  const edit = `/api/reviews/${result.body.data.id}`;
  assert.equal((await owner.call('PUT', edit, { rating: 4, comment: 'Dịch vụ tốt.' })).body.data.status, 'PUBLISHED');
  assert.equal((await new Client().call('GET', publicPath)).body.data.average, 4);
  assert.equal((await owner.call('PUT', edit, { rating: 2, comment: 'ĐÉO tốt' })).body.data.status, 'HIDDEN');
  assert.equal((await new Client().call('GET', publicPath)).body.data.count, 0);
  assert.equal((await create(owner)).body.error.code, 'REVIEW_EXISTS');
});

test('UC20 edit window uses creation time, accepts exactly seven days, and enforces ownership', async () => {
  let owner = await new Client().login();
  const created = (await create(owner)).body.data;
  const path = `/api/reviews/${created.id}`;
  const other = await new Client().login('binh.owner@example.com');
  assert.equal((await other.call('PUT', path, { rating: 3 })).status, 403);
  assert.equal((await owner.call('PUT', '/api/reviews/missing', { rating: 3 })).status, 404);
  assert.equal((await owner.call('PUT', path, { rating: 9 })).status, 400);
  now += REVIEW_EDIT_WINDOW_MS;
  owner = await new Client().login();
  const atBoundary = await owner.call('PUT', path, { rating: 3, comment: 'Cập nhật' });
  assert.equal(atBoundary.status, 200); assert.equal(atBoundary.body.data.createdAt, created.createdAt);
  now += 1;
  const expired = await owner.call('PUT', path, { rating: 1, comment: 'Quá hạn' });
  assert.equal(expired.status, 409); assert.equal(expired.body.error.code, 'REVIEW_EDIT_EXPIRED');
  assert.equal((await owner.call('GET', '/api/reviews/mine')).body.data.find((item: any) => item.id === created.id).canEdit, false);
});

test('UC20 seed keeps the demo completed booking available and public reads reject unavailable facilities', async () => {
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM reviews WHERE booking_id=?').get(completed.id) as { n: number }).n, 0);
  const visitor = new Client();
  const pending = db.prepare("SELECT id FROM facilities WHERE status='PENDING_APPROVAL' LIMIT 1").get() as { id: string };
  assert.equal((await visitor.call('GET', `/api/reviews/facility/${pending.id}`)).status, 404);
  assert.equal((await visitor.call('GET', '/api/reviews/facility/missing')).status, 404);
  const clinic = catalogWithRatings().searchFacilities({ sort: 'ratingDesc' }).find(item => item.name.includes('24'))!;
  assert.equal(clinic.ratingAverage, 4.5); assert.equal(clinic.ratingCount, 2);
});
