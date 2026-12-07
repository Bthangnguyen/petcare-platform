import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, get, post, type BookingView } from '../api';
import { Alert, ErrorBox, Field, PageTitle, Spinner } from '../components/ui';
import { formatDate } from '../format';

export interface ServiceResult {
  id: string;
  facilityId: string;
  facilityName?: string;
  serviceName: string;
  serviceDate: string;
  findings: string;
  notes: string;
  recommendations: string;
  status: 'DRAFT' | 'SUBMITTED';
  version: number;
  draftHealth?: {
    weightKg: number | null;
    vaccineName: string;
    vaccineDate: string;
    vaccineNextDueDate: string;
  };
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
  canCorrect: boolean;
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
  const [weight, setWeight] = useState('');
  const [vaccineName, setVaccineName] = useState('');
  const [vaccineDate, setVaccineDate] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [confirmWeight, setConfirmWeight] = useState(false);
  const [confirmNoDueDate, setConfirmNoDueDate] = useState(false);
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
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
      const health = value.result?.draftHealth;
      setWeight(health?.weightKg == null ? '' : String(health.weightKg));
      setVaccineName(health?.vaccineName ?? '');
      setVaccineDate(health?.vaccineDate ?? '');
      setNextDueDate(health?.vaccineNextDueDate ?? '');
    }).catch((err) => { if (current) setError(err); });
    return () => { current = false; };
  }, [path]);

  async function save(saveDraft: boolean) {
    if (!data || saving) return;
    setSaving(true);
    setError(undefined);
    setFields({});
    setMessage('');
    try {
      const result = await post<ServiceResult>(`${path}/result`, {
        findings, notes, recommendations, saveDraft,
        ...(editing ? { expectedVersion: data.result?.version } : saveDraft ? {
          draftHealth: { weightKg: weight ? Number(weight) : null,
            vaccineName, vaccineDate, vaccineNextDueDate: nextDueDate },
        } : {
          ...(weight ? { weightKg: Number(weight), confirmWeight } : {}),
          ...(vaccineName || vaccineDate || nextDueDate ? {
            vaccine: { name: vaccineName, date: vaccineDate, nextDueDate: nextDueDate || null }, confirmNoDueDate,
          } : {}),
        }),
      });
      setData((current) => {
        if (!current || saveDraft) return { ...data, result, canCorrect: false };
        const historyEntry = { ...result, facilityName: current.booking.facility.name };
        const history = current.history.some((entry) => entry.id === result.id)
          ? current.history.map((entry) => entry.id === result.id ? historyEntry : entry)
          : [historyEntry, ...current.history].sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
        return { ...current, result, history, canCorrect: true,
          booking: { ...current.booking, status: 'COMPLETED' } };
      });
      setEditing(false);
      setMessage(saveDraft ? 'Đã lưu bản nháp.' : editing ? 'Đã cập nhật kết quả.' : 'Đã gửi kết quả cho chủ thú cưng.');
    } catch (err) {
      if (err instanceof ApiError) setFields(err.fields);
      setError(err);
    }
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
      {data.result?.status === 'SUBMITTED' && !editing ? <>
        <p>Kết quả đã gửi: {data.result.findings}</p>
        <p>Phiên bản {data.result.version}</p>
        {data.canCorrect && <button type="button" className="btn" onClick={() => {
          setFindings(data.result!.findings);
          setNotes(data.result!.notes);
          setRecommendations(data.result!.recommendations);
          setEditing(true);
          setMessage('');
        }}>Sửa kết quả</button>}
      </> :
        !canRecord(data.booking.status) ? <p>Lịch hẹn chưa đủ điều kiện ghi kết quả.</p> :
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void save(false); }} aria-busy={saving} noValidate>
          <Field label="Kết quả" htmlFor="staff-findings" error={fields.findings}><textarea id="staff-findings" value={findings} onChange={(e) => setFindings(e.target.value)} maxLength={2000} /></Field>
          <Field label="Ghi chú" htmlFor="staff-notes"><textarea id="staff-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></Field>
          <Field label="Khuyến nghị" htmlFor="staff-recommendations"><textarea id="staff-recommendations" value={recommendations} onChange={(e) => setRecommendations(e.target.value)} maxLength={2000} /></Field>
          {!editing && <fieldset>
            <legend>Cân nặng và tiêm phòng (không bắt buộc)</legend>
            <Field label="Cân nặng (kg)" htmlFor="staff-weight" error={fields.weightKg ?? fields['draftHealth.weightKg']}>
              <input id="staff-weight" type="number" min="0.01" step="any" value={weight} onChange={(e) => {
                setWeight(e.target.value); setConfirmWeight(false);
              }} />
            </Field>
            {fields.confirmWeight && <label><input type="checkbox" checked={confirmWeight} onChange={(e) => setConfirmWeight(e.target.checked)} /> {fields.confirmWeight}</label>}
            <Field label="Tên vắc-xin" htmlFor="staff-vaccine" error={fields['vaccine.name'] ?? fields['draftHealth.vaccineName']}>
              <input id="staff-vaccine" value={vaccineName} onChange={(e) => { setVaccineName(e.target.value); setConfirmNoDueDate(false); }} />
            </Field>
            <Field label="Ngày tiêm" htmlFor="staff-vaccine-date" error={fields['vaccine.date'] ?? fields.injectionDate}>
              <input id="staff-vaccine-date" type="date" value={vaccineDate} onChange={(e) => { setVaccineDate(e.target.value); setConfirmNoDueDate(false); }} />
            </Field>
            <Field label="Ngày tiêm nhắc" htmlFor="staff-due-date" error={fields['vaccine.nextDueDate'] ?? fields.revaccinationDate}>
              <input id="staff-due-date" type="date" value={nextDueDate} onChange={(e) => { setNextDueDate(e.target.value); setConfirmNoDueDate(false); }} />
            </Field>
            {fields.confirmNoDueDate && <label><input type="checkbox" checked={confirmNoDueDate} onChange={(e) => setConfirmNoDueDate(e.target.checked)} /> Xác nhận không cần ngày tiêm nhắc</label>}
            <p className="muted">Bản nháp giữ toàn bộ thông tin đã nhập. Khi gửi kết quả, cân nặng và tiêm phòng mới được cập nhật vào hồ sơ thú cưng.</p>
          </fieldset>}
          <div className="actions">
            {editing ? <button type="button" className="btn btn-light" disabled={saving} onClick={() => { setEditing(false); setError(undefined); setFields({}); }}>Hủy sửa</button>
              : <button type="button" className="btn btn-light" disabled={saving} onClick={() => void save(true)}>Lưu nháp</button>}
            <button type="submit" className="btn" disabled={saving}>{editing ? 'Lưu chỉnh sửa' : 'Gửi kết quả'}</button>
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
      <details>
        <summary>{result.serviceName} · {formatDate(result.serviceDate)}{result.facilityName ? ` · ${result.facilityName}` : ''}</summary>
        <p>{result.findings}</p>
        {result.notes && <p>Ghi chú: {result.notes}</p>}
        {result.recommendations && <p>Khuyến nghị: {result.recommendations}</p>}
      </details>
    </li>)}</ul>
  </>;
}
