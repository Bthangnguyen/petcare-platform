import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app';
import { openDatabase } from '../src/db/database';
import { DEMO_PASSWORD, seedDemoData } from '../src/db/seed';

/**
 * Composition root (Thắng): app.ts gives the catalog the ratings of UC20, so the search (UC06) and the facility page
 * show the average of the published reviews and can be sorted by it. uc20.test.ts checks the port with its own catalog;
 * this test goes through createApp.
 */
test('the search and the facility page use the published reviews of UC20', async () => {
  const now = new Date('2026-12-01T10:00:00+07:00');
  const db = openDatabase(':memory:');
  seedDemoData(db, now);
  const server = createApp(db, { now: () => now }).listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    let cookie = '';
    async function call(method: string, path: string, body?: unknown) {
      const response = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return { status: response.status, body: await response.json() as any };
    }
    type Summary = { id: string; name: string; averageRating: number | null; ratingCount: number };
    const search = async (sort = 'ratingDesc') => (await call('GET', `/facilities?sort=${sort}`)).body.data as Summary[];

    // Demo data of UC20: two reviews of Pet Care 24 (5 and 4), one of Bubble Pet Grooming (4), none of the others.
    let rated = await search();
    assert.deepEqual(rated.slice(0, 2).map((f) => [f.name, f.averageRating, f.ratingCount]), [
      ['Phòng khám thú y Pet Care 24', 4.5, 2],
      ['Bubble Pet Grooming', 4, 1],
    ]);
    const spa = rated.find((f) => f.name === 'Happy Paws Pet Spa')!;
    assert.deepEqual([spa.averageRating, spa.ratingCount], [null, 0]);

    // A new published review moves Happy Paws to the top and is shown on its page.
    assert.equal((await call('POST', '/auth/login', { email: 'an.owner@example.com', password: DEMO_PASSWORD })).status, 200);
    const completed = db.prepare(`SELECT b.id FROM bookings b LEFT JOIN reviews r ON r.booking_id = b.id
      WHERE b.status = 'COMPLETED' AND b.facility_id = ? AND r.id IS NULL LIMIT 1`).get(spa.id) as { id: string };
    const created = await call('POST', '/reviews', { bookingId: completed.id, rating: 5, comment: 'Tắm sạch, nhân viên nhẹ nhàng.' });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.status, 'PUBLISHED');

    rated = await search();
    assert.deepEqual([rated[0]!.name, rated[0]!.averageRating, rated[0]!.ratingCount], ['Happy Paws Pet Spa', 5, 1]);
    const detail = (await call('GET', `/facilities/${spa.id}`)).body.data;
    assert.deepEqual([detail.averageRating, detail.ratingCount], [5, 1]);

    // A hidden review (banned word) is not counted.
    const clinic = rated.find((f) => f.name === 'Phòng khám thú y Pet Care 24')!;
    db.prepare(`UPDATE reviews SET status = 'HIDDEN' WHERE facility_id = ? AND rating = 4`).run(clinic.id);
    const afterHide = (await search()).find((f) => f.id === clinic.id)!;
    assert.deepEqual([afterHide.averageRating, afterHide.ratingCount], [5, 1]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    db.close();
  }
});
