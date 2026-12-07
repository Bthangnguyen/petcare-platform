import type { Db } from '../../db/database';
import type { RatingSummary } from './review.port';

export interface Review {
  id: string;
  bookingId: string;
  authorId: string;
  facilityId: string;
  rating: number;
  comment: string;
  status: 'PUBLISHED' | 'HIDDEN';
  createdAt: string;
  updatedAt: string;
}

const columns = `id, booking_id AS bookingId, author_id AS authorId, facility_id AS facilityId,
  rating, comment, status, created_at AS createdAt, updated_at AS updatedAt`;

/** UC20: SQL is restricted to the reviews owned by this module. */
export class ReviewRepository {
  constructor(private readonly db: Db) {}

  find(id: string) {
    return this.db.prepare(`SELECT ${columns} FROM reviews WHERE id=?`).get(id) as Review | undefined;
  }
  findByBooking(bookingId: string) {
    return this.db.prepare(`SELECT ${columns} FROM reviews WHERE booking_id=?`).get(bookingId) as Review | undefined;
  }
  listMine(authorId: string) {
    return this.db.prepare(`SELECT ${columns} FROM reviews WHERE author_id=? ORDER BY created_at DESC, id`).all(authorId) as Review[];
  }
  listPublished(facilityId: string) {
    // Public responses omit booking and account identifiers.
    return this.db.prepare(`SELECT id, rating, comment, created_at AS createdAt, updated_at AS updatedAt
      FROM reviews WHERE facility_id=? AND status='PUBLISHED' ORDER BY created_at DESC, id`).all(facilityId);
  }
  summary(facilityId: string): RatingSummary {
    return this.db.prepare(`SELECT AVG(rating) AS average, COUNT(*) AS count FROM reviews
      WHERE facility_id=? AND status='PUBLISHED'`).get(facilityId) as RatingSummary;
  }
  insert(review: Review) {
    this.db.prepare(`INSERT INTO reviews (id, booking_id, author_id, facility_id, rating, comment, status, created_at, updated_at)
      VALUES (@id, @bookingId, @authorId, @facilityId, @rating, @comment, @status, @createdAt, @updatedAt)`).run(review);
  }
  update(id: string, rating: number, comment: string, status: Review['status'], updatedAt: string) {
    this.db.prepare('UPDATE reviews SET rating=?, comment=?, status=?, updated_at=? WHERE id=?').run(rating, comment, status, updatedAt, id);
  }
}
