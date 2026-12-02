import crypto from 'node:crypto';
import type { SeedHook } from './context';

/** UC13 Manage services: sample deactivated service and service on a pending facility. Owner: Trường. */
export const seedUc13: SeedHook = (db, ctx) => {
  const insert = db.prepare(
    `INSERT INTO services (id, facility_id, name, type, duration_minutes, price, capacity, description, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  if (ctx.ids.spa) {
    insert.run(
      crypto.randomUUID(),
      ctx.ids.spa,
      'Tắm thảo dược theo mùa',
      'GROOMING',
      60,
      220000,
      null,
      'Gói dịch vụ tạm ngưng phục vụ.',
      0,
    );
  }
  if (ctx.ids.pending) {
    insert.run(
      crypto.randomUUID(),
      ctx.ids.pending,
      'Tắm cắt cơ bản',
      'GROOMING',
      60,
      180000,
      null,
      'Dịch vụ cấu hình sẵn trong khi cơ sở chờ duyệt.',
      1,
    );
  }
};
