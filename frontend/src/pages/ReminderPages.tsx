import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, get, post } from '../api';
import { Alert, ErrorBox, Field, PageTitle, Spinner } from '../components/ui';
import { formatDate, today } from '../format';

interface Reminder {
  id: string;
  petId: string;
  petName: string;
  careType: 'VACCINATION' | 'DEWORMING' | 'CHECKUP' | 'GROOMING';
  title: string;
  dueDate: string;
  daysLeft: number;
  status: 'PENDING' | 'NOTIFIED' | 'OVERDUE' | 'COMPLETED' | 'DISMISSED';
}

const CARE_LABEL: Record<Reminder['careType'], string> = {
  VACCINATION: 'Tiêm phòng',
  DEWORMING: 'Tẩy giun',
  CHECKUP: 'Khám định kỳ',
  GROOMING: 'Chăm sóc, làm đẹp',
};

const isClosed = (r: Reminder) => r.status === 'COMPLETED' || r.status === 'DISMISSED';
/** An open reminder whose date has passed is overdue, also before the daily job has marked it. */
const isOverdue = (r: Reminder) => !isClosed(r) && r.daysLeft < 0;

function statusChip(r: Reminder) {
  if (r.status === 'COMPLETED') return <span className="chip status-completed">Đã hoàn thành</span>;
  if (r.status === 'DISMISSED') return <span className="chip">Đã bỏ qua</span>;
  if (isOverdue(r)) return <span className="chip status-cancelled">Quá hạn</span>;
  return <span className="chip status-confirmed">{r.status === 'NOTIFIED' ? 'Đã nhắc' : 'Sắp tới'}</span>;
}

function whenText(daysLeft: number): string {
  if (daysLeft < 0) return `quá hạn ${-daysLeft} ngày`;
  return daysLeft === 0 ? 'hôm nay' : `còn ${daysLeft} ngày`;
}

