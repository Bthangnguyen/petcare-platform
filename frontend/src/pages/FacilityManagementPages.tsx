import { useEffect, useRef, useState, type FormEvent } from 'react';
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

interface ServicesSnapshot {
  facilityId: string;
  items: ManagedService[];
}

interface EditingServiceTarget {
  id: string;
  facilityId: string;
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
  const [servicesSnapshot, setServicesSnapshot] = useState<ServicesSnapshot | null>(null);
  const [loadingServices, setLoadingServices] = useState(false);
  const [servicesLoadFailed, setServicesLoadFailed] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');

  const [editingService, setEditingService] = useState<EditingServiceTarget | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ServiceFormState>(EMPTY_FORM);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const selectedFacilityIdRef = useRef('');
  const selectionGenerationRef = useRef(0);
  const loadRequestSeqRef = useRef(0);
  const mutatingRef = useRef(false);
  const mutationTokenRef = useRef(0);

  const isMutating = saving || deactivatingId !== null;

  function isCurrentSelection(targetFacilityId: string, expectedGeneration: number) {
    return (
      mountedRef.current &&
      targetFacilityId !== '' &&
      targetFacilityId === selectedFacilityIdRef.current &&
      expectedGeneration === selectionGenerationRef.current
    );
  }

  function mergeServiceIntoSnapshot(targetFacilityId: string, service: ManagedService) {
    if (service.facilityId !== targetFacilityId) return;
    setServicesSnapshot((prev) => {
      const base = prev && prev.facilityId === targetFacilityId ? prev.items : [];
      const exists = base.some((item) => item.id === service.id);
      const nextItems = exists ? base.map((item) => (item.id === service.id ? service : item)) : [...base, service];
      nextItems.sort((a, b) => Number(b.active) - Number(a.active) || a.price - b.price || a.name.localeCompare(b.name, 'vi'));
      return { facilityId: targetFacilityId, items: nextItems };
    });
  }

  async function loadServices(targetFacilityId: string, expectedGeneration = selectionGenerationRef.current) {
    if (!isCurrentSelection(targetFacilityId, expectedGeneration)) return;

    const requestSeq = ++loadRequestSeqRef.current;
    setLoadingServices(true);
    setServicesLoadFailed(false);
    setError(null);

    try {
      const list = await get<ManagedService[]>(`/facility-owner/services?facilityId=${encodeURIComponent(targetFacilityId)}`);
      if (!isCurrentSelection(targetFacilityId, expectedGeneration) || requestSeq !== loadRequestSeqRef.current) {
        return;
      }
      setServicesSnapshot({
        facilityId: targetFacilityId,
        items: list.filter((s) => s.facilityId === targetFacilityId),
      });
    } catch (e) {
      if (!isCurrentSelection(targetFacilityId, expectedGeneration) || requestSeq !== loadRequestSeqRef.current) {
        return;
      }
      setServicesLoadFailed(true);
      setError(e);
    } finally {
      if (isCurrentSelection(targetFacilityId, expectedGeneration) && requestSeq === loadRequestSeqRef.current) {
        setLoadingServices(false);
      }
    }
  }

  function selectFacility(nextFacilityId: string) {
    selectedFacilityIdRef.current = nextFacilityId;
    selectionGenerationRef.current += 1;
    loadRequestSeqRef.current += 1;
    mutatingRef.current = false;
    mutationTokenRef.current += 1;
    const nextGeneration = selectionGenerationRef.current;

    setFacilityId(nextFacilityId);
    setServicesSnapshot(null);
    setServicesLoadFailed(false);
    setShowForm(false);
    setEditingService(null);
    setFields({});
    setSaving(false);
    setConfirmDeactivateId(null);
    setDeactivatingId(null);
    setMessage('');
    setError(null);

    if (nextFacilityId) {
      void loadServices(nextFacilityId, nextGeneration);
    } else {
      setLoadingServices(false);
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    get<OwnerFacility[]>('/facility-owner/facilities')
      .then((list) => {
        if (!active || !mountedRef.current) return;
        setFacilities(list);
        if (list.length > 0) {
          selectFacility(list[0].id);
        }
      })
      .catch((err) => {
        if (active && mountedRef.current) setError(err);
      });
    return () => {
      active = false;
      mountedRef.current = false;
    };
  }, []);

