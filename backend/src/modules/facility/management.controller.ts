import { Router } from 'express';
import { handler, send, validate } from '../../common/api';
import type { AppDeps } from '../../common/deps';
import { badRequest } from '../../common/errors';
import { FacilityManagementRepository } from './management.repository';
import { FacilityManagementService, createServiceSchema, deactivateServiceSchema, updateServiceSchema } from './management.service';
import { StaffManagementRepository } from './management.staff.repository';
import { StaffManagementService, createShiftSchema, createStaffSchema } from './management.staff.service';

/**
 * UC13, UC14 - owner: Trường.
 * Manage services (UC13) and staff members, shifts and staff accounts (UC14).
 * Mounted in app.ts at /api/facility-owner (role FACILITY_OWNER).
 */
export function facilityManagementRouter(deps: AppDeps): Router {
  const service = new FacilityManagementService(new FacilityManagementRepository(deps.db));
  const staffService = new StaffManagementService(new StaffManagementRepository(deps.db), deps);
  const r = Router();

  r.get('/facilities', handler((req, res) => send(req, res, service.listOwnerFacilities(req.ctx!.actorId))));

  r.get(
    '/services',
    handler((req, res) => {
      let facilityId: string | undefined;
      if (req.query.facilityId !== undefined) {
        if (typeof req.query.facilityId !== 'string' || !req.query.facilityId.trim()) {
          throw badRequest('Mã cơ sở không hợp lệ.', { facilityId: 'Mã cơ sở không hợp lệ.' });
        }
        facilityId = req.query.facilityId.trim();
      }
      send(req, res, service.listServices(req.ctx!.actorId, facilityId));
    }),
  );

  r.post(
    '/services',
    handler((req, res) => {
      const input = validate(createServiceSchema, req.body);
      send(req, res, service.createService(req.ctx!.actorId, input), 201);
    }),
  );

  r.put(
    '/services/:id',
    handler((req, res) => {
      const input = validate(updateServiceSchema, req.body);
      send(req, res, service.updateService(req.ctx!.actorId, req.params.id ?? '', input));
    }),
  );

  r.post(
    '/services/:id/deactivate',
    handler((req, res) => {
      const input = validate(deactivateServiceSchema, req.body ?? {});
      send(req, res, service.deactivateService(req.ctx!.actorId, req.params.id ?? '', input.facilityId));
    }),
  );

  r.get(
    '/staff/options',
    handler((req, res) => {
      if (req.query.facilityId !== undefined && (typeof req.query.facilityId !== 'string' || !req.query.facilityId.trim())) {
        throw badRequest('Mã cơ sở không hợp lệ.', { facilityId: 'Mã cơ sở không hợp lệ.' });
      }
      const facilityId = typeof req.query.facilityId === 'string' ? req.query.facilityId.trim() : '';
      send(req, res, staffService.listFacilityOptions(req.ctx!.actorId, facilityId));
    }),
  );

  r.get(
    '/staff',
    handler((req, res) => {
      let facilityId: string | undefined;
      if (req.query.facilityId !== undefined) {
        if (typeof req.query.facilityId !== 'string' || !req.query.facilityId.trim()) {
          throw badRequest('Mã cơ sở không hợp lệ.', { facilityId: 'Mã cơ sở không hợp lệ.' });
        }
        facilityId = req.query.facilityId.trim();
      }
      send(req, res, staffService.listStaff(req.ctx!.actorId, facilityId));
    }),
  );

  r.post(
    '/staff',
    handler((req, res) => {
      const input = validate(createStaffSchema, req.body);
      send(req, res, staffService.createStaff(req.ctx!.actorId, input), 201);
    }),
  );

  r.delete('/staff/:id', handler((req, res) => send(req, res, staffService.deleteStaff(req.ctx!.actorId, req.params.id ?? ''))));

  r.post(
    '/staff/:id/shifts',
    handler((req, res) => {
      const input = validate(createShiftSchema, req.body);
      send(req, res, staffService.addShift(req.ctx!.actorId, req.params.id ?? '', input), 201);
    }),
  );

  r.delete('/shifts/:id', handler((req, res) => send(req, res, staffService.deleteShift(req.ctx!.actorId, req.params.id ?? ''))));

  return r;
}
