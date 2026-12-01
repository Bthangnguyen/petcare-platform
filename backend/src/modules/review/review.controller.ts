import { Router } from 'express';
import { handler, send, validate } from '../../common/api';
import { requireRole } from '../../common/authMiddleware';
import type { AppDeps } from '../../common/deps';
import { ReviewRepository } from './review.repository';
import { ReviewService, createReviewSchema, reviewContentSchema } from './review.service';

/**
 * UC20 – owner: Quân.
 * Pet owner reviews a completed booking (1 review per booking); rating summary of a facility. Table: reviews.
 * Mounted in app.ts at /api/reviews. Public facility reviews are readable without a session;
 * private operations authenticate PET_OWNER and the service enforces booking ownership.
 */
export function reviewRouter(deps: AppDeps): Router {
  const r = Router();
  const service = new ReviewService(new ReviewRepository(deps.db), deps.bookings, deps.clock);
  r.get('/facility/:facilityId', handler((req, res) => {
    const id = req.params.facilityId ?? '';
    deps.catalog.getFacilityDetail(id);
    send(req, res, { items: service.listPublished(id), ...service.getRatingSummary(id) });
  }));
  r.use(deps.auth, requireRole('PET_OWNER'));
  r.get('/mine', handler((req, res) => send(req, res, service.listMine(req.ctx!.actorId))));
  r.post('/', handler((req, res) => send(req, res, service.create(req.ctx!.actorId, validate(createReviewSchema, req.body)), 201)));
  r.put('/:id', handler((req, res) => send(req, res, service.update(req.ctx!.actorId, req.params.id ?? '', validate(reviewContentSchema, req.body)))));
  return r;
}
