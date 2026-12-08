import type { Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { data, day, expect, facilityByName, login, note, petByName, send, shot, test, vn, windowOf } from './harness';

const DEMO = '/staff/results/uc16-demo-booking';
const SENT = 'Đã gửi kết quả cho chủ thú cưng.';
const CONFIRM_FIRST = 'Vui lòng xác nhận thông tin trước khi gửi.';

async function openResult(page: Page) {
  await login(page, 'hang.staff@example.com');
  await page.goto(DEMO);
  await expect(page.getByRole('heading', { name: /Milo · Tắm vệ sinh/ })).toBeVisible();
}
const findings = (page: Page) => page.getByLabel('Kết quả', { exact: true });
const submit = (page: Page) => page.getByRole('button', { name: 'Gửi kết quả' }).click();

test('TC-UC16-01 Submit a service result', async ({ page, browser, app }) => {
  await login(page, 'hang.staff@example.com');
  await page.goto('/staff');
  await expect(page.getByText('Milo · Tắm vệ sinh').first()).toBeVisible();
  await page.goto(DEMO);
  await findings(page).fill('Da và lông khỏe, tai sạch.');
  await page.getByLabel('Ghi chú').fill('Bé hợp tác tốt.');
  await page.getByLabel('Khuyến nghị').fill('Tắm lại sau 2 tuần.');
  await page.getByLabel('Cân nặng (kg)').fill('6.4');
  await page.getByLabel('Tên vắc-xin').fill('Vắc-xin 5 bệnh');
  await page.getByLabel('Ngày tiêm', { exact: true }).fill(day(0));
  await page.getByLabel('Ngày tiêm nhắc').fill(day(30));
  await submit(page);
  await expect(page.getByText(SENT)).toBeVisible();
  await shot(page, 'TC-UC16-01');
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  await owner.goto('/notifications');
  await expect(owner.getByText('Đã có kết quả dịch vụ')).toBeVisible();
  await owner.goto('/bookings');
  await expect(owner.getByTestId('booking-row').filter({ hasText: 'Tắm vệ sinh' }).filter({ hasText: '07:00' })).toContainText('Hoàn thành');
  const milo = await petByName(owner, 'Milo');
  await owner.goto(`/pets/${milo.id}`);
  await expect(owner.getByRole('cell', { name: '6.4 kg' })).toBeVisible();
  await expect(owner.getByRole('cell', { name: 'Vắc-xin 5 bệnh' }).first()).toBeVisible();
  await owner.goto('/reminders');
  await expect(owner.getByTestId('reminder-row').filter({ hasText: 'Vắc-xin 5 bệnh' }).filter({ hasText: vn(day(30)) })).toHaveCount(1);
  note(`"${SENT}" is shown and the booking is "Hoàn thành". Milo's profile has the weight 6.4 kg and the vaccine "Vắc-xin 5 bệnh", a reminder for ${vn(day(30))} exists, and the owner receives "Đã có kết quả dịch vụ".`);
});

test('TC-UC16-02 A vaccine without revaccination date needs a confirmation', async ({ page, browser, app }) => {
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const before = (await data<unknown[]>(owner, '/api/reminders')).length;
  await openResult(page);
  await findings(page).fill('Đã tiêm phòng, sức khỏe ổn định.');
  await page.getByLabel('Tên vắc-xin').fill('Vắc-xin Care');
  await page.getByLabel('Ngày tiêm', { exact: true }).fill(day(0));
  await submit(page);
  await expect(page.getByText(CONFIRM_FIRST)).toBeVisible();
  const confirm = page.getByRole('checkbox', { name: 'Xác nhận không cần ngày tiêm nhắc' });
  await expect(confirm).toBeVisible();
  await expect(page.getByText(SENT)).toHaveCount(0);
  await shot(page, 'TC-UC16-02');
  await confirm.check();
  await submit(page);
  await expect(page.getByText(SENT)).toBeVisible();
  expect((await data<unknown[]>(owner, '/api/reminders')).length).toBe(before);
  note(`First submit is refused with "${CONFIRM_FIRST}" and a confirmation box for the missing revaccination date; after ticking it the result is sent. No reminder is added (still ${before}).`);
});

test('TC-UC16-03 A weight change over 30% needs a confirmation', async ({ page }) => {
  await openResult(page);
  await findings(page).fill('Tăng cân nhiều so với lần trước.');
  await page.getByLabel('Cân nặng (kg)').fill('9.0');
  await submit(page);
  await expect(page.getByText(CONFIRM_FIRST)).toBeVisible();
  const confirm = page.getByRole('checkbox', { name: /Cân nặng chênh hơn 30% so với lần trước/ });
  await expect(confirm).toBeVisible();
  await shot(page, 'TC-UC16-03');
  await confirm.check();
  await submit(page);
  await expect(page.getByText(SENT)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Cân nặng gần nhất: 9 kg')).toBeVisible();
  note(`Submitting 9.0 kg (previous 6.2 kg) is blocked with "${CONFIRM_FIRST}" and "Cân nặng chênh hơn 30% so với lần trước. Vui lòng xác nhận."; after the confirmation it is saved and the latest weight is 9 kg.`);
});

test('TC-UC16-04 Correct a result within 24 hours; others cannot', async ({ page, browser, app, database }) => {
  await openResult(page);
  await findings(page).fill('Bản đầu tiên.');
  await submit(page);
  await expect(page.getByText(SENT)).toBeVisible();
  await page.getByRole('button', { name: 'Sửa kết quả' }).click();
  await findings(page).fill('Bản đã chỉnh sửa.');
  await page.getByRole('button', { name: 'Lưu chỉnh sửa' }).click();
  await expect(page.getByText('Đã cập nhật kết quả.')).toBeVisible();
  await expect(page.getByText('Phiên bản 2')).toBeVisible();
  await shot(page, 'TC-UC16-04');
  const db = new Database(database, { readonly: true });
  const versions = db.prepare('SELECT version, findings FROM health_record_versions ORDER BY version').all() as { version: number; findings: string }[];
  db.close();
  // the previous version goes to the history table; the corrected one is the current record
  expect(versions).toEqual([{ version: 1, findings: 'Bản đầu tiên.' }]);
  const again = await send(page, 'post', '/api/staff/bookings/uc16-demo-booking/result', { findings: 'Gửi lại', notes: '', recommendations: '', saveDraft: false });
  expect(again.status).toBe(409);
  expect(again.message).toBe('Lịch hẹn đã có kết quả được gửi.');
  const owner = await windowOf(browser, app, 'lan.fo@example.com');
  const facilities = await data<{ id: string; name: string }[]>(owner, '/api/facility-owner/facilities');
  const spaId = facilities.find((f) => f.name === 'Happy Paws Pet Spa')!.id;
  const spa = await facilityByName(owner, 'Happy Paws Pet Spa');
  const created = await send(owner, 'post', '/api/facility-owner/staff', {
    facilityId: spaId, name: 'Nhân viên khác', email: 'other.staff@example.com', phone: '0909000111', position: 'GROOMER', serviceIds: [spa.services[0]!.id],
  });
  expect(created.status, created.message).toBe(201);
  const mails = await data<{ to: string; body: string }[]>(owner, '/api/dev/outbox');
  const password = /Mật khẩu tạm: (\S+)/.exec(mails.find((m) => m.to === 'other.staff@example.com')!.body)![1]!;
  const other = await windowOf(browser, app, 'other.staff@example.com', password);
  const denied = await send(other, 'post', '/api/staff/bookings/uc16-demo-booking/result', { findings: 'Sửa hộ', notes: '', recommendations: '', saveDraft: false, expectedVersion: 2 });
  expect(denied.status).toBe(403);
  note(`Correction within 24h: "Đã cập nhật kết quả.", version 2, version 1 is kept in the history table. A second initial submit returns 409 "${again.message}"; another staff member of the same facility gets 403 "${denied.message}". Step 3 (after 24h) is covered by the automated test backend/tests/uc16.test.ts.`);
});

test('TC-UC16-05 A draft is restored and stays hidden from the owner', async ({ page, browser, app }) => {
  await openResult(page);
  await findings(page).fill('Đang theo dõi thêm.');
  await page.getByLabel('Ghi chú').fill('Ghi chú nháp.');
  await page.getByLabel('Cân nặng (kg)').fill('6.3');
  await page.getByLabel('Tên vắc-xin').fill('Vắc-xin dại');
  await page.getByLabel('Ngày tiêm', { exact: true }).fill(day(0));
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page.getByText('Đã lưu bản nháp.')).toBeVisible();
  await page.reload();
  await expect(findings(page)).toHaveValue('Đang theo dõi thêm.');
  await expect(page.getByLabel('Ghi chú')).toHaveValue('Ghi chú nháp.');
  await expect(page.getByLabel('Cân nặng (kg)')).toHaveValue('6.3');
  await expect(page.getByLabel('Tên vắc-xin')).toHaveValue('Vắc-xin dại');
  await expect(page.getByLabel('Ngày tiêm', { exact: true })).toHaveValue(day(0));
  await shot(page, 'TC-UC16-05');
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const milo = await petByName(owner, 'Milo');
  await owner.goto(`/pets/${milo.id}`);
  await expect(owner.getByRole('heading', { name: 'Lịch sử dịch vụ' })).toBeVisible();
  await expect(owner.getByText('Đang theo dõi thêm.')).toHaveCount(0);
  await expect(owner.getByRole('cell', { name: '6.3 kg' })).toHaveCount(0);
  const mine = await data<{ upcoming: any[]; past: any[] }>(owner, '/api/bookings/mine');
  expect([...mine.upcoming, ...mine.past].find((b) => b.id === 'uc16-demo-booking').status).not.toBe('COMPLETED');
  note('"Đã lưu bản nháp."; after reload all draft fields (findings, notes, weight 6.3, vaccine name and date) are restored. The booking is not completed and the owner sees no draft record, weight or vaccine.');
});

test('TC-UC16-06 Other facilities, other roles and wrong statuses are rejected', async ({ page, browser, app }) => {
  await login(page, 'hung.vet@example.com');
  const otherFacility = await page.request.get('/api/staff/bookings/uc16-demo-booking');
  expect(otherFacility.status()).toBe(403);
  await page.goto(DEMO);
  await expect(page.getByRole('alert')).toBeVisible();
  await shot(page, 'TC-UC16-06');
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const role = await owner.request.get('/api/staff/bookings');
  expect(role.status()).toBe(403);
  const staff = await windowOf(browser, app, 'hang.staff@example.com');
  const list = await data<{ id: string; status: string }[]>(staff, '/api/staff/bookings');
  const confirmed = list.find((b) => b.status === 'CONFIRMED')!;
  const wrong = await send(staff, 'post', `/api/staff/bookings/${confirmed.id}/result`, { findings: 'Chưa tiếp nhận', notes: '', recommendations: '', saveDraft: false });
  expect(wrong.status).toBeGreaterThanOrEqual(400);
  expect(wrong.message).toBe('Chỉ ghi kết quả cho lịch đã tiếp nhận, đang phục vụ hoặc đã hoàn thành.');
  note(`Staff of another facility: HTTP 403 and an error page. Pet owner on /api/staff: HTTP 403. A result for a confirmed booking is rejected (HTTP ${wrong.status}) with "${wrong.message}".`);
});

const rows = (page: Page) => page.getByTestId('reminder-row');
const region = (page: Page, name: string) => page.getByRole('region', { name });

async function vaccinate(page: Page, petName: string, vaccineName: string, revaccinationDate: string, injectionDate = day(-1)) {
  const pet = await petByName(page, petName);
  const reply = await send(page, 'post', `/api/pets/${pet.id}/vaccinations`, { vaccineName, injectionDate, revaccinationDate });
  expect(reply.status, reply.message).toBe(201);
}

test('TC-UC17-01 Vaccinations from UC03 and UC16 create reminders', async ({ page, browser, app }) => {
  await login(page, 'an.owner@example.com');
  const milo = await petByName(page, 'Milo');
  await page.goto(`/pets/${milo.id}`);
  await page.getByLabel('Tên vắc-xin').fill('Vắc-xin 7 bệnh');
  await page.getByLabel('Ngày tiêm nhắc').fill(day(60));
  await page.getByRole('button', { name: 'Thêm tiêm phòng' }).click();
  await expect(page.getByRole('cell', { name: 'Vắc-xin 7 bệnh' })).toBeVisible();
  const before = (await data<unknown[]>(page, '/api/reminders')).length;
  await page.getByLabel('Tên vắc-xin').fill('Vắc-xin không nhắc');
  await page.getByRole('button', { name: 'Thêm tiêm phòng' }).click();
  await expect(page.getByRole('cell', { name: 'Vắc-xin không nhắc' })).toBeVisible();
  expect((await data<unknown[]>(page, '/api/reminders')).length).toBe(before);

  const staff = await windowOf(browser, app, 'hang.staff@example.com');
  await staff.goto(DEMO);
  await findings(staff).fill('Đã tiêm nhắc.');
  await staff.getByLabel('Tên vắc-xin').fill('Lepto');
  await staff.getByLabel('Ngày tiêm', { exact: true }).fill(day(0));
  await staff.getByLabel('Ngày tiêm nhắc').fill(day(45));
  await submit(staff);
  await expect(staff.getByText(SENT)).toBeVisible();

  await page.goto('/reminders');
  const upcoming = region(page, 'Sắp tới');
  await expect(upcoming.getByTestId('reminder-row').filter({ hasText: 'Vắc-xin 7 bệnh' })).toContainText('còn 60 ngày');
  await expect(upcoming.getByTestId('reminder-row').filter({ hasText: 'Lepto' })).toContainText('còn 45 ngày');
  await expect(upcoming.getByTestId('reminder-row').filter({ hasText: 'Lepto' })).toContainText('Milo');
  await expect(rows(page).filter({ hasText: 'Vắc-xin không nhắc' })).toHaveCount(0);
  await shot(page, 'TC-UC17-01');
  note('"Sắp tới" shows the reminder of the owner entry (Milo, "Tiêm nhắc: Vắc-xin 7 bệnh", còn 60 ngày) and of the service result (Lepto, còn 45 ngày); the vaccination without a revaccination date creates none.');
});

test('TC-UC17-02 A past date gives an overdue reminder and a notification', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await vaccinate(page, 'Milo', 'Vắc-xin Parvo', day(-30), day(-400));
  await page.goto('/reminders');
  await expect(region(page, 'Quá hạn').getByTestId('reminder-row').filter({ hasText: 'Parvo' })).toContainText('quá hạn 30 ngày');
  await shot(page, 'TC-UC17-02');
  await page.goto('/notifications');
  await expect(page.getByText('Lịch chăm sóc đã quá hạn')).toBeVisible();
  await expect(page.getByText(`Milo: Tiêm nhắc: Vắc-xin Parvo – đã quá hạn từ ngày ${vn(day(-30))}.`)).toBeVisible();
  note('The reminder is at once in "Quá hạn" (quá hạn 30 ngày) and the notification "Lịch chăm sóc đã quá hạn" exists without any scan.');
});

