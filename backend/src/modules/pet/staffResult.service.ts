import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AppDeps } from '../../common/deps';
import { badRequest, conflict } from '../../common/errors';
import { localDate } from '../../common/time';
import { StaffResultRepository, type StaffResult } from './staffResult.repository';

export const staffResultSchema = z.object({
  findings: z.string().trim().max(2000).default(''),
  notes: z.string().trim().max(2000).default(''),
  recommendations: z.string().trim().max(2000).default(''),
  saveDraft: z.boolean().default(false),
}).strict();

type ResultInput = z.infer<typeof staffResultSchema>;

export class StaffResultService {
  private readonly records: StaffResultRepository;

  constructor(private readonly deps: AppDeps) {
    this.records = new StaffResultRepository(deps.db);
  }

  list(actorId: string) {
    const today = localDate(this.deps.clock.now());
    return this.deps.bookings.staffResultBookings(this.deps.db, actorId)
      .filter((b) => (b.date >= today && !['CANCELLED', 'NO_SHOW'].includes(b.status))
        || ['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(b.status));
  }

  detail(actorId: string, bookingId: string) {
    const booking = this.deps.bookings.staffResultBookings(this.deps.db, actorId, bookingId)[0]!;
    const pet = this.deps.pets.getPet(booking.ownerId, booking.pet.id);
    return { booking, pet, history: this.records.history(pet.pet.id), result: this.records.find(bookingId) ?? null };
  }

  save(actorId: string, bookingId: string, input: ResultInput): StaffResult {
    return this.deps.db.transaction(() => {
      const { booking } = this.detail(actorId, bookingId);
      if (!['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status)) {
        throw conflict('INVALID_BOOKING_STATUS', 'Chỉ ghi kết quả cho lịch đã tiếp nhận, đang phục vụ hoặc đã hoàn thành.');
      }
      const existing = this.records.find(bookingId);
      if (existing?.status === 'SUBMITTED') throw conflict('RESULT_SUBMITTED', 'Lịch hẹn đã có kết quả được gửi.');
      if (!input.saveDraft && !input.findings) throw badRequest('Vui lòng nhập kết quả.', { findings: 'Vui lòng nhập kết quả.' });

      const now = this.deps.clock.now().toISOString();
      const result: StaffResult = {
        id: existing?.id ?? randomUUID(), bookingId, petId: booking.pet.id, facilityId: booking.facility.id,
        staffId: booking.actorStaffId, serviceName: booking.service.name, serviceDate: booking.date,
        findings: input.findings, notes: input.notes, recommendations: input.recommendations,
        status: input.saveDraft ? 'DRAFT' : 'SUBMITTED', version: 1, createdAt: existing?.createdAt ?? now, updatedAt: now,
      };
      this.records.save(result);
      if (result.status === 'SUBMITTED') {
        this.deps.bookings.staffResultBookings(this.deps.db, actorId, bookingId, true);
        this.deps.notifications.notify(booking.ownerId, 'RESULT_ADDED', 'Đã có kết quả dịch vụ',
          `Kết quả dịch vụ ${booking.service.name} của ${booking.pet.name} đã có trong hồ sơ.`,
          { type: 'PET', id: booking.pet.id });
      }
      return result;
    }).immediate();
  }
}