  function openCreate() {
    if (mutatingRef.current || !selectedFacilityIdRef.current) return;
    setEditingService(null);
    setConfirmDeactivateId(null);
    setForm(EMPTY_FORM);
    setFields({});
    setError(null);
    setMessage('');
    setShowForm(true);
  }

  function openEdit(s: ManagedService) {
    if (mutatingRef.current || !selectedFacilityIdRef.current || s.facilityId !== selectedFacilityIdRef.current) return;
    setEditingService({ id: s.id, facilityId: s.facilityId });
    setConfirmDeactivateId(null);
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
    if (mutatingRef.current) return;
    const targetFacilityId = selectedFacilityIdRef.current;
    const startGeneration = selectionGenerationRef.current;
    if (!targetFacilityId) return;
    if (editingService && editingService.facilityId !== targetFacilityId) return;

    mutatingRef.current = true;
    const mutationToken = ++mutationTokenRef.current;
    setSaving(true);
    setError(null);
    setFields({});
    setMessage('');

    const payload = {
      name: form.name,
      type: form.type,
      price: form.price === '' ? null : Number(form.price),
      durationMinutes: form.type === 'BOARDING' ? null : form.durationMinutes === '' ? null : Number(form.durationMinutes),
      capacity: form.type === 'BOARDING' ? (form.capacity === '' ? null : Number(form.capacity)) : null,
      description: form.description,
    };

    try {
      const saved = editingService
        ? await put<ManagedService>(`/facility-owner/services/${editingService.id}`, { ...payload, facilityId: targetFacilityId })
        : await post<ManagedService>('/facility-owner/services', { ...payload, facilityId: targetFacilityId });
      if (!isCurrentSelection(targetFacilityId, startGeneration)) return;

      mergeServiceIntoSnapshot(targetFacilityId, saved);
      setMessage(
        editingService
          ? 'Đã cập nhật dịch vụ. Giá của các lịch hẹn đã đặt trước đó không bị thay đổi.'
          : 'Đã thêm dịch vụ mới.',
      );
      setShowForm(false);
      setEditingService(null);
      await loadServices(targetFacilityId, startGeneration);
    } catch (err) {
      if (!isCurrentSelection(targetFacilityId, startGeneration)) return;
      if (err instanceof ApiError) {
        setFields(err.fields);
      }
      setError(err);
    } finally {
      if (mutationTokenRef.current === mutationToken) {
        mutatingRef.current = false;
      }
      if (isCurrentSelection(targetFacilityId, startGeneration)) {
        setSaving(false);
      }
    }
  }

  async function handleDeactivate(s: ManagedService) {
    if (mutatingRef.current) return;
    const targetFacilityId = selectedFacilityIdRef.current;
    const startGeneration = selectionGenerationRef.current;
    if (!targetFacilityId || s.facilityId !== targetFacilityId) return;

    mutatingRef.current = true;
    const mutationToken = ++mutationTokenRef.current;
    setDeactivatingId(s.id);
    setError(null);
    setMessage('');
    try {
      const deactivated = await post<ManagedService>(`/facility-owner/services/${s.id}/deactivate`, { facilityId: targetFacilityId });
      if (!isCurrentSelection(targetFacilityId, startGeneration)) return;

      mergeServiceIntoSnapshot(targetFacilityId, deactivated);
      setConfirmDeactivateId(null);
      setMessage(`Đã tắt dịch vụ "${s.name}". Dịch vụ không còn hiển thị khi tìm kiếm hoặc đặt lịch mới.`);
      await loadServices(targetFacilityId, startGeneration);
    } catch (err) {
      if (!isCurrentSelection(targetFacilityId, startGeneration)) return;
      setConfirmDeactivateId(null);
      setError(err);
    } finally {
      if (mutationTokenRef.current === mutationToken) {
        mutatingRef.current = false;
      }
      if (isCurrentSelection(targetFacilityId, startGeneration)) {
        setDeactivatingId(null);
      }
    }
  }

