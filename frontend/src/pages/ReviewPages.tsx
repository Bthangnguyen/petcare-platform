import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, get, post, put, type BookingView } from '../api';
import { Alert, ErrorBox, Field, Spinner } from '../components/ui';
import { useAuth } from '../auth';
import { formatDate } from '../format';

export interface MyReview {
  id: string;
  bookingId: string;
  facilityId: string;
  rating: number;
  comment: string;
  status: 'PUBLISHED' | 'HIDDEN';
  canEdit: boolean;
  message: string;
}
export interface PublicReviews {
  items: { id: string; rating: number; comment: string; createdAt: string; updatedAt: string }[];
  average: number | null;
  count: number;
}

/** UC20: the registered route handles both creation and edits by booking. */
export function ReviewFormPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const bookingId = params.get('booking') ?? '';
  const [booking, setBooking] = useState<BookingView | null>(null);
  const [review, setReview] = useState<MyReview | null>(null);
  const [rating, setRating] = useState('');
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    setLoading(true); setError(null); setReview(null); setBooking(null); setRating(''); setComment(''); setFields({});
    Promise.all([get<{ upcoming: BookingView[]; past: BookingView[] }>('/bookings/mine'), get<MyReview[]>('/reviews/mine')])
      .then(([bookings, reviews]) => {
        if (!active) return;
        const found = [...bookings.upcoming, ...bookings.past].find(item => item.id === bookingId);
        const previous = reviews.find(item => item.bookingId === bookingId);
        if (!found || found.status !== 'COMPLETED') throw new Error('Chỉ có thể đánh giá lịch hẹn đã hoàn thành của bạn.');
        setBooking(found);
        if (previous) { setReview(previous); setRating(String(previous.rating)); setComment(previous.comment); }
      }).catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookingId]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(null); setFields({});
    if (!rating) { setFields({ rating: 'Vui lòng chọn số sao.' }); return; }
    setBusy(true);
    try {
      const body = { rating: Number(rating), comment };
      const saved = review ? await put<MyReview>(`/reviews/${review.id}`, body) : await post<MyReview>('/reviews', { ...body, bookingId });
      navigate('/bookings', { replace: true, state: { reviewNotice: { message: saved.message, status: saved.status } } });
    } catch (e) { setError(e); if (e instanceof ApiError) setFields(e.fields); }
    finally { setBusy(false); }
  }
  if (loading) return <Spinner />;
  return <section className="card narrow">
    <h1>{review ? 'Đánh giá của tôi' : 'Đánh giá cơ sở'}</h1>
    <Link to="/bookings">← Lịch hẹn của tôi</Link>
    {Boolean(error) && <Alert>{error instanceof Error ? error.message : 'Không tải được đánh giá.'}</Alert>}
    {booking && <>
      <h2>{booking.facility.name}</h2><p>{booking.service.name} · {booking.pet.name}</p>
      {review?.status === 'HIDDEN' && <Alert kind="warning">{review.message}</Alert>}
      {review && !review.canEdit && <Alert kind="info">Đã hết thời hạn sửa 7 ngày.</Alert>}
      <form onSubmit={submit}>
        <Field label="Số sao (1–5)" htmlFor="rating" error={fields.rating}>
          <select id="rating" value={rating} disabled={busy || (review !== null && !review.canEdit)} onChange={e => setRating(e.target.value)}>
            <option value="">Chọn số sao</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} sao</option>)}
          </select>
        </Field>
        <Field label="Nhận xét" htmlFor="comment" error={fields.comment} hint="Tối đa 2000 ký tự. Bạn có thể sửa trong 7 ngày kể từ lúc gửi.">
          <textarea id="comment" rows={5} maxLength={2000} value={comment} style={{ font: 'inherit', border: '1px solid #cbd5e1', borderRadius: 8, padding: 12 }} disabled={busy || (review !== null && !review.canEdit)} onChange={e => setComment(e.target.value)} />
        </Field>
        <button className="btn" disabled={busy || (review !== null && !review.canEdit)}>{busy ? 'Đang lưu…' : review ? 'Lưu thay đổi' : 'Gửi đánh giá'}</button>
      </form>
      <p><Link to={`/facilities/${booking.facility.id}`}>Xem đánh giá tại cơ sở</Link></p>
    </>}
  </section>;
}

