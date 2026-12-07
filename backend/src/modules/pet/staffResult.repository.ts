import type { Db } from '../../db/database';

export interface DraftHealth {
  weightKg: number | null;
  vaccineName: string;
  vaccineDate: string;
  vaccineNextDueDate: string;
}

export interface StaffResult {
  id: string;
  petId: string;
  bookingId: string;
  facilityId: string;
  staffId: string;
  serviceName: string;
  serviceDate: string;
  findings: string;
  notes: string;
  recommendations: string;
  status: 'DRAFT' | 'SUBMITTED';
  version: number;
  createdAt: string;
  updatedAt: string;
  draftHealth?: DraftHealth;
}

const columns = `id, pet_id AS petId, booking_id AS bookingId, facility_id AS facilityId,
  staff_id AS staffId, service_name AS serviceName, service_date AS serviceDate, findings, notes,
  recommendations, status, version, created_at AS createdAt, updated_at AS updatedAt`;

export class StaffResultRepository {
  constructor(private readonly db: Db) {}

  find(bookingId: string): StaffResult | undefined {
    const result = this.db.prepare(`SELECT ${columns} FROM health_records WHERE booking_id = ?`).get(bookingId) as StaffResult | undefined;
    if (result?.status === 'DRAFT') {
      result.draftHealth = this.db.prepare(`SELECT weight_kg AS weightKg, vaccine_name AS vaccineName,
        vaccine_date AS vaccineDate, vaccine_next_due_date AS vaccineNextDueDate
        FROM health_record_drafts WHERE record_id = ?`).get(result.id) as DraftHealth | undefined;
    }
    return result;
  }

  saveDraftHealth(recordId: string, health: DraftHealth): void {
    this.db.prepare(`INSERT INTO health_record_drafts
      (record_id, weight_kg, vaccine_name, vaccine_date, vaccine_next_due_date)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(record_id) DO UPDATE SET
      weight_kg=excluded.weight_kg, vaccine_name=excluded.vaccine_name,
      vaccine_date=excluded.vaccine_date, vaccine_next_due_date=excluded.vaccine_next_due_date`)
      .run(recordId, health.weightKg, health.vaccineName, health.vaccineDate, health.vaccineNextDueDate);
  }

  clearDraftHealth(recordId: string): void {
    this.db.prepare('DELETE FROM health_record_drafts WHERE record_id = ?').run(recordId);
  }

  history(petId: string): StaffResult[] {
    return this.db.prepare(`SELECT ${columns} FROM health_records WHERE pet_id = ? AND status = 'SUBMITTED'
      ORDER BY service_date DESC, created_at DESC, id DESC`).all(petId) as StaffResult[];
  }

  firstSubmittedAt(result: StaffResult): string {
    if (result.version === 1) return result.updatedAt;
    const first = this.db.prepare('SELECT saved_at FROM health_record_versions WHERE record_id = ? AND version = 1')
      .get(result.id) as { saved_at: string } | undefined;
    if (!first) throw new Error('Missing initial result version');
    return first.saved_at;
  }

  archiveVersion(result: StaffResult): void {
    this.db.prepare(`INSERT INTO health_record_versions
      (id, record_id, version, findings, notes, recommendations, saved_by, saved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(`${result.id}:${result.version}`, result.id, result.version, result.findings,
        result.notes, result.recommendations, result.staffId, result.updatedAt);
  }

  save(result: StaffResult): void {
    this.db.prepare(`INSERT INTO health_records (id, pet_id, booking_id, facility_id, staff_id, service_name,
      service_date, findings, notes, recommendations, status, version, created_at, updated_at)
      VALUES (@id, @petId, @bookingId, @facilityId, @staffId, @serviceName, @serviceDate, @findings,
        @notes, @recommendations, @status, @version, @createdAt, @updatedAt)
      ON CONFLICT(booking_id) DO UPDATE SET staff_id=excluded.staff_id, findings=excluded.findings,
        notes=excluded.notes, recommendations=excluded.recommendations, status=excluded.status,
        version=excluded.version, updated_at=excluded.updated_at`).run({
          id: result.id, petId: result.petId, bookingId: result.bookingId, facilityId: result.facilityId,
          staffId: result.staffId, serviceName: result.serviceName, serviceDate: result.serviceDate,
          findings: result.findings, notes: result.notes, recommendations: result.recommendations,
          status: result.status, version: result.version, createdAt: result.createdAt, updatedAt: result.updatedAt,
        });
  }
}
