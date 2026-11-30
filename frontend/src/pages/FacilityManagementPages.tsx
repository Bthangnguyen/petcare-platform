import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, get, post, put } from '../api';
import { Alert, ComingSoon, ErrorBox, Field, PageTitle, Spinner } from '../components/ui';
import { TYPE_LABEL, formatMoney } from '../format';

interface OwnerFacility {
  id: string;
  name: string;
  area: string;
  status: string;
}

interface ManagedService {
  id: string;
  facilityId: string;
  name: string;
  type: 'GROOMING' | 'VETERINARY' | 'BOARDING';
  durationMinutes: number | null;
  price: number;
  capacity: number | null;
  description: string;
  active: boolean;
}

interface ServiceFormState {
  name: string;
  type: 'GROOMING' | 'VETERINARY' | 'BOARDING';
  durationMinutes: string;
  price: string;
  capacity: string;
  description: string;
}

const FACILITY_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Bản nháp',
  PENDING_APPROVAL: 'Chờ duyệt',
  NEEDS_INFORMATION: 'Cần bổ sung',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};

const EMPTY_FORM: ServiceFormState = {
  name: '',
  type: 'GROOMING',
  durationMinutes: '60',
  price: '',
  capacity: '',
  description: '',
};

/** UC13 - owner: Trường. Manage services and prices of owned facilities. */
export function FacilityServicesPage() {
  const [facilities, setFacilities] = useState<OwnerFacility[] | null>(null);
  const [facilityId, setFacilityId] = useState('');
  const [services, setServices] = useState<ManagedService[] | null>(null);
  const [loadingServices, setLoadingServices] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);

  useEffect(() => {
    get<OwnerFacility[]>('/facility-owner/facilities')
      .then((list) => {
        setFacilities(list);
        if (list.length > 0) setFacilityId(list[0].id);
      })
      .catch(setError);
  }, []);

  async function loadServices(targetFacilityId: string) {
    if (!targetFacilityId) return;
    setLoadingServices(true);
    setError(null);
    try {
      const list = await get<ManagedService[]>(`/facility-owner/services?facilityId=${encodeURIComponent(targetFacilityId)}`);
      setServices(list);
    } catch (e) {
      setError(e);
    } finally {
      setLoadingServices(false);
    }
  }

  useEffect(() => {
    if (facilityId) {
      setShowForm(false);
      setEditingId(null);
      setConfirmDeactivateId(null);
      loadServices(facilityId);
    }
  }, [facilityId]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFields({});
    setError(null);
    setMessage('');
    setShowForm(true);
  }

  function openEdit(s: ManagedService) {
    setEditingId(s.id);
    setForm({
      name: s.name,
      type: s.type,
      durationMinutes: s.durationMinutes ? String(s.durationMinutes) : '',
      price: String(s.price),
      capacity: s.capacity ? String(s.capacity) : '',
      description: s.description,
    });
    setFields({});
    setError(null);
    setMessage('');
    setShowForm(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFields({});
    setMessage('');

    const payload = {
      name: form.name,
      type: form.type,
      price: form.price === '' ? Number.NaN : Number(form.price),
      durationMinutes: form.type === 'BOARDING' ? null : form.durationMinutes === '' ? null : Number(form.durationMinutes),
      capacity: form.type === 'BOARDING' ? (form.capacity === '' ? null : Number(form.capacity)) : null,
      description: form.description,
    };

    try {
      if (editingId) {
        await put(`/facility-owner/services/${editingId}`, payload);
        setMessage('Đã cập nhật dịch vụ. Giá của các lịch hẹn đã đặt trước đó không bị thay đổi.');
      } else {
        await post('/facility-owner/services', { ...payload, facilityId });
        setMessage('Đã thêm dịch vụ mới.');
      }
      setShowForm(false);
      setEditingId(null);
      await loadServices(facilityId);
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fields);
      }
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(s: ManagedService) {
    setError(null);
    setMessage('');
    try {
      await post(`/facility-owner/services/${s.id}/deactivate`);
      setConfirmDeactivateId(null);
      setMessage(`Đã tắt dịch vụ "${s.name}". Dịch vụ không còn hiển thị khi tìm kiếm hoặc đặt lịch mới.`);
      await loadServices(facilityId);
    } catch (err) {
      setConfirmDeactivateId(null);
      setError(err);
    }
  }

  if (!facilities) return error ? <ErrorBox error={error} /> : <Spinner />;

  const selectedFacility = facilities.find((f) => f.id === facilityId);

  return (
    <>
      <PageTitle title="Dịch vụ của cơ sở">
        {facilityId && (
          <button className="btn" type="button" onClick={openCreate}>
            + Thêm dịch vụ
          </button>
        )}
      </PageTitle>

      {message && <Alert kind="success">{message}</Alert>}
      <ErrorBox error={error} />

      {facilities.length === 0 ? (
        <div className="card">
          <p className="muted">Bạn chưa có cơ sở nào để quản lý dịch vụ.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="filters">
              <Field label="Chọn cơ sở" htmlFor="facility-select">
                <select id="facility-select" value={facilityId} onChange={(e) => setFacilityId(e.target.value)}>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({FACILITY_STATUS_LABEL[f.status] ?? f.status})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {selectedFacility && selectedFacility.status !== 'APPROVED' && (
              <Alert kind="info">
                Cơ sở này đang ở trạng thái <strong>{FACILITY_STATUS_LABEL[selectedFacility.status] ?? selectedFacility.status}</strong>. Bạn vẫn có thể cấu hình dịch vụ trước; dịch vụ sẽ hiển thị cho khách sau khi cơ sở được duyệt.
              </Alert>
            )}
          </div>

          {showForm && (
            <form className="card" onSubmit={handleSubmit} noValidate>
              <h2>{editingId ? 'Sửa dịch vụ' : 'Thêm dịch vụ mới'}</h2>
              <div className="grid-2">
                <Field label="Tên dịch vụ" htmlFor="service-name" error={fields.name}>
                  <input
                    id="service-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ví dụ: Tắm cắt tỉa trọn gói"
                  />
                </Field>
                <Field label="Loại dịch vụ" htmlFor="service-type" error={fields.type}>
                  <select
                    id="service-type"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as ServiceFormState['type'] })}
                  >
                    <option value="GROOMING">Spa / grooming</option>
                    <option value="VETERINARY">Thú y</option>
                    <option value="BOARDING">Lưu trú</option>
                  </select>
                </Field>
              </div>
              <div className="grid-2">
                <Field label="Giá dịch vụ (VND)" htmlFor="service-price" error={fields.price}>
                  <input
                    id="service-price"
                    type="number"
                    min={1}
                    step={1000}
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="Ví dụ: 200000"
                  />
                </Field>
                {form.type === 'BOARDING' ? (
                  <Field label="Sức chứa (số thú cưng/phòng)" htmlFor="service-capacity" error={fields.capacity}>
                    <input
                      id="service-capacity"
                      type="number"
                      min={1}
                      value={form.capacity}
                      onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                      placeholder="Ví dụ: 10"
                    />
                  </Field>
                ) : (
                  <Field label="Thời lượng (phút)" htmlFor="service-duration" error={fields.durationMinutes}>
                    <input
                      id="service-duration"
                      type="number"
                      min={1}
                      step={5}
                      value={form.durationMinutes}
                      onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                      placeholder="Ví dụ: 60"
                    />
                  </Field>
                )}
              </div>
              <Field label="Mô tả" htmlFor="service-desc" error={fields.description}>
                <input
                  id="service-desc"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Mô tả ngắn gọn về dịch vụ"
                />
              </Field>
              <div className="actions">
                <button className="btn" type="submit" disabled={saving}>
                  {saving ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Thêm dịch vụ'}
                </button>
                <button
                  className="btn btn-light"
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                    setFields({});
                  }}
                >
                  Hủy
                </button>
              </div>
            </form>
          )}

          <div className="card">
            <h2>Danh sách dịch vụ</h2>
            {loadingServices || !services ? (
              <Spinner />
            ) : services.length === 0 ? (
              <p className="muted">Cơ sở này chưa có dịch vụ nào.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Tên dịch vụ</th>
                    <th>Loại</th>
                    <th>Thời lượng / Sức chứa</th>
                    <th>Giá</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((s) => (
                    <tr key={s.id} data-testid="service-row">
                      <td>
                        <strong>{s.name}</strong>
                        {s.description && <div className="muted">{s.description}</div>}
                      </td>
                      <td>{TYPE_LABEL[s.type] ?? s.type}</td>
                      <td>
                        {s.type === 'BOARDING'
                          ? `${s.capacity ?? 0} thú cưng`
                          : `${s.durationMinutes ?? 0} phút`}
                      </td>
                      <td>{formatMoney(s.price)}</td>
                      <td>
                        <span className={`chip ${s.active ? 'status-completed' : 'status-cancelled'}`}>
                          {s.active ? 'Đang hoạt động' : 'Đã tắt'}
                        </span>
                      </td>
                      <td>
                        <div className="actions" style={{ marginTop: 0 }}>
                          <button className="btn btn-light btn-small" type="button" onClick={() => openEdit(s)}>
                            Sửa
                          </button>
                          {s.active &&
                            (confirmDeactivateId === s.id ? (
                              <>
                                <button className="btn btn-danger btn-small" type="button" onClick={() => handleDeactivate(s)}>
                                  Xác nhận tắt
                                </button>
                                <button className="btn btn-light btn-small" type="button" onClick={() => setConfirmDeactivateId(null)}>
                                  Không
                                </button>
                              </>
                            ) : (
                              <button className="btn btn-light btn-small" type="button" onClick={() => setConfirmDeactivateId(s.id)}>
                                Tắt dịch vụ
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </>
  );
}

/** UC14 - owner: Trường. */
export function FacilityStaffPage() {
  return <ComingSoon useCase="UC14" title="Nhân viên và ca làm việc" />;
}
