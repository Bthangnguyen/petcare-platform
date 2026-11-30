import type { Db } from '../../db/database';
import type { Facility, Service } from './facility.repository';

const mapFacility = (r: any): Facility => ({
  id: r.id,
  ownerId: r.owner_id,
  name: r.name,
  address: r.address,
  area: r.area,
  phone: r.phone,
  description: r.description,
  openingHours: r.opening_hours,
  status: r.status,
  ownerSuspended: !!r.owner_suspended,
});

const mapService = (r: any): Service => ({
  id: r.id,
  facilityId: r.facility_id,
  name: r.name,
  type: r.type,
  durationMinutes: r.duration_minutes,
  price: r.price,
  capacity: r.capacity,
  description: r.description,
  active: !!r.active,
});

/** Repository for facility owner management operations (UC13 services). */
export class FacilityManagementRepository {
  constructor(private readonly db: Db) {}

  findFacilityById(id: string): Facility | undefined {
    const r = this.db.prepare('SELECT * FROM facilities WHERE id = ?').get(id);
    return r ? mapFacility(r) : undefined;
  }

  findFacilitiesByOwner(ownerId: string): Facility[] {
    return this.db.prepare('SELECT * FROM facilities WHERE owner_id = ? ORDER BY name').all(ownerId).map(mapFacility);
  }

  findServicesByFacility(facilityId: string): Service[] {
    return this.db
      .prepare('SELECT * FROM services WHERE facility_id = ? ORDER BY active DESC, price ASC, name ASC')
      .all(facilityId)
      .map(mapService);
  }

  findServicesByOwner(ownerId: string): Service[] {
    return this.db
      .prepare(
        `SELECT s.* FROM services s
         JOIN facilities f ON f.id = s.facility_id
         WHERE f.owner_id = ?
         ORDER BY f.name ASC, s.active DESC, s.price ASC, s.name ASC`,
      )
      .all(ownerId)
      .map(mapService);
  }

  findServiceById(id: string): Service | undefined {
    const r = this.db.prepare('SELECT * FROM services WHERE id = ?').get(id);
    return r ? mapService(r) : undefined;
  }

  findServiceByName(facilityId: string, name: string, excludeId?: string): Service | undefined {
    const sql = excludeId
      ? 'SELECT * FROM services WHERE facility_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id <> ?'
      : 'SELECT * FROM services WHERE facility_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))';
    const r = excludeId ? this.db.prepare(sql).get(facilityId, name, excludeId) : this.db.prepare(sql).get(facilityId, name);
    return r ? mapService(r) : undefined;
  }

  insertService(s: Service): void {
    this.db
      .prepare(
        `INSERT INTO services (id, facility_id, name, type, duration_minutes, price, capacity, description, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(s.id, s.facilityId, s.name, s.type, s.durationMinutes, s.price, s.capacity, s.description, s.active ? 1 : 0);
  }

  updateService(s: Service): void {
    this.db
      .prepare(
        `UPDATE services
         SET name = ?, type = ?, duration_minutes = ?, price = ?, capacity = ?, description = ?
         WHERE id = ?`,
      )
      .run(s.name, s.type, s.durationMinutes, s.price, s.capacity, s.description, s.id);
  }

  deactivateService(id: string): void {
    this.db.prepare('UPDATE services SET active = 0 WHERE id = ?').run(id);
  }
}
