import type { Db } from '../../db/database';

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
}

const columns = `id, pet_id AS petId, booking_id AS bookingId, facility_id AS facilityId,
  staff_id AS staffId, service_name AS serviceName, service_date AS serviceDate, findings, notes,
  recommendations, status, version, created_at AS createdAt, updated_at AS updatedAt`;

export class StaffResultRepository {
  constructor(private readonly db: Db) {}

  find(bookingId: string): StaffResult | undefined {
    return this.db.prepare(`SELECT ${columns} FROM health_records WHERE booking_id = ?`).get(bookingId) as StaffResult | undefined;
  }

  history(petId: string): StaffResult[] {
    return this.db.prepare(`SELECT ${columns} FROM health_records WHERE pet_id = ? AND status = 'SUBMITTED'
      ORDER BY service_date DESC, created_at DESC, id DESC`).all(petId) as StaffResult[];
  }

  save(result: StaffResult): void {
    this.db.prepare(`INSERT INTO health_records (id, pet_id, booking_id, facility_id, staff_id, service_name,
      service_date, findings, notes, recommendations, status, version, created_at, updated_at)
      VALUES (@id, @petId, @bookingId, @facilityId, @staffId, @serviceName, @serviceDate, @findings,
        @notes, @recommendations, @status, @version, @createdAt, @updatedAt)
      ON CONFLICT(booking_id) DO UPDATE SET staff_id=excluded.staff_id, findings=excluded.findings,
        notes=excluded.notes, recommendations=excluded.recommendations, status=excluded.status,
        version=excluded.version, updated_at=excluded.updated_at`).run(result);
  }
}