test('TC-UC17-03 The same due date updates one reminder', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await vaccinate(page, 'Milo', 'Vắc-xin 5 bệnh', day(90));
  await vaccinate(page, 'Milo', 'Vắc-xin 5 bệnh (mũi 2)', day(90));
  await page.goto('/reminders');
  const same = rows(page).filter({ hasText: vn(day(90)) });
  await expect(same).toHaveCount(1);
  await expect(same).toContainText('Tiêm nhắc: Vắc-xin 5 bệnh (mũi 2)');
  await same.getByRole('button', { name: 'Hoàn thành' }).click();
  await expect(page.getByText('Đã đánh dấu hoàn thành.')).toBeVisible();
  await vaccinate(page, 'Milo', 'Vắc-xin 5 bệnh (mũi 3)', day(90));
  await page.reload();
  await expect(same).toHaveCount(1);
  await expect(same).toContainText('Đã hoàn thành');
  await shot(page, 'TC-UC17-03');
  note('Two vaccinations with the same date give one reminder with the latest title; after it is completed, a third one does not reopen it.');
});

test('TC-UC17-04 Notices 7 days and 1 day before, without duplicates', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await vaccinate(page, 'Milo', 'Vắc-xin Care', day(1));
  await vaccinate(page, 'Mướp', 'Vắc-xin của thú cưng lưu trữ', day(1));
  const muop = await petByName(page, 'Mướp');
  expect((await send(page, 'post', `/api/pets/${muop.id}/archive`)).status).toBe(200);
  expect((await send(page, 'post', '/api/dev/reminders/scan')).status).toBe(200);
  const second = await send(page, 'post', '/api/dev/reminders/scan');
  expect(second.data.sent).toBe(0);
  await page.goto('/notifications');
  await expect(page.getByText(/Vắc-xin 5 bệnh – đến hạn ngày .*\(còn 7 ngày\)/)).toHaveCount(1);
  await expect(page.getByText(/Vắc-xin Care – đến hạn ngày .*\(còn 1 ngày\)/)).toHaveCount(1);
  await expect(page.getByText(/thú cưng lưu trữ/)).toHaveCount(0);
  await shot(page, 'TC-UC17-04');
  note('After two runs of the daily job there is exactly one "còn 7 ngày" notice and one "còn 1 ngày" notice; the second run sends 0; the archived pet gets no notice. (The catch-up of missed days is covered by backend/tests/uc17.test.ts.)');
});

