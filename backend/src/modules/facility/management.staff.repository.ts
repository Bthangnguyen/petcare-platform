import type { Db } from '../../db/database';
import type { Facility, Service, Shift, StaffMember } from './facility.repository';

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

const mapStaff = (r: any): StaffMember => ({
  id: r.id,
  facilityId: r.facility_id,
  userId: r.user_id,
  name: r.name,
  position: r.position,
});

const mapShift = (r: any): Shift => ({
  id: r.id,
  staffId: r.staff_id,
  weekday: r.weekday,
  startTime: r.start_time,
  endTime: r.end_time,
});

/** Repository for UC14 (staff members, assigned services and weekly shifts). */
export class StaffManagementRepository {
  constructor(private readonly db: Db) {}

  inTransaction<T>(fn: () => T): T {
    return this.db.transaction(fn).immediate();
  }

  findFacilityById(id: string): Facility | undefined {
    const r = this.db.prepare('SELECT * FROM facilities WHERE id = ?').get(id);
    return r ? mapFacility(r) : undefined;
  }

  findFacilitiesByOwner(ownerId: string): Facility[] {
    return this.db.prepare('SELECT * FROM facilities WHERE owner_id = ? ORDER BY name').all(ownerId).map(mapFacility);
  }

  findServicesByFacility(facilityId: string): Service[] {
    return this.db.prepare('SELECT * FROM services WHERE facility_id = ? ORDER BY active DESC, name ASC').all(facilityId).map(mapService);
  }

  findStaffByFacility(facilityId: string): StaffMember[] {
    return this.db.prepare('SELECT * FROM staff_members WHERE facility_id = ? ORDER BY name ASC').all(facilityId).map(mapStaff);
  }

  findStaffByOwner(ownerId: string): StaffMember[] {
    return this.db
      .prepare(
        `SELECT s.* FROM staff_members s
         JOIN facilities f ON f.id = s.facility_id
         WHERE f.owner_id = ?
         ORDER BY f.name ASC, s.name ASC`,
      )
      .all(ownerId)
      .map(mapStaff);
  }

  findStaffById(id: string): StaffMember | undefined {
    const r = this.db.prepare('SELECT * FROM staff_members WHERE id = ?').get(id);
    return r ? mapStaff(r) : undefined;
  }

  findServicesOfStaff(staffId: string): Service[] {
    return this.db
      .prepare(
        `SELECT sv.* FROM services sv
         JOIN staff_services ss ON ss.service_id = sv.id
         WHERE ss.staff_id = ?
         ORDER BY sv.name ASC`,
      )
      .all(staffId)
      .map(mapService);
  }

  findShiftsByStaff(staffId: string): Shift[] {
    return this.db
      .prepare('SELECT * FROM shifts WHERE staff_id = ? ORDER BY weekday ASC, start_time ASC')
      .all(staffId)
      .map(mapShift);
  }

  findShiftsByStaffAndWeekday(staffId: string, weekday: number): Shift[] {
    return this.db
      .prepare('SELECT * FROM shifts WHERE staff_id = ? AND weekday = ? ORDER BY start_time ASC')
      .all(staffId, weekday)
      .map(mapShift);
  }

  findShiftById(id: string): Shift | undefined {
    const r = this.db.prepare('SELECT * FROM shifts WHERE id = ?').get(id);
    return r ? mapShift(r) : undefined;
  }

  insertStaff(member: StaffMember, serviceIds: string[]): void {
    const tx = this.db.transaction(() => {
      this.db
        .prepare('INSERT INTO staff_members (id, facility_id, user_id, name, position) VALUES (?, ?, ?, ?, ?)')
        .run(member.id, member.facilityId, member.userId, member.name, member.position);
      const link = this.db.prepare('INSERT INTO staff_services (staff_id, service_id) VALUES (?, ?)');
      for (const sid of serviceIds) {
        link.run(member.id, sid);
      }
    });
    tx();
  }

  deleteStaff(staffId: string): void {
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM shifts WHERE staff_id = ?').run(staffId);
      this.db.prepare('DELETE FROM staff_services WHERE staff_id = ?').run(staffId);
      this.db.prepare('DELETE FROM staff_members WHERE id = ?').run(staffId);
    });
    tx();
  }

  insertShift(shift: Shift): void {
    this.db
      .prepare('INSERT INTO shifts (id, staff_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?, ?)')
      .run(shift.id, shift.staffId, shift.weekday, shift.startTime, shift.endTime);
  }

  deleteShift(shiftId: string): void {
    this.db.prepare('DELETE FROM shifts WHERE id = ?').run(shiftId);
  }
}
