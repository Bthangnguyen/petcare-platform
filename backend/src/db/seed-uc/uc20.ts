import type { SeedHook } from './context';

/** UC20 Reviews: sample reviews of the completed bookings. Owner: Quân. Add INSERT statements for your tables here; the hook runs at the end of seedDemoData. */
export const seedUc20: SeedHook = (db, ctx) => {
  const insert = db.prepare(`INSERT INTO reviews (id, booking_id, author_id, facility_id, rating, comment, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'PUBLISHED', ?, ?)`);
  // Keep ids.bSpaCompleted unreviewed for the live demo.
  for (const [key, facilityId, rating, comment] of [
    ['clinic-1', ctx.ids.clinic, 5, 'Bác sĩ tư vấn kỹ và chăm sóc tận tình.'],
    ['clinic-2', ctx.ids.clinic, 4, 'Dịch vụ tốt, cơ sở sạch sẽ.'],
    ['bubble-1', ctx.ids.bubble, 4, 'Nhân viên thân thiện.'],
  ] as const) {
    insert.run(`uc20-${key}`, `uc20-demo-booking-${key}`, ctx.users['an.owner@example.com'], facilityId, rating, comment, ctx.createdAt, ctx.createdAt);
  }
};
