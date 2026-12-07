import crypto from 'node:crypto';
import { z } from 'zod';
import { conflict, forbidden, notFound } from '../../common/errors';
import type { Clock } from '../../common/time';
import type { BookingService } from '../booking/booking.service';
import type { RatingReader } from './review.port';
import { ReviewRepository, type Review } from './review.repository';

export const reviewContentSchema = z.object({
  rating: z.number({ required_error: 'Vui lòng chọn số sao.', invalid_type_error: 'Số sao phải là số.' })
    .int('Số sao phải là số nguyên.').min(1, 'Chọn từ 1 đến 5 sao.').max(5, 'Chọn từ 1 đến 5 sao.'),
  comment: z.string({ invalid_type_error: 'Nhận xét phải là văn bản.' }).trim().max(2000, 'Nhận xét tối đa 2000 ký tự.').default(''),
});
export const createReviewSchema = reviewContentSchema.extend({
  bookingId: z.string({ required_error: 'Vui lòng chọn lịch hẹn.', invalid_type_error: 'Mã lịch hẹn không hợp lệ.' }).trim().min(1, 'Vui lòng chọn lịch hẹn.'),
});
type Content = z.infer<typeof reviewContentSchema>;
export const REVIEW_EDIT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
// Preserve Vietnamese accents to distinguish profanity from ordinary words such as đủ, dù and đeo.
export const REVIEW_BANNED_TERMS = ['địt', 'đụ', 'đéo', 'vcl', 'vl', 'fuck', 'shit'];
const normalize = (value: string) => value.normalize('NFC').toLowerCase();
const banned = new Set(REVIEW_BANNED_TERMS.map(normalize));
const asciiBanned = new Set([...banned].filter(term => /^[a-z0-9]+$/.test(term)));
const withoutAccents = (word: string) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const statusOf = (comment: string): Review['status'] =>
  normalize(comment).split(/[^\p{L}\p{N}]+/u).some(word => banned.has(word) || asciiBanned.has(withoutAccents(word))) ? 'HIDDEN' : 'PUBLISHED';

export class ReviewRatingService implements RatingReader {
  constructor(protected readonly repo: ReviewRepository) {}
  getRatingSummary(facilityId: string) { return this.repo.summary(facilityId); }
}

/** UC20: access to bookings is through its service, never another module's tables. */
export class ReviewService extends ReviewRatingService {
  constructor(repo: ReviewRepository, private readonly bookings: BookingService, private readonly clock: Clock) { super(repo); }
  private view(review: Review) {
    return { ...review, canEdit: this.clock.now().getTime() - Date.parse(review.createdAt) <= REVIEW_EDIT_WINDOW_MS,
      message: review.status === 'HIDDEN' ? 'Nhận xét chứa từ cấm, đang chờ kiểm duyệt và chưa được công khai.' : 'Đánh giá đã được công khai.' };
  }
  listMine(actorId: string) { return this.repo.listMine(actorId).map(review => this.view(review)); }
  listPublished(facilityId: string) { return this.repo.listPublished(facilityId); }
  create(actorId: string, input: z.infer<typeof createReviewSchema>) {
    const mine = this.bookings.listMyBookings(actorId);
    const booking = [...mine.upcoming, ...mine.past].find(item => item.id === input.bookingId);
    if (!booking) throw notFound('Không tìm thấy lịch hẹn của bạn.');
    if (booking.status !== 'COMPLETED') throw conflict('BOOKING_NOT_COMPLETED', 'Chỉ có thể đánh giá lịch hẹn đã hoàn thành.');
    if (this.repo.findByBooking(booking.id)) throw conflict('REVIEW_EXISTS', 'Bạn đã đánh giá lịch hẹn này. Hãy sửa đánh giá hiện có trong 7 ngày.');
    const now = this.clock.now().toISOString();
    const review: Review = { id: crypto.randomUUID(), bookingId: booking.id, authorId: actorId, facilityId: booking.facility.id,
      rating: input.rating, comment: input.comment, status: statusOf(input.comment), createdAt: now, updatedAt: now };
    this.repo.insert(review);
    return this.view(review);
  }
  update(actorId: string, id: string, input: Content) {
    const review = this.repo.find(id);
    if (!review) throw notFound('Không tìm thấy đánh giá.');
    if (review.authorId !== actorId) throw forbidden();
    if (!this.view(review).canEdit) throw conflict('REVIEW_EDIT_EXPIRED', 'Chỉ được sửa đánh giá trong 7 ngày kể từ lúc tạo.');
    this.repo.update(id, input.rating, input.comment, statusOf(input.comment), this.clock.now().toISOString());
    return this.view(this.repo.find(id)!);
  }
}
