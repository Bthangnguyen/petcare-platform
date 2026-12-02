import crypto from 'node:crypto';
import { z } from 'zod';
import { badRequest, forbidden, notFound } from '../../common/errors';
import type { Facility, Service, ServiceType } from './facility.repository';
import { FacilityManagementRepository } from './management.repository';

const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_PRICE = 100_000_000;
const MAX_DURATION_MINUTES = 1440;
const MAX_CAPACITY = 10_000;

const toOptionalNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

const requiredFacilityIdSchema = z
  .string({ required_error: 'Vui lòng chọn cơ sở.', invalid_type_error: 'Mã cơ sở không hợp lệ.' })
  .trim()
  .min(1, 'Vui lòng chọn cơ sở.');

const optionalFacilityIdSchema = z
  .string({ invalid_type_error: 'Mã cơ sở không hợp lệ.' })
  .trim()
  .min(1, 'Mã cơ sở không hợp lệ.')
  .optional();

const serviceFieldsShape = {
  name: z
    .string({ invalid_type_error: 'Tên dịch vụ không hợp lệ.' })
    .trim()
    .optional()
    .default(''),
  type: z.enum(['GROOMING', 'VETERINARY', 'BOARDING'], {
    errorMap: () => ({ message: 'Loại dịch vụ phải là GROOMING, VETERINARY hoặc BOARDING.' }),
  }),
  durationMinutes: z.preprocess(toOptionalNumber, z.number().nullable()).optional().default(null),
  price: z.preprocess(toOptionalNumber, z.number().nullable()).optional().default(null),
  capacity: z.preprocess(toOptionalNumber, z.number().nullable()).optional().default(null),
  description: z
    .string({ invalid_type_error: 'Mô tả dịch vụ không hợp lệ.' })
    .trim()
    .optional()
    .default(''),
};

const objectSchemaMessages = {
  required_error: 'Dữ liệu gửi lên không hợp lệ.',
  invalid_type_error: 'Dữ liệu gửi lên không hợp lệ.',
};

export const createServiceSchema = z.object(
  {
    ...serviceFieldsShape,
    facilityId: requiredFacilityIdSchema,
  },
  objectSchemaMessages,
);

export const updateServiceSchema = z.object(
  {
    ...serviceFieldsShape,
    facilityId: optionalFacilityIdSchema,
  },
  objectSchemaMessages,
);

export const deactivateServiceSchema = z.object(
  {
    facilityId: optionalFacilityIdSchema,
  },
  objectSchemaMessages,
);

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

/** Business rules for UC13 (manage services and prices of owned facilities). */
export class FacilityManagementService {
  constructor(private readonly repo: FacilityManagementRepository) {}

  private requireOwnedFacility(actorId: string, facilityId: string): Facility {
    const facility = this.repo.findFacilityById(facilityId);
    if (!facility) throw notFound('Không tìm thấy cơ sở.');
    if (facility.ownerId !== actorId) throw forbidden('Bạn không có quyền quản lý cơ sở này.');
    return facility;
  }