function FacilityReviewAction({ facilityId }: { facilityId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [bookings, setBookings] = useState<BookingView[] | null>(null);
  const [reviewedBookings, setReviewedBookings] = useState<(BookingView & { review: MyReview })[]>([]);
  const [hasAppointments, setHasAppointments] = useState(false);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || user?.role !== 'PET_OWNER') return;
    let active = true;
    setBookings(null); setReviewedBookings([]); setHasAppointments(false); setSelected(''); setError(null);
    Promise.all([get<{ upcoming: BookingView[]; past: BookingView[] }>('/bookings/mine'), get<MyReview[]>('/reviews/mine')])
      .then(([mine, reviews]) => {
        if (!active) return;
        const reviewed = new Map(reviews.map(review => [review.bookingId, review]));
        const atFacility = [...mine.upcoming, ...mine.past].filter(booking => booking.facility.id === facilityId);
        const completed = atFacility.filter(booking => booking.status === 'COMPLETED');
        const eligible = completed.filter(booking => !reviewed.has(booking.id));
        setHasAppointments(atFacility.length > 0);
        setReviewedBookings(completed.flatMap(booking => {
          const review = reviewed.get(booking.id);
          return review ? [{ ...booking, review }] : [];
        }));
        setBookings(eligible);
        if (eligible.length === 1) setSelected(eligible[0]!.id);
      }).catch(e => { if (active) setError(e); });
    return () => { active = false; };
  }, [open, facilityId, user?.id, user?.role, attempt]);

  if (!user) return <p><Link className="btn btn-light" to={`/login?next=${encodeURIComponent(`/facilities/${facilityId}#reviews`)}`}>Đăng nhập để đánh giá</Link></p>;
  if (user.role !== 'PET_OWNER') return null;
  return <div>
    <button className="btn btn-light" type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? 'Đóng chọn lịch hẹn' : 'Viết đánh giá'}
    </button>
    {open && <div>
      <ErrorBox error={error} />
      {Boolean(error) && <button className="btn btn-light" type="button" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>}
      {bookings === null && !error && <Spinner />}
      {bookings?.length === 0 && <Alert kind="info">
        {reviewedBookings.length > 0
          ? 'Các lịch hẹn đã hoàn thành của bạn tại cơ sở này đều đã được đánh giá. Mỗi lịch hẹn chỉ được đánh giá một lần.'
          : hasAppointments
            ? 'Bạn đã có lịch hẹn tại cơ sở này, nhưng chưa có lịch nào hoàn thành. Bạn có thể viết đánh giá sau khi lịch hẹn hoàn thành.'
            : 'Bạn chưa có lịch hẹn tại cơ sở này. Bạn có thể viết đánh giá sau khi sử dụng dịch vụ và lịch hẹn hoàn thành.'}{' '}
        <Link to="/bookings">Xem lịch hẹn của tôi</Link>
      </Alert>}
      {reviewedBookings.length > 0 && <div>
        <h3>Lịch hẹn đã đánh giá</h3>
        {reviewedBookings.map(booking => <div key={booking.id}>
          <p>{booking.service.name} – {booking.pet.name} · {booking.startTime}, {formatDate(booking.date)}</p>
          <Link className="btn btn-light" to={`/reviews/new?booking=${encodeURIComponent(booking.id)}`}>
            {booking.review.canEdit ? 'Xem / sửa đánh giá' : 'Xem đánh giá'}
          </Link>
        </div>)}
      </div>}
      {bookings !== null && bookings.length > 0 && <>
        <Field label="Chọn lịch hẹn để đánh giá" htmlFor="review-booking">
          <select id="review-booking" value={selected} onChange={event => setSelected(event.target.value)}>
            <option value="">Chọn lịch đã hoàn thành</option>
            {bookings.map(booking => <option key={booking.id} value={booking.id}>
              {booking.service.name} – {booking.pet.name} · {booking.startTime}, {formatDate(booking.date)}
            </option>)}
          </select>
        </Field>
        <button className="btn" type="button" disabled={!selected} onClick={() => navigate(`/reviews/new?booking=${encodeURIComponent(selected)}`)}>Tiếp tục đánh giá</button>
      </>}
    </div>}
  </div>;
}

export function FacilityReviews({ facilityId }: { facilityId: string }) {
  const [data, setData] = useState<PublicReviews | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let active = true;
    setData(null); setError(null);
    get<PublicReviews>(`/reviews/facility/${encodeURIComponent(facilityId)}`).then(value => { if (active) setData(value); }).catch(e => { if (active) setError(e); });
    return () => { active = false; };
  }, [facilityId]);
  return <section className="card" id="reviews"><h2>Đánh giá của khách hàng</h2>
    <FacilityReviewAction key={facilityId} facilityId={facilityId} />
    <ErrorBox error={error} />
    {!data && !error ? <Spinner /> : data && <>
      <p>{data.average === null ? 'Chưa có đánh giá' : `★ ${data.average.toFixed(1)}/5 · ${data.count} đánh giá`}</p>
      {data.items.map(item => <article key={item.id}>
        <h3>{item.rating} sao</h3><small>{new Date(item.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</small>
        <p style={{ whiteSpace: 'pre-wrap' }}>{item.comment || 'Không có nhận xét.'}</p>
      </article>)}
    </>}
  </section>;
}
