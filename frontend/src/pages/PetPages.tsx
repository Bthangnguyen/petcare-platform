import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, get, post, put, type BookingView, type Pet, type VaccinationRecord, type WeightRecord } from '../api';
import { Alert, ErrorBox, Field, PageTitle, PawIcon, Photo, petPhoto, Spinner } from '../components/ui';
import { formatDate, today } from '../format';
import { ServiceHistory, type ServiceResult } from './StaffPages';

/** UC03 "My pets": list of pets with the actions view, edit and archive. */
export function PetsPage() {
  const [pets, setPets] = useState<Pet[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = () => get<Pet[]>('/pets').then(setPets).catch(setError);
  useEffect(() => {
    load();
  }, []);

  async function archive(id: string) {
    try {
      await post(`/pets/${id}/archive`);
      setConfirmId(null);
      await load();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <>
      <PageTitle title="Thú cưng của tôi">
        <Link className="btn" to="/pets/new">
          Thêm thú cưng
        </Link>
      </PageTitle>
      <ErrorBox error={error} />
      {pets === null ? (
        <Spinner />
      ) : pets.length === 0 ? (
        <div className="card">
          <p>Bạn chưa có hồ sơ thú cưng nào. Hãy tạo hồ sơ để đặt lịch và theo dõi sức khỏe.</p>
          <Link className="btn" to="/pets/new">
            Tạo hồ sơ thú cưng
          </Link>
        </div>
      ) : (
        <div className="stack">
          {pets.map((p) => (
            <article className="card row" key={p.id}>
              <Photo name={petPhoto(p.species)} className="avatar pet" />
              <div className="grow">
                <h2>
                  <Link to={`/pets/${p.id}`}>{p.name}</Link>
                </h2>
                <p className="muted">
                  {p.species}
                  {p.breed ? ` · ${p.breed}` : ''}
                  {p.sex ? ` · ${p.sex}` : ''}
                  {p.birthDate ? ` · sinh ${formatDate(p.birthDate)}` : ''}
                </p>
              </div>
              <div className="actions">
                <Link className="btn btn-light" to={`/pets/${p.id}`}>
                  Xem
                </Link>
                <Link className="btn btn-light" to={`/pets/${p.id}/edit`}>
                  Sửa
                </Link>
                {confirmId === p.id ? (
                  <>
                    <span className="muted">Lưu trữ hồ sơ này?</span>
                    <button className="btn btn-danger" onClick={() => archive(p.id)}>
                      Xác nhận
                    </button>
                    <button className="btn btn-light" onClick={() => setConfirmId(null)}>
                      Không
                    </button>
                  </>
                ) : (
                  <button className="btn btn-light" onClick={() => setConfirmId(p.id)}>
                    Lưu trữ
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

/** UC03 pet form (add and edit). */
export function PetFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', species: 'Chó', breed: '', sex: '', birthDate: '', microchipNumber: '', allergies: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(!!id);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    if (!id) return;
    get<{ pet: Pet }>(`/pets/${id}`)
      .then(({ pet }) =>
        setForm({
          name: pet.name,
          species: pet.species,
          breed: pet.breed,
          sex: pet.sex,
          birthDate: pet.birthDate ?? '',
          microchipNumber: pet.microchipNumber ?? '',
          allergies: pet.allergies.join(', '),
        }),
      )
      .catch(setError)
      .finally(() => setLoading(false));
  }, [id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    const body = {
      name: form.name,
      species: form.species,
      breed: form.breed,
      sex: form.sex,
      birthDate: form.birthDate || null,
      microchipNumber: form.microchipNumber || null,
      allergies: form.allergies
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    setBusy(true);
    try {
      const pet = id ? await put<Pet>(`/pets/${id}`, body) : await post<Pet>('/pets', body);
      navigate(`/pets/${pet.id}`);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields);
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner />;
  return (
    <div className="card narrow">
      <h1>{id ? 'Sửa hồ sơ thú cưng' : 'Thêm thú cưng'}</h1>
      <ErrorBox error={error} />
      <form onSubmit={submit} noValidate>
        <Field label="Tên thú cưng *" htmlFor="name" error={errors.name}>
          <input id="name" value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Loài *" htmlFor="species" error={errors.species}>
          <select id="species" value={form.species} onChange={set('species')}>
            <option>Chó</option>
            <option>Mèo</option>
            <option>Khác</option>
          </select>
        </Field>
        <Field label="Giống" htmlFor="breed" error={errors.breed}>
          <input id="breed" value={form.breed} onChange={set('breed')} />
        </Field>
        <Field label="Giới tính" htmlFor="sex" error={errors.sex}>
          <select id="sex" value={form.sex} onChange={set('sex')}>
            <option value="">Chưa rõ</option>
            <option>Đực</option>
            <option>Cái</option>
          </select>
        </Field>
        <Field label="Ngày sinh" htmlFor="birthDate" error={errors.birthDate}>
          <input id="birthDate" type="date" max={today()} value={form.birthDate} onChange={set('birthDate')} />
        </Field>
        <Field label="Số microchip" htmlFor="microchipNumber" error={errors.microchipNumber} hint="15 chữ số, nếu có.">
          <input id="microchipNumber" inputMode="numeric" value={form.microchipNumber} onChange={set('microchipNumber')} />
        </Field>
        <Field label="Dị ứng" htmlFor="allergies" error={errors.allergies} hint="Ngăn cách bằng dấu phẩy, ví dụ: thịt gà, hải sản.">
          <input id="allergies" value={form.allergies} onChange={set('allergies')} />
        </Field>
        <div className="actions">
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu'}
          </button>
          <Link className="btn btn-light" to={id ? `/pets/${id}` : '/pets'}>
            Hủy
          </Link>
        </div>
      </form>
    </div>
  );
}

/** Pet profile with QR code, weight history and vaccination records (UC03, view of UC04). */
export function PetDetailPage() {
  const { id } = useParams();
  const [data, setData] = useState<{ pet: Pet; weights: WeightRecord[]; vaccinations: VaccinationRecord[] } | null>(null);
  const [qr, setQr] = useState<string>('');
  const [error, setError] = useState<unknown>(null);

  const load = () =>
    get<{ pet: Pet; weights: WeightRecord[]; vaccinations: VaccinationRecord[] }>(`/pets/${id}`)
      .then(setData)
      .catch(setError);
  useEffect(() => {
    load();
    get<{ dataUrl: string }>(`/pets/${id}/qr`)
      .then((r) => setQr(r.dataUrl))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const { pet, weights, vaccinations } = data;

  return (
    <>
      <PageTitle title={pet.name}>
        <Link className="btn btn-light" to={`/pets/${pet.id}/edit`}>
          Sửa hồ sơ
        </Link>
        <Link className="btn" to="/facilities">
          Đặt lịch
        </Link>
      </PageTitle>
      {pet.status === 'ARCHIVED' && <Alert kind="warning">Hồ sơ này đã được lưu trữ.</Alert>}
      <div className="grid-2">
        <section className="card">
          <Photo name={petPhoto(pet.species)} className="pet-portrait" />
          <h2>Thông tin chung</h2>
          <dl className="facts">
            <dt>Loài</dt>
            <dd>{pet.species}</dd>
            <dt>Giống</dt>
            <dd>{pet.breed || '—'}</dd>
            <dt>Giới tính</dt>
            <dd>{pet.sex || '—'}</dd>
            <dt>Ngày sinh</dt>
            <dd>{formatDate(pet.birthDate)}</dd>
            <dt>Microchip</dt>
            <dd>{pet.microchipNumber ?? '—'}</dd>
            <dt>Dị ứng</dt>
            <dd>{pet.allergies.length ? pet.allergies.join(', ') : 'Không có'}</dd>
          </dl>
        </section>
        <section className="card center qr-card">
          <h2>Mã QR của thú cưng</h2>
          {qr ? (
            <div className="qr-frame">
              <img src={qr} alt={`Mã QR của ${pet.name}`} width={200} height={200} />
              <span className="qr-badge" aria-hidden="true">
                <PawIcon />
              </span>
            </div>
          ) : (
            <Spinner />
          )}
          <p className="muted">Nhân viên cơ sở quét mã này để mở hồ sơ (cần có lịch hẹn tại cơ sở).</p>
        </section>
      </div>
      <WeightSection petId={pet.id} weights={weights} onChanged={load} />
      <VaccinationSection petId={pet.id} items={vaccinations} onChanged={load} />
      <PetServiceHistory key={pet.id} petId={pet.id} />
    </>
  );
}

function PetServiceHistory({ petId }: { petId: string }) {
  const [records, setRecords] = useState<ServiceResult[]>();
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    let current = true;
    async function loadHistory() {
      try {
        const history = await get<ServiceResult[]>(`/pets/${encodeURIComponent(petId)}/health`);
        if (!current) return;
        setRecords(history);
        if (!history.length) return;

        const { upcoming, past } = await get<{ upcoming: BookingView[]; past: BookingView[] }>('/bookings/mine');
        if (!current) return;
        const facilityNames = new Map([...upcoming, ...past].map(({ facility }) => [facility.id, facility.name]));
        setRecords(history.map((record) => ({ ...record, facilityName: facilityNames.get(record.facilityId) })));
      } catch (err) {
        if (current) setError(err);
      }
    }
    void loadHistory();
    return () => { current = false; };
  }, [petId]);
  return <section className="card">
    <ErrorBox error={error} />
    {!records && !error && <Spinner />}
    {records && <ServiceHistory records={records} />}
  </section>;
}

function WeightSection({ petId, weights, onChanged }: { petId: string; weights: WeightRecord[]; onChanged: () => void }) {
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(today());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    const kg = Number(weight.replace(',', '.'));
    if (!weight.trim() || Number.isNaN(kg)) {
      setErrors({ weightKg: 'Cân nặng phải là số.' });
      return;
    }
    try {
      await post(`/pets/${petId}/weights`, { weightKg: kg, recordedAt: date });
      setWeight('');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields);
      setError(err);
    }
  }

  return (
    <section className="card">
      <h2>Cân nặng</h2>
      {weights.length > 1 && <WeightChart weights={weights} />}
      {weights.length === 0 ? (
        <p className="muted">Chưa có lần cân nào.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Ngày</th>
              <th>Cân nặng</th>
            </tr>
          </thead>
          <tbody>
            {weights.map((w) => (
              <tr key={w.id}>
                <td>{formatDate(w.recordedAt)}</td>
                <td>{w.weightKg} kg</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ErrorBox error={error && Object.keys(errors).length === 0 ? error : null} />
      <form className="inline-form" onSubmit={submit} noValidate>
        <Field label="Cân nặng (kg)" htmlFor="weightKg" error={errors.weightKg}>
          <input id="weightKg" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </Field>
        <Field label="Ngày cân" htmlFor="recordedAt" error={errors.recordedAt}>
          <input id="recordedAt" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <button className="btn" type="submit">
          Thêm cân nặng
        </button>
      </form>
    </section>
  );
}

/** Smooth curve through the points (monotone cubic, so that the line never overshoots between two weights). */
function smoothPath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n === 2) return `M${pts[0].x},${pts[0].y}L${pts[1].x},${pts[1].y}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x);
    m.push((pts[i + 1].y - pts[i].y) / dx[i]);
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
    } else {
      const a = t[i] / m[i];
      const b = t[i + 1] / m[i];
      const sum = a * a + b * b;
      if (sum > 9) {
        const k = 3 / Math.sqrt(sum);
        t[i] = k * a * m[i];
        t[i + 1] = k * b * m[i];
      }
    }
  }
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i].x + h},${pts[i].y + t[i] * h} ${pts[i + 1].x - h},${pts[i + 1].y - t[i + 1] * h} ${pts[i + 1].x},${pts[i + 1].y}`;
  }
  return d;
}

const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function WeightChart({ weights }: { weights: WeightRecord[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640); // the chart is drawn at the real width of its box, so the text keeps the same size on every screen
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.max(300, Math.round(el.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const sorted = [...weights].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const H = 250;
  const L = 48;
  const R = 28;
  const T = 34;
  const B = 36;
  const values = sorted.map((p) => p.weightKg);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.3, 0.4);
  const yMin = Math.max(0, lo - pad);
  const yMax = hi + pad;
  const t0 = Date.parse(sorted[0].recordedAt);
  const t1 = Date.parse(sorted[sorted.length - 1].recordedAt);
  const px = (iso: string) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((Date.parse(iso) - t0) / (t1 - t0)) * (W - L - R));
  const py = (v: number) => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
  const pts = sorted.map((p) => ({ x: px(p.recordedAt), y: py(p.weightKg), p }));
  const line = smoothPath(pts);
  const area = `${line}L${pts[pts.length - 1].x},${H - B}L${pts[0].x},${H - B}Z`;
  const ticks = [0, 1, 2, 3].map((i) => yMin + ((yMax - yMin) * i) / 3);
  const last = pts[pts.length - 1];
  const prev = sorted[sorted.length - 2];
  const delta = last.p.weightKg - prev.weightKg;
  const deltaText = `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta).toFixed(1)} kg`;
  const labelEvery = pts.length <= 6 ? 1 : Math.ceil(pts.length / 5);
  const bubbleX = Math.min(Math.max(last.x, L + 34), W - R - 34);

  return (
    <div className="weight-chart" ref={box}>
      <div className="chart-head">
        <span className="chart-value">
          {last.p.weightKg}
          <small>kg</small>
        </span>
        <span className="delta">{deltaText} so với lần cân trước</span>
        <span className="chart-sub">Lần cân gần nhất: {formatDate(last.p.recordedAt)}</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ cân nặng theo thời gian">
        <defs>
          <linearGradient id="weight-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f97316" stopOpacity=".32" />
            <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} className="chart-grid" />
            <text x={L - 10} y={py(v) + 4} textAnchor="end">
              {v.toFixed(1)}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#weight-fill)" />
        <path d={line} fill="none" stroke="#f97316" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <g key={p.p.id}>
            {i % labelEvery === 0 || i === pts.length - 1 ? (
              <text x={p.x} y={H - 10} textAnchor={i === 0 && pts.length > 1 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}>
                {shortDate(p.p.recordedAt)}
              </text>
            ) : null}
            <circle cx={p.x} cy={p.y} r="5.5" fill="#fff" stroke="#f97316" strokeWidth="3">
              <title>{`${formatDate(p.p.recordedAt)}: ${p.p.weightKg} kg`}</title>
            </circle>
          </g>
        ))}
        <circle cx={last.x} cy={last.y} r="11" fill="#f97316" opacity=".18" className="chart-pulse" />
        <g transform={`translate(${bubbleX} ${Math.max(last.y - 40, 4)})`}>
          <rect x="-34" y="0" width="68" height="26" rx="13" fill="#2b2118" />
          <text x="0" y="17.5" textAnchor="middle" className="chart-bubble">
            {last.p.weightKg} kg
          </text>
        </g>
      </svg>
    </div>
  );
}

function VaccinationSection({ petId, items, onChanged }: { petId: string; items: VaccinationRecord[]; onChanged: () => void }) {
  const [form, setForm] = useState({ vaccineName: '', injectionDate: today(), revaccinationDate: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    try {
      await post(`/pets/${petId}/vaccinations`, { ...form, revaccinationDate: form.revaccinationDate || null });
      setForm({ vaccineName: '', injectionDate: today(), revaccinationDate: '' });
      onChanged();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields);
      setError(err);
    }
  }

  return (
    <section className="card">
      <h2>Tiêm phòng</h2>
      {items.length === 0 ? (
        <p className="muted">Chưa có bản ghi tiêm phòng.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Vắc-xin</th>
              <th>Ngày tiêm</th>
              <th>Tiêm nhắc</th>
            </tr>
          </thead>
          <tbody>
            {items.map((v) => (
              <tr key={v.id}>
                <td>{v.vaccineName}</td>
                <td>{formatDate(v.injectionDate)}</td>
                <td>{formatDate(v.revaccinationDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ErrorBox error={error && Object.keys(errors).length === 0 ? error : null} />
      <form className="inline-form" onSubmit={submit} noValidate>
        <Field label="Tên vắc-xin" htmlFor="vaccineName" error={errors.vaccineName}>
          <input id="vaccineName" value={form.vaccineName} onChange={(e) => setForm({ ...form, vaccineName: e.target.value })} />
        </Field>
        <Field label="Ngày tiêm" htmlFor="injectionDate" error={errors.injectionDate}>
          <input id="injectionDate" type="date" max={today()} value={form.injectionDate} onChange={(e) => setForm({ ...form, injectionDate: e.target.value })} />
        </Field>
        <Field label="Ngày tiêm nhắc" htmlFor="revaccinationDate" error={errors.revaccinationDate}>
          <input id="revaccinationDate" type="date" value={form.revaccinationDate} onChange={(e) => setForm({ ...form, revaccinationDate: e.target.value })} />
        </Field>
        <button className="btn" type="submit">
          Thêm tiêm phòng
        </button>
      </form>
    </section>
  );
}
