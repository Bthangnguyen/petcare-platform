import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get, post, type BookingView } from '../api';
import { Alert, ErrorBox, Field, PageTitle, Spinner } from '../components/ui';
import { formatDate } from '../format';

export interface ServiceResult {
  id: string;
  serviceName: string;
  serviceDate: string;
  findings: string;
  notes: string;
  recommendations: string;
  status: 'DRAFT' | 'SUBMITTED';
}

const canRecord = (status: string) => ['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(status);

/** UC16 — owner: Quỳnh. */
export function StaffHomePage() {
  const [bookings, setBookings] = useState<BookingView[]>();
  const [error, setError] = useState<unknown>();
  useEffect(() => { get<BookingView[]>('/staff/bookings').then(setBookings).catch(setError); }, []);
  return <>
    <PageTitle title="Công việc của nhân viên" />
    <ErrorBox error={error} />
    {!bookings && !error && <Spinner />}
    {bookings?.length === 0 && <p>Chưa có lịch hẹn được phân công.</p>}
    <ul className="stack">
      {bookings?.map((booking) => <li className="card" key={booking.id}>
        <strong>{booking.pet.name} · {booking.service.name}</strong>
        <p>{formatDate(booking.date)} · {booking.startTime} · {booking.facility.name}</p>
        <Link to={`/staff/results/${booking.id}`}>{canRecord(booking.status) ? 'Ghi hoặc xem kết quả' : 'Xem lịch hẹn'}</Link>
      </li>)}
    </ul>
  </>;
}

interface StaffDetail {
  booking: BookingView;
  pet: { weights: { weightKg: number }[] };
  history: ServiceResult[];
  result: ServiceResult | null;
}

export function ServiceResultPage() {
  const { bookingId } = useParams();
  return <ResultForm key={bookingId} id={bookingId!} />;
}

function ResultForm({ id }: { id: string }) {
  const path = `/staff/bookings/${encodeURIComponent(id)}`;
  const [data, setData] = useState<StaffDetail>();
  const [findings, setFindings] = useState('');
  const [notes, setNotes] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    get<StaffDetail>(path).then((value) => {
      if (!current) return;
      setData(value);
      setFindings(value.result?.findings ?? '');
      setNotes(value.result?.notes ?? '');
      setRecommendations(value.result?.recommendations ?? '');
    }).catch((err) => { if (current) setError(err); });
    return () => { current = false; };
  }, [path]);

  async function save(saveDraft: boolean) {
    if (!data || saving) return;
    setSaving(true);
    setError(undefined);
    setMessage('');
    try {
      const result = await post<ServiceResult>(`${path}/result`, { findings, notes, recommendations, saveDraft });
      setData({ ...data, result });
      setMessage(saveDraft ? 'Đã lưu bản nháp.' : 'Đã gửi kết quả cho chủ thú cưng.');
    } catch (err) { setError(err); }
    finally { setSaving(false); }
  }

  return <>
    <PageTitle title="Ghi kết quả dịch vụ"><Link to="/staff">Về danh sách lịch hẹn</Link></PageTitle>
    <ErrorBox error={error} />
    {message && <Alert kind="success">{message}</Alert>}
    {!data && !error && <Spinner />}
    {data && <section className="card">
      <h2>{data.booking.pet.name} · {data.booking.service.name}</h2>
      <p>Dị ứng: {data.booking.pet.allergies.join(', ') || 'Chưa ghi nhận'}</p>
      <p>Cân nặng gần nhất: {data.pet.weights.length ? `${data.pet.weights[data.pet.weights.length - 1].weightKg} kg` : 'Chưa ghi nhận'}</p>
      <ServiceHistory records={data.history} />
      {data.result?.status === 'SUBMITTED' ? <p>Kết quả đã gửi: {data.result.findings}</p> :
        !canRecord(data.booking.status) ? <p>Lịch hẹn chưa đủ điều kiện ghi kết quả.</p> :
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void save(false); }} aria-busy={saving}>
          <Field label="Kết quả" htmlFor="staff-findings"><textarea id="staff-findings" value={findings} onChange={(e) => setFindings(e.target.value)} maxLength={2000} /></Field>
          <Field label="Ghi chú" htmlFor="staff-notes"><textarea id="staff-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></Field>
          <Field label="Khuyến nghị" htmlFor="staff-recommendations"><textarea id="staff-recommendations" value={recommendations} onChange={(e) => setRecommendations(e.target.value)} maxLength={2000} /></Field>
          <div className="actions">
            <button type="button" className="btn btn-light" disabled={saving} onClick={() => void save(true)}>Lưu nháp</button>
            <button type="submit" className="btn" disabled={saving}>Gửi kết quả</button>
          </div>
        </form>}
    </section>}
  </>;
}

export function ServiceHistory({ records }: { records: ServiceResult[] }) {
  return <>
    <h2>Lịch sử dịch vụ</h2>
    {records.length === 0 && <p>Chưa có kết quả dịch vụ.</p>}
    <ul className="stack">{records.map((result) => <li key={result.id}>
      <strong>{result.serviceName} · {formatDate(result.serviceDate)}</strong>
      <p>{result.findings}</p>
      {result.notes && <p>Ghi chú: {result.notes}</p>}
      {result.recommendations && <p>Khuyến nghị: {result.recommendations}</p>}
    </li>)}</ul>
  </>;
}
