import { Router } from 'express';
import { handler, send, validate } from '../../common/api';
import { postponeSchema, ReminderService } from './reminder.service';

/**
 * UC17 – care reminders of the pet owner. Mounted in app.ts at /api/reminders (role PET_OWNER).
 * There is no route to create a reminder by hand: reminders come from UC03 (vaccination with a re-vaccination date)
 * and UC16 (service result with a next due date) through ReminderPort.
 */
export function reminderRouter(service: ReminderService): Router {
  const r = Router();
  const owner = (req: Express.Request & { ctx?: { actorId: string } }) => req.ctx!.actorId;
  const id = (req: { params: Record<string, string> }) => req.params.id ?? '';

  r.get(
    '/',
    handler((req, res) => {
      const petId = typeof req.query.petId === 'string' && req.query.petId ? req.query.petId : undefined;
      send(req, res, service.list(owner(req), petId));
    }),
  );

  r.post('/:id/complete', handler((req, res) => send(req, res, service.complete(owner(req), id(req)))));

  r.post('/:id/dismiss', handler((req, res) => send(req, res, service.dismiss(owner(req), id(req)))));

  r.post(
    '/:id/postpone',
    handler((req, res) => {
      const input = validate(postponeSchema, req.body);
      send(req, res, service.postpone(owner(req), id(req), input.dueDate));
    }),
  );

  return r;
}