test('TC-UC17-05 Filter by pet and complete a reminder', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/reminders');
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel('Lọc theo thú cưng').selectOption({ label: 'Milo' });
  await expect(rows(page)).toHaveCount(3);
  for (const text of await rows(page).allInnerTexts()) expect(text).toContain('Milo');
  await page.getByLabel('Lọc theo thú cưng').selectOption({ label: 'Tất cả thú cưng' });
  await expect(rows(page)).toHaveCount(4);
  await region(page, 'Quá hạn').getByRole('button', { name: 'Hoàn thành' }).click();
  await expect(page.getByText('Đã đánh dấu hoàn thành.')).toBeVisible();
  const closed = region(page, 'Đã xong hoặc đã bỏ qua').getByTestId('reminder-row');
  await expect(closed).toContainText('Đã hoàn thành');
  await expect(closed.getByRole('button')).toHaveCount(0);
  await shot(page, 'TC-UC17-05');
  const again = await send(page, 'post', '/api/reminders/seed-reminder-2/dismiss');
  expect(again.status).toBe(409);
  note(`The filter shows the 3 reminders of Milo, then all 4. "Hoàn thành" moves the reminder to "Đã xong hoặc đã bỏ qua" without action buttons; a later change returns 409 "${again.message}".`);
});

test('TC-UC17-06 Postpone to a later date; an earlier date is refused', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/reminders');
  await region(page, 'Quá hạn').getByRole('button', { name: 'Hoãn' }).click();
  await page.getByLabel('Ngày đến hạn mới').fill(day(0));
  await page.getByRole('button', { name: 'Lưu ngày mới' }).click();
  const refusal = 'Ngày mới phải sau hôm nay và sau ngày đến hạn hiện tại.';
  await expect(page.getByText(refusal)).toBeVisible();
  await page.getByLabel('Ngày đến hạn mới').fill(day(20));
  await page.getByRole('button', { name: 'Lưu ngày mới' }).click();
  await expect(page.getByText(`Đã hoãn nhắc lịch đến ngày ${vn(day(20))}.`)).toBeVisible();
  await expect(region(page, 'Sắp tới').getByTestId('reminder-row').filter({ hasText: 'Tẩy giun' })).toContainText('còn 20 ngày');
  await shot(page, 'TC-UC17-06');
  note(`Today is refused with "${refusal}"; ${vn(day(20))} is saved with a confirmation and the overdue reminder returns to "Sắp tới".`);
});

