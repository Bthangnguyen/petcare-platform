import { Router } from 'express';
import { handler, notImplemented, send, validate } from '../../common/api';
import type { AppDeps } from '../../common/deps';
import { FacilityManagementRepository } from './management.repository';
import { FacilityManagementService, createServiceSchema, updateServiceSchema } from './management.service';

/**
 * UC13, UC14 - owner: Trường.
 * Manage services (UC13) and staff members, shifts and staff accounts (UC14).
 * Mounted in app.ts at /api/facility-owner (role FACILITY_OWNER).
 */
export function facilityManagementRouter(deps: AppDeps): Router {
  const service = new FacilityManagementService(new FacilityManagementRepository(deps.db));
  const r = Router();

  r.get('/facilities', handler((req, res) => send(req, res, service.listOwnerFacilities(req.ctx!.actorId))));

  r.get(
    '/services',
    handler((req, res) => {
      const facilityId = typeof req.query.facilityId === 'string' && req.query.facilityId.trim() ? req.query.facilityId.trim() : undefined;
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
    handler((req, res) => send(req, res, service.deactivateService(req.ctx!.actorId, req.params.id ?? ''))),
  );

  r.use(notImplemented('UC14'));
  return r;
}
