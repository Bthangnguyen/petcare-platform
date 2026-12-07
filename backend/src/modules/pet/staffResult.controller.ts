import { Router } from 'express';
import { handler, send, validate } from '../../common/api';
import type { AppDeps } from '../../common/deps';
import { StaffResultService, staffResultSchema } from './staffResult.service';

/**
 * UC16 – owner: Quỳnh.
 * Staff member: see own assigned bookings and record the result of a service (draft, submit, correct). The owner sees the result in the health history (UC04). Table: health_records.
 * Mounted in app.ts at /api/staff  (role STAFF), for example /bookings, /results.
 */
export function staffRouter(deps: AppDeps): Router {
  const r = Router();
  const service = new StaffResultService(deps);
  r.get('/bookings', handler((req, res) => send(req, res, service.list(req.ctx!.actorId))));
  r.get('/bookings/:id', handler((req, res) => send(req, res, service.detail(req.ctx!.actorId, req.params.id!))));
  r.post('/bookings/:id/result', handler((req, res) => {
    send(req, res, service.save(req.ctx!.actorId, req.params.id!, validate(staffResultSchema, req.body)));
  }));
  return r;
}
