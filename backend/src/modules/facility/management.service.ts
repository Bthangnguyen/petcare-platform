import crypto from 'node:crypto';
import { z } from 'zod';
import { badRequest, forbidden, notFound } from '../../common/errors';
import type { Facility, Service, ServiceType } from './facility.repository';
import { FacilityManagementRepository } from './management.repository';

const serviceFieldsSchema = z.object({
  name: z.string({ required_error: 'Vui lòng nhập tên dịch vụ.' }).trim().max(120, 'Tên dịch vụ tối đa 120 ký tự.'),
  type: z.enum(['GROOMING', 'VETERINARY', 'BOARDING'], {
    errorMap: () => ({ message: 'Loại dịch vụ phải là GROOMING, VETERINARY hoặc BOARDING.' }),
  }),
  durationMinutes: z.preprocess((v) => (v === '' || v === undefined ? null : Number(v)), z.number().nullable()).optional(),
  price: z.preprocess((v) => (v === '' || v === undefined || v === null ? Number.NaN : Number(v)), z.number()),
  capacity: z.preprocess((v) => (v === '' || v === undefined ? null : Number(v)), z.number().nullable()).optional(),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự.').optional().default(''),
});

export const createServiceSchema = serviceFieldsSchema.extend({
  facilityId: z.string().trim().min(1, 'Vui lòng chọn cơ sở.'),
});

export const updateServiceSchema = serviceFieldsSchema;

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
    input: { name: string; type: ServiceType; durationMinutes?: number | null; price: number; capacity?: number | null; description: string },
    excludeServiceId?: string,
  ): { name: string; type: ServiceType; durationMinutes: number | null; price: number; capacity: number | null; description: string } {
    const fields: Record<string, string> = {};
    const name = input.name.trim();

    if (!name) {
      fields.name = 'Vui lòng nhập tên dịch vụ.';
    } else if (this.repo.findServiceByName(facilityId, name, excludeServiceId)) {
      fields.name = 'Tên dịch vụ đã tồn tại trong cơ sở này.';
    }

    if (!Number.isFinite(input.price) || !Number.isInteger(input.price) || input.price <= 0) {
      fields.price = 'Giá dịch vụ phải là số nguyên lớn hơn 0.';
    }

    let durationMinutes: number | null = null;
    let capacity: number | null = null;

    if (input.type === 'BOARDING') {
      const cap = input.capacity ?? null;
      if (cap === null || !Number.isFinite(cap) || !Number.isInteger(cap) || cap <= 0) {
        fields.capacity = 'Dịch vụ lưu trú phải có sức chứa là số nguyên lớn hơn 0.';
      } else {
        capacity = cap;
      }
    } else {
      const dur = input.durationMinutes ?? null;
      if (dur === null || !Number.isFinite(dur) || !Number.isInteger(dur) || dur <= 0) {
        fields.durationMinutes = 'Dịch vụ lịch hẹn phải có thời lượng là số nguyên lớn hơn 0 phút.';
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
      price: input.price,
      capacity,
      description: input.description.trim(),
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
  }

  updateService(actorId: string, serviceId: string, input: UpdateServiceInput): Service {
    const existing = this.repo.findServiceById(serviceId);
    if (!existing) throw notFound('Không tìm thấy dịch vụ.');
    this.requireOwnedFacility(actorId, existing.facilityId);
    const cleaned = this.validateServiceBusinessRules(existing.facilityId, input, existing.id);
    const updated: Service = {
      ...existing,
      ...cleaned,
    };
    this.repo.updateService(updated);
    return updated;
  }

  deactivateService(actorId: string, serviceId: string): Service {
    const existing = this.repo.findServiceById(serviceId);
    if (!existing) throw notFound('Không tìm thấy dịch vụ.');
    this.requireOwnedFacility(actorId, existing.facilityId);
    if (existing.active) {
      this.repo.deactivateService(existing.id);
    }
    return { ...existing, active: false };
  }
}
