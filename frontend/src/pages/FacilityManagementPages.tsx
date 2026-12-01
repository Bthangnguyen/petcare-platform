import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, api, get, post, put } from '../api';
import { Alert, ErrorBox, Field, PageTitle, Spinner } from '../components/ui';
import { TYPE_LABEL, WEEKDAY, formatMoney } from '../format';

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

interface FacilityServiceOption {
  id: string;
  name: string;
  type: 'GROOMING' | 'VETERINARY' | 'BOARDING';
  active: boolean;
}

interface StaffShift {
  id: string;
  staffId: string;
  weekday: number;
  startTime: string;
  endTime: string;
}

interface StaffDetail {
  id: string;
  facilityId: string;
  userId: string | null;
  name: string;
  position: 'GROOMER' | 'VETERINARIAN';
  email: string | null;
  phone: string | null;
  services: { id: string; name: string; type: string }[];
  shifts: StaffShift[];
}

interface FacilityStaffData {
  facilityId: string;
  staff: StaffDetail[];
  services: FacilityServiceOption[];
}

const POSITION_LABEL: Record<string, string> = {
  GROOMER: 'Nhân viên chải chuốt (Groomer)',
  VETERINARIAN: 'Bác sĩ thú y (Veterinarian)',
};

const EMPTY_STAFF_FORM = {
  name: '',
  email: '',
  phone: '',
  position: 'GROOMER' as 'GROOMER' | 'VETERINARIAN',
  serviceIds: [] as string[],
};

const DEFAULT_SHIFT_FORM = { weekday: '1', startTime: '08:00', endTime: '12:00' };

function normalizeStaffFields(err: ApiError): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(err.fields)) {
    if (key === 'serviceIds' || key.startsWith('serviceIds.')) {
      if (!normalized.serviceIds) normalized.serviceIds = value;
    } else {
      normalized[key] = value;
    }
  }
  if (err.code === 'EMAIL_TAKEN') {
    normalized.email = err.message;
  }
  return normalized;
}

