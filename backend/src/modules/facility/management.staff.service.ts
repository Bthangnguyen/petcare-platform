import crypto from 'node:crypto';
import { z } from 'zod';
import type { AppDeps } from '../../common/deps';
import { badRequest, conflict, forbidden, notFound } from '../../common/errors';
import { addDays, fromLocal, isTime, localDate, toMinutes, weekdayOf } from '../../common/time';
import type { Facility, Service, Shift, StaffMember } from './facility.repository';
import { StaffManagementRepository } from './management.staff.repository';

export const createStaffSchema = z.object({
  facilityId: z
    .string({ required_error: 'Vui lòng chọn cơ sở.', invalid_type_error: 'Cơ sở không hợp lệ.' })
    .trim()
    .min(1, 'Vui lòng chọn cơ sở.'),
  name: z
    .string({ required_error: 'Vui lòng nhập tên nhân viên.', invalid_type_error: 'Tên nhân viên không hợp lệ.' })
    .trim()
    .min(1, 'Vui lòng nhập tên nhân viên.')
    .max(100, 'Tên nhân viên tối đa 100 ký tự.'),
  email: z
    .string({ required_error: 'Vui lòng nhập e-mail.', invalid_type_error: 'E-mail không hợp lệ.' })
    .trim()
    .min(1, 'Vui lòng nhập e-mail.')
    .email('E-mail không đúng định dạng.')
    .max(120, 'E-mail tối đa 120 ký tự.'),
  phone: z
    .string({ required_error: 'Vui lòng nhập số điện thoại.', invalid_type_error: 'Số điện thoại không hợp lệ.' })
    .trim()
    .min(1, 'Vui lòng nhập số điện thoại.')
    .regex(/^(0|\+84)\d{9,10}$/, 'Số điện thoại không hợp lệ.'),
  position: z.enum(['GROOMER', 'VETERINARIAN'], {
    errorMap: () => ({ message: 'Vị trí phải là GROOMER hoặc VETERINARIAN.' }),
  }),
  serviceIds: z
    .array(
      z.string({ invalid_type_error: 'Mã dịch vụ không hợp lệ.' }).trim().min(1, 'Mã dịch vụ không hợp lệ.'),
      { invalid_type_error: 'Danh sách dịch vụ không hợp lệ.' },
    )
    .optional()
    .default([]),
});

