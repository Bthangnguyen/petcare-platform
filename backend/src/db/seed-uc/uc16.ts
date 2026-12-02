import type { SeedHook } from './context';
import { fromLocal, localDate } from '../../common/time';

/** UC16 Record service result: a booking of a staff member that is ready for a result, and one sample health record. Owner: Quỳnh. Add INSERT statements for your tables here; the hook runs at the end of seedDemoData. */
export const seedUc16: SeedHook = (db, ctx) => {
  const date = localDate(ctx.now);
  db.prepare(`INSERT INTO bookings (id, owner_id, pet_id, facility_id, service_id, staff_id,
    start_at, end_at, status, price, created_at)
    VALUES ('uc16-demo-booking', ?, ?, ?, ?, ?, ?, ?, 'CHECKED_IN', 150000, ?)`)
    .run(ctx.users['an.owner@example.com'], ctx.ids.milo, ctx.ids.spa, ctx.ids.spa2, ctx.ids.hang,
      fromLocal(date, '07:00').toISOString(), fromLocal(date, '08:00').toISOString(), ctx.createdAt);
};
