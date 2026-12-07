import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AppDeps } from '../../common/deps';
import { badRequest, conflict, forbidden } from '../../common/errors';
import { localDate } from '../../common/time';
import { vaccinationSchema, weightSchema } from './pet.service';
import { StaffResultRepository, type DraftHealth, type StaffResult } from './staffResult.repository';

export const staffResultSchema = z.object({
  findings: z.string().trim().max(2000).default(''),
  notes: z.string().trim().max(2000).default(''),
  recommendations: z.string().trim().max(2000).default(''),
  saveDraft: z.boolean().default(false),
  weightKg: weightSchema.shape.weightKg.optional(),
  vaccine: z.object({
    name: vaccinationSchema.shape.vaccineName,
    date: vaccinationSchema.shape.injectionDate,
    nextDueDate: vaccinationSchema.shape.revaccinationDate,
  }).strict().optional(),
  confirmWeight: z.boolean().default(false),
  confirmNoDueDate: z.boolean().default(false),
  expectedVersion: z.number().int().positive().optional(),
  draftHealth: z.object({
    weightKg: weightSchema.shape.weightKg.nullable(),
    vaccineName: z.string().max(80),
    vaccineDate: z.string().max(10),
    vaccineNextDueDate: z.string().max(10),
  }).strict().optional(),
}).strict();

type ResultInput = z.infer<typeof staffResultSchema>;
const correctionWindowMs = 24 * 60 * 60 * 1000;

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
    const result = this.records.find(bookingId) ?? null;
    const canCorrect = result?.status === 'SUBMITTED' && result.staffId === booking.actorStaffId
      && this.deps.clock.now().getTime() - Date.parse(this.records.firstSubmittedAt(result)) <= correctionWindowMs;
    const history = this.records.history(pet.pet.id).map((record) => ({
      ...record, facilityName: this.deps.catalog.getFacility(record.facilityId)?.name,
    }));
    return { booking, pet, history, result, canCorrect };
  }

  save(actorId: string, bookingId: string, input: ResultInput): StaffResult {
    return this.deps.db.transaction(() => {
      const { booking, pet, result: existing, canCorrect } = this.detail(actorId, bookingId);
      if (!['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status)) {
        throw conflict('INVALID_BOOKING_STATUS', 'Chỉ ghi kết quả cho lịch đã tiếp nhận, đang phục vụ hoặc đã hoàn thành.');
      }
      if (!input.saveDraft && !input.findings) throw badRequest('Vui lòng nhập kết quả.', { findings: 'Vui lòng nhập kết quả.' });

      const now = this.deps.clock.now();
      if (input.draftHealth && !input.saveDraft) {
        throw badRequest('Dữ liệu nháp chỉ được gửi khi lưu nháp. Hãy kiểm tra thông tin trước khi gửi kết quả.');
      }
      if (existing?.status === 'SUBMITTED') {
        if (input.expectedVersion === undefined || input.saveDraft) {
          throw conflict('RESULT_SUBMITTED', 'Lịch hẹn đã có kết quả được gửi.');
        }
        if (existing.staffId !== booking.actorStaffId) throw forbidden('Chỉ nhân viên đã gửi kết quả mới được chỉnh sửa.');
        if (!canCorrect) throw conflict('CORRECTION_EXPIRED', 'Đã quá 24 giờ kể từ lần gửi kết quả đầu tiên.');
        if (input.expectedVersion !== existing.version) throw conflict('RESULT_VERSION_CHANGED', 'Kết quả đã thay đổi. Hãy tải lại trang trước khi sửa.');
        if (input.weightKg !== undefined || input.vaccine) {
          throw badRequest('Chỉnh sửa kết quả chỉ áp dụng cho nội dung, ghi chú và khuyến nghị.');
        }
        const updated = { ...existing, findings: input.findings, notes: input.notes,
          recommendations: input.recommendations, version: existing.version + 1, updatedAt: now.toISOString() };
        this.records.archiveVersion(existing);
        this.records.save(updated);
        return updated;
      }
      if (input.expectedVersion !== undefined) throw conflict('RESULT_VERSION_CHANGED', 'Kết quả đã thay đổi. Hãy tải lại trang.');
      const fields: Record<string, string> = {};
      const previousWeight = pet.weights[pet.weights.length - 1]?.weightKg;
      if (!input.saveDraft && input.weightKg !== undefined && previousWeight && !input.confirmWeight
          && Math.abs(input.weightKg - previousWeight) * 10 > previousWeight * 3) {
        fields.confirmWeight = 'Cân nặng chênh hơn 30% so với lần trước. Vui lòng xác nhận.';
      }
      if (!input.saveDraft && input.vaccine && !input.vaccine.nextDueDate && !input.confirmNoDueDate) {
        fields.confirmNoDueDate = 'Hãy nhập ngày tiêm nhắc hoặc xác nhận không cần ngày tiêm nhắc.';
      }
      if (Object.keys(fields).length) throw badRequest('Vui lòng xác nhận thông tin trước khi gửi.', fields);

      const at = now.toISOString();
      const result: StaffResult = {
        id: existing?.id ?? randomUUID(), bookingId, petId: booking.pet.id, facilityId: booking.facility.id,
        staffId: booking.actorStaffId, serviceName: booking.service.name, serviceDate: booking.date,
        findings: input.findings, notes: input.notes, recommendations: input.recommendations,
        status: input.saveDraft ? 'DRAFT' : 'SUBMITTED', version: 1, createdAt: existing?.createdAt ?? at, updatedAt: at,
      };
      this.records.save(result);
      if (result.status === 'DRAFT') {
        const draftHealth: DraftHealth = input.draftHealth ?? {
          weightKg: input.weightKg ?? null, vaccineName: input.vaccine?.name ?? '',
          vaccineDate: input.vaccine?.date ?? '', vaccineNextDueDate: input.vaccine?.nextDueDate ?? '',
        };
        this.records.saveDraftHealth(result.id, draftHealth);
        return { ...result, draftHealth };
      }
      if (result.status === 'SUBMITTED') {
        if (input.weightKg !== undefined) {
          this.deps.pets.addWeightRecord(booking.ownerId, booking.pet.id, input.weightKg, localDate(now));
        }
        if (input.vaccine) {
          const vaccine = input.vaccine;
          this.deps.pets.addVaccinationRecord(booking.ownerId, booking.pet.id, {
            vaccineName: vaccine.name, injectionDate: vaccine.date, revaccinationDate: vaccine.nextDueDate,
          }, 'SERVICE_RESULT');
          if (vaccine.nextDueDate) {
            this.deps.reminders.createReminder({ petId: booking.pet.id, ownerId: booking.ownerId, careType: 'VACCINATION',
              dueDate: vaccine.nextDueDate, title: `Tiêm nhắc ${vaccine.name}`, source: 'SERVICE_RESULT' });
          }
        }
        this.deps.bookings.staffResultBookings(this.deps.db, actorId, bookingId, true);
        this.deps.notifications.notify(booking.ownerId, 'RESULT_ADDED', 'Đã có kết quả dịch vụ',
          `Kết quả dịch vụ ${booking.service.name} của ${booking.pet.name} đã có trong hồ sơ.`,
          { type: 'PET', id: booking.pet.id });
        this.records.clearDraftHealth(result.id);
      }
      return result;
    }).immediate();
  }
}