/** UC14 - owner: Trường. Manage staff members, weekly shifts and staff accounts. */
export function FacilityStaffPage() {
  const [facilities, setFacilities] = useState<OwnerFacility[] | null>(null);
  const [loadingFacilities, setLoadingFacilities] = useState(true);
  const [facilitiesError, setFacilitiesError] = useState<unknown>(null);

  const [facilityId, setFacilityId] = useState('');
  const [facilityData, setFacilityData] = useState<FacilityStaffData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadWarning, setReloadWarning] = useState('');

  const [error, setError] = useState<unknown>(null);
  const [cardError, setCardError] = useState<{ staffId: string; error: unknown } | null>(null);
  const [message, setMessage] = useState('');

  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF_FORM);
  const [staffFields, setStaffFields] = useState<Record<string, string>>({});
  const [savingStaff, setSavingStaff] = useState(false);

  const [shiftStaffId, setShiftStaffId] = useState<string | null>(null);
  const [shiftForm, setShiftForm] = useState(DEFAULT_SHIFT_FORM);
  const [shiftFields, setShiftFields] = useState<Record<string, string>>({});
  const [savingShift, setSavingShift] = useState(false);

  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);
  const [deletingStaffId, setDeletingStaffId] = useState<string | null>(null);
  const [deletingShiftId, setDeletingShiftId] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const selectedFacilityRef = useRef('');
  const facilitiesSeqRef = useRef(0);
  const loadSeqRef = useRef(0);
  const mutatingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function loadFacilities() {
    const seq = ++facilitiesSeqRef.current;
    setLoadingFacilities(true);
    setFacilitiesError(null);
    try {
      const list = await get<OwnerFacility[]>('/facility-owner/facilities');
      if (!mountedRef.current || seq !== facilitiesSeqRef.current) return;
      setFacilities(list);
      if (list.length > 0) {
        const firstId = list[0].id;
        selectedFacilityRef.current = firstId;
        setFacilityId(firstId);
      }
    } catch (err) {
      if (!mountedRef.current || seq !== facilitiesSeqRef.current) return;
      setFacilitiesError(err);
    } finally {
      if (mountedRef.current && seq === facilitiesSeqRef.current) {
        setLoadingFacilities(false);
      }
    }
  }

  useEffect(() => {
    loadFacilities();
  }, []);

  async function loadFacilityData(targetFacilityId: string, opts?: { afterMutation?: boolean }) {
    if (!targetFacilityId) return;
    const afterMutation = !!opts?.afterMutation;
    const seq = ++loadSeqRef.current;
    if (!afterMutation) setLoading(true);
    setLoadError(null);
    setReloadWarning('');
    try {
      const [staff, options] = await Promise.all([
        get<StaffDetail[]>(`/facility-owner/staff?facilityId=${encodeURIComponent(targetFacilityId)}`),
        get<{ services: FacilityServiceOption[] }>(`/facility-owner/staff/options?facilityId=${encodeURIComponent(targetFacilityId)}`),
      ]);
      if (!mountedRef.current || seq !== loadSeqRef.current || selectedFacilityRef.current !== targetFacilityId) {
        return;
      }
      setFacilityData({ facilityId: targetFacilityId, staff, services: options.services });
    } catch (e) {
      if (!mountedRef.current || seq !== loadSeqRef.current || selectedFacilityRef.current !== targetFacilityId) {
        return;
      }
      if (afterMutation) {
        setMessage('');
        setReloadWarning('Thao tác đã hoàn tất nhưng không thể tải lại danh sách mới nhất. Vui lòng thử lại.');
      } else {
        setFacilityData(null);
        setLoadError(e);
      }
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (facilityId) {
      selectedFacilityRef.current = facilityId;
      loadFacilityData(facilityId);
    }
  }, [facilityId]);

  function handleSelectFacility(nextId: string) {
    if (nextId === selectedFacilityRef.current) return;
    selectedFacilityRef.current = nextId;
    loadSeqRef.current += 1;
    setFacilityId(nextId);
    setFacilityData(null);
    setLoadError(null);
    setReloadWarning('');
    setShowAddStaff(false);
    setStaffForm(EMPTY_STAFF_FORM);
    setStaffFields({});
    setShiftStaffId(null);
    setShiftForm(DEFAULT_SHIFT_FORM);
    setShiftFields({});
    setConfirmDeleteStaffId(null);
    setError(null);
    setCardError(null);
    setMessage('');
  }

  function toggleService(sid: string) {
    setStaffForm((prev) => ({
      ...prev,
      serviceIds: prev.serviceIds.includes(sid) ? prev.serviceIds.filter((x) => x !== sid) : [...prev.serviceIds, sid],
    }));
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    const targetFacilityId = selectedFacilityRef.current;
    if (!targetFacilityId || mutatingRef.current) return;
    mutatingRef.current = true;
    setSavingStaff(true);
    setError(null);
    setCardError(null);
    setReloadWarning('');
    setMessage('');
    setStaffFields({});
    try {
      await post('/facility-owner/staff', {
        facilityId: targetFacilityId,
        name: staffForm.name,
        email: staffForm.email,
        phone: staffForm.phone,
        position: staffForm.position,
        serviceIds: staffForm.serviceIds,
      });
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      setMessage('Đã thêm nhân viên và gửi thông tin đăng nhập (mật khẩu tạm) qua hộp thư giả lập (/api/dev/outbox).');
      setShowAddStaff(false);
      setStaffForm(EMPTY_STAFF_FORM);
      await loadFacilityData(targetFacilityId, { afterMutation: true });
    } catch (err) {
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      if (err instanceof ApiError) {
        setStaffFields(normalizeStaffFields(err));
      }
      setError(err);
    } finally {
      mutatingRef.current = false;
      if (mountedRef.current) setSavingStaff(false);
    }
  }

  async function handleDeleteStaff(st: StaffDetail) {
    const targetFacilityId = st.facilityId;
    if (targetFacilityId !== selectedFacilityRef.current || mutatingRef.current) return;
    mutatingRef.current = true;
    setDeletingStaffId(st.id);
    setError(null);
    setCardError(null);
    setReloadWarning('');
    setMessage('');
    try {
      await api('DELETE', `/facility-owner/staff/${st.id}`);
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      setConfirmDeleteStaffId(null);
      setMessage(`Đã xóa nhân viên "${st.name}".`);
      await loadFacilityData(targetFacilityId, { afterMutation: true });
    } catch (err) {
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      setConfirmDeleteStaffId(null);
      setCardError({ staffId: st.id, error: err });
    } finally {
      mutatingRef.current = false;
      if (mountedRef.current) setDeletingStaffId(null);
    }
  }

  async function handleAddShift(e: FormEvent, st: StaffDetail) {
    e.preventDefault();
    const targetFacilityId = st.facilityId;
    if (targetFacilityId !== selectedFacilityRef.current || mutatingRef.current) return;
    mutatingRef.current = true;
    setSavingShift(true);
    setError(null);
    setCardError(null);
    setReloadWarning('');
    setMessage('');
    setShiftFields({});
    try {
      await post(`/facility-owner/staff/${st.id}/shifts`, {
        weekday: Number(shiftForm.weekday),
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
      });
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      setMessage('Đã thêm ca làm việc hằng tuần.');
      setShiftStaffId(null);
      await loadFacilityData(targetFacilityId, { afterMutation: true });
    } catch (err) {
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      if (err instanceof ApiError) {
        setShiftFields({ ...err.fields, ...(err.code === 'SHIFT_OVERLAP' ? { startTime: 'Trùng với ca làm hiện có.' } : {}) });
      }
      setCardError({ staffId: st.id, error: err });
    } finally {
      mutatingRef.current = false;
      if (mountedRef.current) setSavingShift(false);
    }
  }

  async function handleDeleteShift(st: StaffDetail, shift: StaffShift) {
    const targetFacilityId = st.facilityId;
    if (targetFacilityId !== selectedFacilityRef.current || mutatingRef.current) return;
    mutatingRef.current = true;
    setDeletingShiftId(shift.id);
    setError(null);
    setCardError(null);
    setReloadWarning('');
    setMessage('');
    try {
      await api('DELETE', `/facility-owner/shifts/${shift.id}`);
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      setMessage(`Đã xóa ca ${WEEKDAY[shift.weekday]} (${shift.startTime} - ${shift.endTime}).`);
      await loadFacilityData(targetFacilityId, { afterMutation: true });
    } catch (err) {
      if (!mountedRef.current || selectedFacilityRef.current !== targetFacilityId) return;
      setCardError({ staffId: st.id, error: err });
    } finally {
      mutatingRef.current = false;
      if (mountedRef.current) setDeletingShiftId(null);
    }
  }

  if (!facilities) {
    if (loadingFacilities) return <Spinner />;
    return (
      <>
        <PageTitle title="Nhân viên và ca làm việc" />
        <ErrorBox error={facilitiesError} />
        <div className="actions">
          <button className="btn btn-light" type="button" onClick={loadFacilities}>
            Thử lại
          </button>
        </div>
      </>
    );
  }

  const isMutating = savingStaff || savingShift || deletingStaffId !== null || deletingShiftId !== null;
  const activeData = facilityData && facilityData.facilityId === facilityId ? facilityData : null;
  const staffList = activeData ? activeData.staff : null;
  const serviceOptions = activeData ? activeData.services : [];

  return (
    <>
      <PageTitle title="Nhân viên và ca làm việc">
        {facilityId && (
          <button
            className="btn"
            type="button"
            disabled={!activeData || isMutating}
            onClick={() => {
              setShowAddStaff((v) => !v);
              setStaffFields({});
              setError(null);
              setCardError(null);
              setMessage('');
            }}
          >
            {showAddStaff ? 'Đóng biểu mẫu' : '+ Thêm nhân viên'}
          </button>
        )}
      </PageTitle>

      {message && <Alert kind="success">{message}</Alert>}
      {reloadWarning && (
        <Alert kind="warning">
          <span>{reloadWarning}</span>{' '}
          <button className="btn btn-light btn-small" type="button" disabled={isMutating} onClick={() => loadFacilityData(facilityId)}>
            Thử lại
          </button>
        </Alert>
      )}
      <ErrorBox error={error} />

      {facilities.length === 0 ? (
        <div className="card">
          <p className="muted">Bạn chưa có cơ sở nào để quản lý nhân viên.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="filters">
              <Field label="Chọn cơ sở" htmlFor="staff-facility-select">
                <select id="staff-facility-select" value={facilityId} onChange={(e) => handleSelectFacility(e.target.value)}>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({FACILITY_STATUS_LABEL[f.status] ?? f.status})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          {showAddStaff && activeData && (
            <form className="card" onSubmit={handleCreateStaff} noValidate>
              <h2>Thêm nhân viên mới</h2>
              <p className="muted">Hệ thống sẽ tự động tạo tài khoản nhân viên (vai trò STAFF) với mật khẩu tạm và gửi qua hộp thư giả lập.</p>
              <div className="grid-2">
                <Field label="Họ và tên" htmlFor="staff-name" error={staffFields.name}>
                  <input
                    id="staff-name"
                    type="text"
                    value={staffForm.name}
                    aria-invalid={!!staffFields.name}
                    aria-describedby={staffFields.name ? 'staff-name-error' : undefined}
                    onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                    placeholder="Ví dụ: Nguyễn Minh Tuấn"
                  />
                </Field>
                <Field label="Vị trí" htmlFor="staff-position" error={staffFields.position}>
                  <select
                    id="staff-position"
                    value={staffForm.position}
                    aria-invalid={!!staffFields.position}
                    aria-describedby={staffFields.position ? 'staff-position-error' : undefined}
                    onChange={(e) => setStaffForm({ ...staffForm, position: e.target.value as 'GROOMER' | 'VETERINARIAN' })}
                  >
                    <option value="GROOMER">Nhân viên chải chuốt (Groomer)</option>
                    <option value="VETERINARIAN">Bác sĩ thú y (Veterinarian)</option>
                  </select>
                </Field>
              </div>
              <div className="grid-2">
                <Field label="E-mail tài khoản" htmlFor="staff-email" error={staffFields.email}>
                  <input
                    id="staff-email"
                    type="email"
                    value={staffForm.email}
                    aria-invalid={!!staffFields.email}
                    aria-describedby={staffFields.email ? 'staff-email-error' : undefined}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    placeholder="nhanvien@example.com"
                  />
                </Field>
                <Field label="Số điện thoại" htmlFor="staff-phone" error={staffFields.phone}>
                  <input
                    id="staff-phone"
                    type="tel"
                    value={staffForm.phone}
                    aria-invalid={!!staffFields.phone}
                    aria-describedby={staffFields.phone ? 'staff-phone-error' : undefined}
                    onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                    placeholder="0901234567"
                  />
                </Field>
              </div>
              <fieldset
                aria-invalid={!!staffFields.serviceIds || undefined}
                aria-describedby={staffFields.serviceIds ? 'staff-services-error' : undefined}
              >
                <legend>Dịch vụ nhân viên đảm nhận</legend>
                {serviceOptions.length === 0 ? (
                  <p className="muted">Cơ sở chưa có dịch vụ nào.</p>
                ) : (
                  serviceOptions.map((sv) => (
                    <label className="radio" key={sv.id}>
                      <input
                        type="checkbox"
                        checked={staffForm.serviceIds.includes(sv.id)}
                        onChange={() => toggleService(sv.id)}
                      />
                      <span>
                        {sv.name} ({TYPE_LABEL[sv.type] ?? sv.type}){!sv.active ? ' - Đã tắt' : ''}
                      </span>
                    </label>
                  ))
                )}
                {staffFields.serviceIds && (
                  <small className="error-text" id="staff-services-error">
                    {staffFields.serviceIds}
                  </small>
                )}
              </fieldset>
              <div className="actions">
                <button className="btn" type="submit" disabled={isMutating}>
                  {savingStaff ? 'Đang tạo...' : 'Tạo nhân viên & tài khoản'}
                </button>
                <button
                  className="btn btn-light"
                  type="button"
                  disabled={isMutating}
                  onClick={() => {
                    setShowAddStaff(false);
                    setStaffFields({});
                    setError(null);
                    setCardError(null);
                  }}
                >
                  Hủy
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <Spinner />
          ) : loadError ? (
            <div className="card">
              <ErrorBox error={loadError} />
              <div className="actions">
                <button className="btn btn-light" type="button" onClick={() => loadFacilityData(facilityId)}>
                  Thử lại
                </button>
              </div>
            </div>
          ) : !staffList ? (
            <Spinner />
          ) : staffList.length === 0 ? (
            <div className="card">
              <p className="muted">Cơ sở này chưa có nhân viên nào.</p>
            </div>
          ) : (
            staffList.map((st) => (
              <article className="card" key={st.id} data-testid="staff-card">
                <div className="row between">
                  <div>
                    <h3>{st.name}</h3>
                    <p className="muted">
                      {POSITION_LABEL[st.position] ?? st.position}
                      {st.email ? ` · ${st.email}` : ''}
                      {st.phone ? ` · ${st.phone}` : ''}
                    </p>
                  </div>
                  <div className="actions" style={{ marginTop: 0 }}>
                    <button
                      className="btn btn-light btn-small"
                      type="button"
                      disabled={isMutating}
                      onClick={() => {
                        const opening = shiftStaffId !== st.id;
                        setShiftStaffId(opening ? st.id : null);
                        setShiftForm(DEFAULT_SHIFT_FORM);
                        setShiftFields({});
                        setError(null);
                        setCardError(null);
                        if (opening) {
                          setMessage('');
                        }
                      }}
                    >
                      + Thêm ca làm
                    </button>
                    {confirmDeleteStaffId === st.id ? (
                      <>
                        <button
                          className="btn btn-danger btn-small"
                          type="button"
                          disabled={isMutating}
                          onClick={() => handleDeleteStaff(st)}
                        >
                          {deletingStaffId === st.id ? 'Đang xóa...' : 'Xác nhận xóa'}
                        </button>
                        <button
                          className="btn btn-light btn-small"
                          type="button"
                          disabled={isMutating}
                          onClick={() => setConfirmDeleteStaffId(null)}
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
                          setConfirmDeleteStaffId(st.id);
                          setCardError(null);
                        }}
                      >
                        Xóa nhân viên
                      </button>
                    )}
                  </div>
                </div>

                {cardError?.staffId === st.id && <ErrorBox error={cardError.error} />}

                <p>
                  <strong>Dịch vụ:</strong>{' '}
                  {st.services.length === 0 ? (
                    <span className="muted">Chưa gán dịch vụ</span>
                  ) : (
                    st.services.map((sv) => (
                      <span className="chip" key={sv.id}>
                        {sv.name}
                      </span>
                    ))
                  )}
                </p>

                {shiftStaffId === st.id && (
                  <form className="inline-form" onSubmit={(e) => handleAddShift(e, st)} noValidate style={{ marginBottom: '0.75rem', alignItems: 'flex-start' }}>
                    <Field label="Thứ trong tuần" htmlFor={`weekday-${st.id}`} error={shiftFields.weekday}>
                      <select
                        id={`weekday-${st.id}`}
                        value={shiftForm.weekday}
                        aria-invalid={!!shiftFields.weekday}
                        aria-describedby={shiftFields.weekday ? `weekday-${st.id}-error` : undefined}
                        onChange={(e) => setShiftForm({ ...shiftForm, weekday: e.target.value })}
                      >
                        {WEEKDAY.map((label, idx) => (
                          <option key={idx} value={String(idx)}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Giờ bắt đầu" htmlFor={`start-${st.id}`} error={shiftFields.startTime}>
                      <input
                        id={`start-${st.id}`}
                        type="time"
                        value={shiftForm.startTime}
                        aria-invalid={!!shiftFields.startTime}
                        aria-describedby={shiftFields.startTime ? `start-${st.id}-error` : undefined}
                        onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                      />
                    </Field>
                    <Field label="Giờ kết thúc" htmlFor={`end-${st.id}`} error={shiftFields.endTime}>
                      <input
                        id={`end-${st.id}`}
                        type="time"
                        value={shiftForm.endTime}
                        aria-invalid={!!shiftFields.endTime}
                        aria-describedby={shiftFields.endTime ? `end-${st.id}-error` : undefined}
                        onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                      />
                    </Field>
                    <div className="actions" style={{ marginTop: '1.75rem' }}>
                      <button className="btn btn-small" type="submit" disabled={isMutating}>
                        {savingShift ? 'Đang lưu...' : 'Lưu ca'}
                      </button>
                      <button
                        className="btn btn-light btn-small"
                        type="button"
                        disabled={isMutating}
                        onClick={() => {
                          setShiftStaffId(null);
                          setShiftFields({});
                          setError(null);
                          setCardError(null);
                        }}
                      >
                        Hủy
                      </button>
                    </div>
                  </form>
                )}

                <div>
                  <strong>Ca làm hằng tuần:</strong>
                  {st.shifts.length === 0 ? (
                    <p className="muted">Chưa có ca làm nào.</p>
                  ) : (
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Thứ</th>
                          <th>Khung giờ</th>
                          <th>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {st.shifts.map((sh) => (
                          <tr key={sh.id} data-testid="shift-row">
                            <td>{WEEKDAY[sh.weekday] ?? sh.weekday}</td>
                            <td>
                              {sh.startTime} - {sh.endTime}
                            </td>
                            <td>
                              <button
                                className="btn btn-light btn-small"
                                type="button"
                                disabled={isMutating}
                                onClick={() => handleDeleteShift(st, sh)}
                              >
                                {deletingShiftId === sh.id ? 'Đang xóa...' : 'Xóa ca'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </article>
            ))
          )}
        </>
      )}
    </>
  );
}