function dayAfter(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** UC17 Care reminders of the pet owner: list, complete, postpone and dismiss. */
export function RemindersPage() {
  const [items, setItems] = useState<Reminder[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  const [petId, setPetId] = useState('');
  /** the reminder whose "postpone" or "dismiss" step is open */
  const [open, setOpen] = useState<{ id: string; action: 'postpone' | 'dismiss' } | null>(null);
  const [newDate, setNewDate] = useState('');
  const [dateError, setDateError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => get<Reminder[]>('/reminders').then(setItems).catch(setError);
  useEffect(() => {
    load();
  }, []);

  function show(id: string, action: 'postpone' | 'dismiss') {
    setOpen({ id, action });
    setNewDate('');
    setDateError('');
    setError(null);
    setMessage('');
  }

  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    setError(null);
    setMessage('');
    setDateError('');
    try {
      await post(path, body);
      setOpen(null);
      setMessage(done);
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.fields.dueDate) {
        setDateError(e.fields.dueDate);
      } else if (e instanceof ApiError && e.code === 'REMINDER_EXISTS') {
        setDateError(e.message); // shown under the date field of the open postpone form
      } else {
        setError(e);
        await load(); // the reminder may have changed in another window
      }
    } finally {
      setBusy(false);
    }
  }

  function postpone(event: FormEvent, r: Reminder) {
    event.preventDefault();
    act(`/reminders/${r.id}/postpone`, { dueDate: newDate }, `Đã hoãn nhắc lịch đến ngày ${formatDate(newDate)}.`);
  }

  if (!items) return error ? <ErrorBox error={error} /> : <Spinner />;

  const pets = [...new Map(items.map((r) => [r.petId, r.petName])).entries()];
  const shown = petId ? items.filter((r) => r.petId === petId) : items;
  const overdue = shown.filter(isOverdue);
  const upcoming = shown.filter((r) => !isClosed(r) && !isOverdue(r));
  const closed = shown.filter(isClosed);

  const card = (r: Reminder) => (
    <article className="card booking" key={r.id} data-testid="reminder-row">
      <div className="row between">
        <h3>{r.title}</h3>
        {statusChip(r)}
      </div>
      <p>
        {r.petName} · {CARE_LABEL[r.careType]} · đến hạn {formatDate(r.dueDate)}
        {!isClosed(r) && ` (${whenText(r.daysLeft)})`}
      </p>
      {!isClosed(r) &&
        (open?.id === r.id && open.action === 'postpone' ? (
          <form className="inline-form" onSubmit={(e) => postpone(e, r)} noValidate>
            <Field label="Ngày đến hạn mới" htmlFor={`due-${r.id}`} error={dateError}>
              <input
                id={`due-${r.id}`}
                type="date"
                value={newDate}
                min={dayAfter(r.dueDate > today() ? r.dueDate : today())}
                onChange={(e) => setNewDate(e.target.value)}
              />
            </Field>
            <button className="btn" type="submit" disabled={busy}>
              Lưu ngày mới
            </button>
            <button className="btn btn-light" type="button" disabled={busy} onClick={() => setOpen(null)}>
              Không
            </button>
          </form>
        ) : open?.id === r.id ? (
          <div className="actions">
            <span>Bỏ qua nhắc lịch này? Bạn sẽ không nhận thông báo nữa.</span>
            <button className="btn btn-danger" disabled={busy} onClick={() => act(`/reminders/${r.id}/dismiss`, {}, 'Đã bỏ qua nhắc lịch.')}>
              Xác nhận bỏ qua
            </button>
            <button className="btn btn-light" disabled={busy} onClick={() => setOpen(null)}>
              Không
            </button>
          </div>
        ) : (
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => act(`/reminders/${r.id}/complete`, {}, 'Đã đánh dấu hoàn thành.')}>
              Hoàn thành
            </button>
            <button className="btn btn-light" disabled={busy} onClick={() => show(r.id, 'postpone')}>
              Hoãn
            </button>
            <button className="btn btn-light" disabled={busy} onClick={() => show(r.id, 'dismiss')}>
              Bỏ qua
            </button>
            <Link className="btn btn-light" to="/facilities">
              Đặt lịch
            </Link>
          </div>
        ))}
    </article>
  );

  return (
    <>
      <PageTitle title="Nhắc lịch chăm sóc">
        {pets.length > 1 && (
          <select aria-label="Lọc theo thú cưng" value={petId} onChange={(e) => setPetId(e.target.value)}>
            <option value="">Tất cả thú cưng</option>
            {pets.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </PageTitle>
      <p className="muted">
        Nhắc lịch được tạo từ ngày tiêm nhắc trong hồ sơ thú cưng và từ phiếu kết quả dịch vụ. Bạn nhận thông báo trong ứng dụng trước ngày đến hạn
        7 ngày và 1 ngày.
      </p>
      {message && <Alert kind="success">{message}</Alert>}
      <ErrorBox error={error} />
      {items.length === 0 ? (
        <div className="card">
          <p>Bạn chưa có nhắc lịch nào. Khi thêm mũi tiêm có ngày tiêm nhắc, nhắc lịch sẽ xuất hiện ở đây.</p>
          <Link className="btn" to="/pets">
            Mở hồ sơ thú cưng
          </Link>
        </div>
      ) : (
        <>
          {overdue.length > 0 && (
            <section aria-label="Quá hạn">
              <h2>Quá hạn</h2>
              {overdue.map(card)}
            </section>
          )}
          <section aria-label="Sắp tới">
            <h2>Sắp tới</h2>
            {upcoming.length === 0 ? <p className="muted">Không có nhắc lịch sắp tới.</p> : upcoming.map(card)}
          </section>
          {closed.length > 0 && (
            <section aria-label="Đã xong hoặc đã bỏ qua">
              <h2>Đã xong hoặc đã bỏ qua</h2>
              {closed.map(card)}
            </section>
          )}
        </>
      )}
    </>
  );
}