  if (!facilities) return error ? <ErrorBox error={error} /> : <Spinner />;

  const selectedFacility = facilities.find((f) => f.id === facilityId);
  const visibleServices =
    servicesSnapshot && servicesSnapshot.facilityId === facilityId
      ? servicesSnapshot.items.filter((s) => s.facilityId === facilityId)
      : null;
  const canShowForm = showForm && (!editingService || editingService.facilityId === facilityId);

  return (
    <>
      <PageTitle title="Dịch vụ của cơ sở">
        {facilityId && (
          <button className="btn" type="button" onClick={openCreate} disabled={isMutating}>
            + Thêm dịch vụ
          </button>
        )}
      </PageTitle>

      {message && <Alert kind="success">{message}</Alert>}
      {error ? (
        <div>
          <ErrorBox error={error} />
          {servicesLoadFailed && visibleServices && facilityId && (
            <div className="actions" style={{ marginTop: 0, marginBottom: '1rem' }}>
              <button
                className="btn btn-light btn-small"
                type="button"
                disabled={loadingServices || isMutating}
                onClick={() => void loadServices(facilityId)}
              >
                Tải lại danh sách
              </button>
            </div>
          )}
        </div>
      ) : null}

      {facilities.length === 0 ? (
        <div className="card">
          <p className="muted">Bạn chưa có cơ sở nào để quản lý dịch vụ.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="filters">
              <Field label="Chọn cơ sở" htmlFor="facility-select">
                <select id="facility-select" value={facilityId} onChange={(e) => selectFacility(e.target.value)}>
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

          {canShowForm && (
            <form className="card" onSubmit={handleSubmit} noValidate>
              <h2>{editingService ? 'Sửa dịch vụ' : 'Thêm dịch vụ mới'}</h2>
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
                    min={0}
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
                      min={0}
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
                <button className="btn" type="submit" disabled={isMutating}>
                  {saving ? 'Đang lưu...' : editingService ? 'Lưu thay đổi' : 'Thêm dịch vụ'}
                </button>
                <button
                  className="btn btn-light"
                  type="button"
                  disabled={isMutating}
                  onClick={() => {
                    if (mutatingRef.current) return;
                    setShowForm(false);
                    setEditingService(null);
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
            {loadingServices ? (
              <Spinner />
            ) : !visibleServices ? (
              <div className="actions" style={{ marginTop: 0 }}>
                <p className="muted">Không thể tải danh sách dịch vụ của cơ sở đang chọn.</p>
                <button
                  className="btn btn-light btn-small"
                  type="button"
                  disabled={loadingServices || isMutating}
                  onClick={() => void loadServices(facilityId)}
                >
                  Thử lại
                </button>
              </div>
            ) : visibleServices.length === 0 ? (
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
                  {visibleServices.map((s) => (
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
                          <button className="btn btn-light btn-small" type="button" disabled={isMutating} onClick={() => openEdit(s)}>
                            Sửa
                          </button>
                          {s.active &&
                            (confirmDeactivateId === s.id ? (
                              <>
                                <button
                                  className="btn btn-danger btn-small"
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => handleDeactivate(s)}
                                >
                                  {deactivatingId === s.id ? 'Đang tắt...' : 'Xác nhận tắt'}
                                </button>
                                <button
                                  className="btn btn-light btn-small"
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => {
                                    if (!mutatingRef.current) setConfirmDeactivateId(null);
                                  }}
                                >
                                  Không
                                </button>
                              </>
                            ) : (
                              <button
                                className="btn btn-light btn-small"
                                type="button"
                                disabled={isMutating}
                                onClick={() => {
                                  if (!mutatingRef.current && s.facilityId === selectedFacilityIdRef.current) {
                                    setConfirmDeactivateId(s.id);
                                  }
                                }}
                              >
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