export const createShiftSchema = z.object({
  weekday: z.preprocess(
    (v) => {
      if (typeof v === 'number') return v;
      if (typeof v === 'string' && /^[0-6]$/.test(v.trim())) return Number(v.trim());
      return Number.NaN;
    },
    z
      .number({ invalid_type_error: 'Thứ phải là số nguyên từ 0 đến 6.' })
      .int('Thứ phải là số nguyên từ 0 đến 6.')
      .min(0, 'Thứ phải từ 0 đến 6.')
      .max(6, 'Thứ phải từ 0 đến 6.'),
  ),
  startTime: z
    .string({ required_error: 'Vui lòng chọn giờ bắt đầu.', invalid_type_error: 'Giờ bắt đầu không hợp lệ (HH:mm).' })
    .trim()
    .min(1, 'Vui lòng chọn giờ bắt đầu.')
    .refine(isTime, 'Giờ bắt đầu không hợp lệ (HH:mm).'),
  endTime: z
    .string({ required_error: 'Vui lòng chọn giờ kết thúc.', invalid_type_error: 'Giờ kết thúc không hợp lệ (HH:mm).' })
    .trim()
    .min(1, 'Vui lòng chọn giờ kết thúc.')
    .refine(isTime, 'Giờ kết thúc không hợp lệ (HH:mm).'),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export interface StaffDetailView extends StaffMember {
  email: string | null;
  phone: string | null;
  services: { id: string; name: string; type: Service['type'] }[];
  shifts: Shift[];
}

const LIVE_BOOKING_STATUSES = new Set(['CHECKED_IN', 'IN_PROGRESS']);

/** Business rules for UC14 (staff members, weekly shifts and staff accounts). */
export class StaffManagementService {
  constructor(
    private readonly repo: StaffManagementRepository,
    private readonly deps: AppDeps,
  ) {}

  private requireOwnedFacility(actorId: string, facilityId: string): Facility {
    const facility = this.repo.findFacilityById(facilityId);
    if (!facility) throw notFound('Không tìm thấy cơ sở.');
    if (facility.ownerId !== actorId) throw forbidden('Bạn không có quyền quản lý cơ sở này.');
    return facility;
  }

  private toDetail(member: StaffMember): StaffDetailView {
    let email: string | null = null;
    let phone: string | null = null;
    if (member.userId) {
      try {
        const account = this.deps.identity.getPublicUserById(member.userId);
        email = account.email;
        phone = account.phone;
      } catch {
        // Account might not exist if removed outside this flow.
      }
    }
    const services = this.repo.findServicesOfStaff(member.id).map((s) => ({ id: s.id, name: s.name, type: s.type }));
    const shifts = this.repo.findShiftsByStaff(member.id);
    return { ...member, email, phone, services, shifts };
  }

  private getBlockingBookingsForStaff(actorId: string, facilityId: string, staffId: string) {
    const nowMs = this.deps.clock.now().getTime();
    return this.deps.bookings
      .listFacilityBookings(actorId, { facilityId, staffId })
      .filter((b) => LIVE_BOOKING_STATUSES.has(b.status) || (b.status === 'CONFIRMED' && Date.parse(b.endAt) > nowMs));
  }

  private bookingOverlapsShift(startAt: string, endAt: string, shift: Shift): boolean {
    const startMs = Date.parse(startAt);
    const endMs = Date.parse(endAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs >= endMs) return false;

    const firstDate = localDate(new Date(startMs));
    const lastDate = localDate(new Date(endMs - 1));
    for (let d = firstDate, days = 0; d <= lastDate && days <= 7; d = addDays(d, 1), days += 1) {
      if (weekdayOf(d) !== shift.weekday) continue;
      const shiftStartMs = fromLocal(d, shift.startTime).getTime();
      const shiftEndMs = fromLocal(d, shift.endTime).getTime();
      if (startMs < shiftEndMs && shiftStartMs < endMs) return true;
    }
    return false;
  }

  listOwnerFacilities(actorId: string): Facility[] {
    return this.repo.findFacilitiesByOwner(actorId);
  }

  listFacilityOptions(actorId: string, facilityId: string): { services: Service[] } {
    if (!facilityId) throw badRequest('Vui lòng chọn cơ sở.', { facilityId: 'Vui lòng chọn cơ sở.' });
    this.requireOwnedFacility(actorId, facilityId);
    return { services: this.repo.findServicesByFacility(facilityId) };
  }

  listStaff(actorId: string, facilityId?: string): StaffDetailView[] {
    if (facilityId) {
      this.requireOwnedFacility(actorId, facilityId);
      return this.repo.findStaffByFacility(facilityId).map((m) => this.toDetail(m));
    }
    return this.repo.findStaffByOwner(actorId).map((m) => this.toDetail(m));
  }

  createStaff(actorId: string, input: CreateStaffInput): StaffDetailView {
    const uniqueServiceIds = [...new Set(input.serviceIds)];
    const tempPassword = `Staff${crypto.randomBytes(6).toString('base64url')}1`;

    return this.repo.inTransaction(() => {
      const facility = this.requireOwnedFacility(actorId, input.facilityId);
      if (uniqueServiceIds.length > 0) {
        const facilityServices = new Set(this.repo.findServicesByFacility(facility.id).map((s) => s.id));
        const invalid = uniqueServiceIds.find((sid) => !facilityServices.has(sid));
        if (invalid) {
          throw badRequest('Dịch vụ được chọn không thuộc cơ sở này.', { serviceIds: 'Có dịch vụ không thuộc cơ sở này.' });
        }
      }

      const account = this.deps.identity.createStaffAccount({
        fullName: input.name,
        email: input.email,
        phone: input.phone,
        password: tempPassword,
      });

      const created: StaffMember = {
        id: crypto.randomUUID(),
        facilityId: facility.id,
        userId: account.id,
        name: input.name,
        position: input.position,
      };
      this.repo.insertStaff(created, uniqueServiceIds);

      this.deps.mailer.send(
        account.email,
        `Tài khoản nhân viên tại ${facility.name}`,
        `Chào ${created.name},\n\nChủ cơ sở ${facility.name} đã tạo tài khoản nhân viên cho bạn.\nE-mail đăng nhập: ${account.email}\nMật khẩu tạm: ${tempPassword}\n\nVui lòng đăng nhập và bảo mật thông tin tài khoản.`,
      );
      return this.toDetail(created);
    });
  }

  deleteStaff(actorId: string, staffId: string): { deleted: boolean; id: string } {
    return this.repo.inTransaction(() => {
      const member = this.repo.findStaffById(staffId);
      if (!member) throw notFound('Không tìm thấy nhân viên.');
      this.requireOwnedFacility(actorId, member.facilityId);

      const blockingBookings = this.getBlockingBookingsForStaff(actorId, member.facilityId, member.id);
      if (blockingBookings.length > 0) {
        throw conflict(
          'STAFF_HAS_FUTURE_BOOKINGS',
          `Không thể xóa nhân viên vì còn ${blockingBookings.length} lịch hẹn đang diễn ra hoặc sắp tới. Vui lòng đổi nhân viên cho các lịch hẹn đó tại màn hình Lịch hẹn của cơ sở (UC11) trước khi xóa.`,
          { futureBookingCount: blockingBookings.length },
        );
      }

      this.repo.deleteStaff(member.id);
      return { deleted: true, id: member.id };
    });
  }

  addShift(actorId: string, staffId: string, input: CreateShiftInput): Shift {
    const startMin = toMinutes(input.startTime);
    const endMin = toMinutes(input.endTime);

    return this.repo.inTransaction(() => {
      const member = this.repo.findStaffById(staffId);
      if (!member) throw notFound('Không tìm thấy nhân viên.');
      this.requireOwnedFacility(actorId, member.facilityId);

      if (startMin >= endMin) {
        throw badRequest('Giờ kết thúc phải sau giờ bắt đầu.', { endTime: 'Giờ kết thúc phải sau giờ bắt đầu.' });
      }

      const existingShifts = this.repo.findShiftsByStaffAndWeekday(member.id, input.weekday);
      const overlapping = existingShifts.find((sh) => startMin < toMinutes(sh.endTime) && toMinutes(sh.startTime) < endMin);
      if (overlapping) {
        throw conflict(
          'SHIFT_OVERLAP',
          `Ca làm bị chồng với ca hiện có (${overlapping.startTime} - ${overlapping.endTime}).`,
          { conflictingShift: overlapping },
        );
      }

      const created: Shift = {
        id: crypto.randomUUID(),
        staffId: member.id,
        weekday: input.weekday,
        startTime: input.startTime,
        endTime: input.endTime,
      };
      this.repo.insertShift(created);
      return created;
    });
  }

  deleteShift(actorId: string, shiftId: string): { deleted: boolean; id: string } {
    return this.repo.inTransaction(() => {
      const shift = this.repo.findShiftById(shiftId);
      if (!shift) throw notFound('Không tìm thấy ca làm việc.');
      const member = this.repo.findStaffById(shift.staffId);
      if (!member) throw notFound('Không tìm thấy nhân viên.');
      this.requireOwnedFacility(actorId, member.facilityId);

      const blockingBookings = this.getBlockingBookingsForStaff(actorId, member.facilityId, member.id).filter((b) =>
        this.bookingOverlapsShift(b.startAt, b.endAt, shift),
      );
      if (blockingBookings.length > 0) {
        throw conflict(
          'SHIFT_HAS_FUTURE_BOOKINGS',
          `Không thể xóa ca làm vì còn ${blockingBookings.length} lịch hẹn đang diễn ra hoặc sắp tới trong khung giờ này. Vui lòng đổi nhân viên cho các lịch hẹn đó tại màn hình Lịch hẹn của cơ sở (UC11) trước khi xóa.`,
          { futureBookingCount: blockingBookings.length },
        );
      }

      this.repo.deleteShift(shift.id);
      return { deleted: true, id: shift.id };
    });
  }
}