test('TC-UC17-07 Dismiss with confirmation; reminders are private', async ({ page, browser, app }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/reminders');
  const target = rows(page).filter({ hasText: 'Khám sức khỏe định kỳ' });
  await target.getByRole('button', { name: 'Bỏ qua' }).click();
  await expect(page.getByText('Bỏ qua nhắc lịch này? Bạn sẽ không nhận thông báo nữa.')).toBeVisible();
  await target.getByRole('button', { name: 'Không' }).click();
  await expect(region(page, 'Sắp tới').getByTestId('reminder-row').filter({ hasText: 'Khám sức khỏe định kỳ' })).toHaveCount(1);
  await target.getByRole('button', { name: 'Bỏ qua' }).click();
  await target.getByRole('button', { name: 'Xác nhận bỏ qua' }).click();
  await expect(page.getByText('Đã bỏ qua nhắc lịch.')).toBeVisible();
  await expect(region(page, 'Đã xong hoặc đã bỏ qua').getByTestId('reminder-row')).toContainText('Đã bỏ qua');
  await shot(page, 'TC-UC17-07');
  const other = await windowOf(browser, app, 'binh.owner@example.com');
  await other.goto('/reminders');
  await expect(rows(other)).toHaveCount(0);
  const denied = await send(other, 'post', '/api/reminders/seed-reminder-1/complete');
  expect(denied.status).toBe(404);
  note(`"Không" keeps the reminder; the confirmation shows "Đã bỏ qua nhắc lịch." and status "Đã bỏ qua". Another owner sees no reminder and gets 404 "${denied.message}".`);
});