  private validateServiceBusinessRules(
    facilityId: string,
    input: { name: string; type: ServiceType; durationMinutes?: number | null; price: number | null; capacity?: number | null; description: string },
    excludeServiceId?: string,
  ): { name: string; type: ServiceType; durationMinutes: number | null; price: number; capacity: number | null; description: string } {
    const fields: Record<string, string> = {};
    const name = input.name.trim();
    const description = input.description.trim();

    if (!name) {
      fields.name = 'Vui lòng nhập tên dịch vụ.';
    } else if (name.length > MAX_NAME_LENGTH) {
      fields.name = 'Tên dịch vụ tối đa 120 ký tự.';
    } else if (this.repo.findServiceByName(facilityId, name, excludeServiceId)) {
      fields.name = 'Tên dịch vụ đã tồn tại trong cơ sở này.';
    }

    if (description.length > MAX_DESCRIPTION_LENGTH) {
      fields.description = 'Mô tả tối đa 500 ký tự.';
    }

    const price = input.price;
    if (price === null || !Number.isSafeInteger(price) || price <= 0) {
      fields.price = 'Giá dịch vụ phải là số nguyên lớn hơn 0.';
    } else if (price > MAX_PRICE) {
      fields.price = 'Giá dịch vụ không vượt quá 100.000.000 ₫.';
    }

    let durationMinutes: number | null = null;
    let capacity: number | null = null;

    if (input.type === 'BOARDING') {
      const cap = input.capacity ?? null;
      if (cap === null || !Number.isSafeInteger(cap) || cap <= 0) {
        fields.capacity = 'Dịch vụ lưu trú phải có sức chứa là số nguyên lớn hơn 0.';
      } else if (cap > MAX_CAPACITY) {
        fields.capacity = 'Sức chứa dịch vụ không vượt quá 10.000.';
      } else {
        capacity = cap;
      }
    } else {
      const dur = input.durationMinutes ?? null;
      if (dur === null || !Number.isSafeInteger(dur) || dur <= 0) {
        fields.durationMinutes = 'Dịch vụ lịch hẹn phải có thời lượng là số nguyên lớn hơn 0 phút.';
      } else if (dur > MAX_DURATION_MINUTES) {
        fields.durationMinutes = 'Thời lượng dịch vụ không vượt quá 1440 phút.';
      } else {
        durationMinutes = dur;
      }
    }

    if (Object.keys(fields).length > 0) {
      throw badRequest('Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường được đánh dấu.', fields);
    }

    return {
      name,
      type: input.type,
      durationMinutes,
      price: price as number,
      capacity,
      description,
    };
  }

  listOwnerFacilities(actorId: string): Facility[] {
    return this.repo.findFacilitiesByOwner(actorId);
  }

  listServices(actorId: string, facilityId?: string): Service[] {
    if (facilityId) {
      this.requireOwnedFacility(actorId, facilityId);
      return this.repo.findServicesByFacility(facilityId);
    }
    return this.repo.findServicesByOwner(actorId);
  }

  createService(actorId: string, input: CreateServiceInput): Service {
    return this.repo.inTransaction(() => {
      const facility = this.requireOwnedFacility(actorId, input.facilityId);
      const cleaned = this.validateServiceBusinessRules(facility.id, input);
      const created: Service = {
        id: crypto.randomUUID(),
        facilityId: facility.id,
        ...cleaned,
        active: true,
      };
      this.repo.insertService(created);
      return created;
    });
  }

  updateService(actorId: string, serviceId: string, input: UpdateServiceInput): Service {
    return this.repo.inTransaction(() => {
      const existing = this.repo.findServiceById(serviceId);
      if (!existing) throw notFound('Không tìm thấy dịch vụ.');
      this.requireOwnedFacility(actorId, existing.facilityId);
      if (input.facilityId && input.facilityId !== existing.facilityId) {
        throw badRequest('Dịch vụ không thuộc cơ sở đang chọn.');
      }
      const cleaned = this.validateServiceBusinessRules(existing.facilityId, input, existing.id);
      const updated: Service = {
        ...existing,
        ...cleaned,
      };
      this.repo.updateService(updated);
      return updated;
    });
  }

  deactivateService(actorId: string, serviceId: string, expectedFacilityId?: string): Service {
    return this.repo.inTransaction(() => {
      const existing = this.repo.findServiceById(serviceId);
      if (!existing) throw notFound('Không tìm thấy dịch vụ.');
      this.requireOwnedFacility(actorId, existing.facilityId);
      if (expectedFacilityId && expectedFacilityId !== existing.facilityId) {
        throw badRequest('Dịch vụ không thuộc cơ sở đang chọn.');
      }
      if (existing.active) {
        this.repo.deactivateService(existing.id);
      }
      return { ...existing, active: false };
    });
  }
}
