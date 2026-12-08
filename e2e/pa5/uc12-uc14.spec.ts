import type { Page } from '@playwright/test';
import { data, expect, facilityByName, login, nextSunday, note, send, shot, test, windowOf } from './harness';

const APPLICATIONS = '/api/facility-owner/applications';
const article = (page: Page, name: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

async function fillApplication(page: Page, name: string, address: string) {
  await page.getByLabel('Tên cơ sở *', { exact: true }).fill(name);
  await page.getByLabel('Địa chỉ *', { exact: true }).fill(address);
  await page.getByLabel('Khu vực *', { exact: true }).fill('Quận 1');
  await page.getByLabel('Số điện thoại *', { exact: true }).fill('0909123456');
  await page.getByLabel('Giờ mở cửa *', { exact: true }).fill('08:00–17:00, thứ Hai đến thứ Bảy');
  await page.getByLabel('Tên tệp giấy phép / tài liệu hỗ trợ', { exact: true }).fill('giay-phep.pdf');
}

const SENT = 'Đã gửi hồ sơ chờ duyệt. Quản trị viên đã được thông báo. Cơ sở sẽ được công khai sau khi được duyệt và có dịch vụ hoạt động.';

test('TC-UC12-01 Submit a valid facility registration', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/applications');
  await page.getByRole('link', { name: 'Đăng ký cơ sở mới' }).click();
  await fillApplication(page, 'Mèo Con Spa', '7 Pasteur, Quận 1, TP. Hồ Chí Minh');
  await page.getByRole('button', { name: 'Gửi duyệt' }).click();
  await expect(page.getByText(SENT)).toBeVisible();
  await expect(article(page, 'Mèo Con Spa')).toContainText('Chờ duyệt');
  await shot(page, 'TC-UC12-01');
  const admin = await windowOf(browser, app, 'admin@example.com');
  await admin.goto('/notifications');
  await expect(admin.getByText(/Mèo Con Spa/).first()).toBeVisible();
  const visitor = await windowOf(browser, app);
  await visitor.goto('/facilities');
  await expect(visitor.locator('article.facility-card')).toHaveCount(4);
  await expect(visitor.getByText('Mèo Con Spa')).toHaveCount(0);
  note(`The application is saved as "Chờ duyệt" with the notice "${SENT}" The administrator receives a notification naming "Mèo Con Spa"; a visitor still sees only the 4 approved facilities.`);
});

test('TC-UC12-02 Save an incomplete application as draft and resume it', async ({ page, browser, app }) => {
  const admin = await windowOf(browser, app, 'admin@example.com');
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/applications/new');
  await page.getByLabel('Tên cơ sở *', { exact: true }).fill('Bản Nháp Thử');
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page.getByText('Đã lưu bản nháp. Bạn có thể tiếp tục chỉnh sửa sau.')).toBeVisible();
  await expect(article(page, 'Bản Nháp Thử')).toContainText('Bản nháp');
  const before = await data<{ items: { message: string }[] }>(admin, '/api/notifications');
  expect(before.items.some((n) => n.message.includes('Bản Nháp Thử'))).toBe(false);
  await article(page, 'Bản Nháp Thử').getByRole('link', { name: 'Sửa hồ sơ' }).click();
  await expect(page.getByLabel('Tên cơ sở *', { exact: true })).toHaveValue('Bản Nháp Thử');
  await shot(page, 'TC-UC12-02');
  await fillApplication(page, 'Bản Nháp Thử', '9 Hai Bà Trưng, Quận 1, TP. Hồ Chí Minh');
  await page.getByRole('button', { name: 'Gửi duyệt' }).click();
  await expect(article(page, 'Bản Nháp Thử')).toContainText('Chờ duyệt');
  note('The draft is saved as "Bản nháp" with "Đã lưu bản nháp. Bạn có thể tiếp tục chỉnh sửa sau."; the administrator gets no notification for it. "Sửa hồ sơ" reloads the saved data, and the completed form is then sent ("Chờ duyệt").');
});

test('TC-UC12-03 Missing or invalid fields are rejected', async ({ page }) => {
  await login(page, 'lan.fo@example.com');
  const count = (await data<unknown[]>(page, APPLICATIONS)).length;
  await page.goto('/facility/applications/new');
  await page.getByLabel('Số điện thoại *', { exact: true }).fill('12345');
  await page.getByRole('button', { name: 'Gửi duyệt' }).click();
  const errors = page.locator('.field-error .error-text');
  await expect.poll(async () => errors.count()).toBeGreaterThanOrEqual(5);
  const texts = await errors.allInnerTexts();
  expect((await data<unknown[]>(page, APPLICATIONS)).length).toBe(count);
  await shot(page, 'TC-UC12-03');
  note(`No application is created; ${texts.length} field errors are shown: ${texts.join(' | ')}`);
});

test('TC-UC12-04 Resubmit an application that needs information; other owners are denied', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/applications');
  const card = article(page, 'Happy Paws Riverside');
  await expect(card).toContainText('Cần bổ sung thông tin');
  await expect(card).toContainText('Phản hồi duyệt: Vui lòng bổ sung tên tệp giấy phép kinh doanh và giờ mở cửa chính xác.');
  const items = await data<{ id: string; name: string }[]>(page, APPLICATIONS);
  const id = items.find((a) => a.name === 'Happy Paws Riverside')!.id;
  await card.getByRole('link', { name: 'Sửa hồ sơ' }).click();
  await page.getByLabel('Giờ mở cửa *', { exact: true }).fill('08:00–18:00, hằng ngày');
  await page.getByLabel('Tên tệp giấy phép / tài liệu hỗ trợ', { exact: true }).fill('giay-phep-moi.pdf');
  await page.getByRole('button', { name: 'Gửi duyệt' }).click();
  await expect(article(page, 'Happy Paws Riverside')).toContainText('Chờ duyệt');
  await shot(page, 'TC-UC12-04');
  const admin = await windowOf(browser, app, 'admin@example.com');
  await admin.goto('/notifications');
  await expect(admin.getByText(/Happy Paws Riverside/).first()).toBeVisible();
  const other = await windowOf(browser, app, 'hung.fo@example.com');
  const response = await other.request.get(`${APPLICATIONS}/${id}`);
  expect([403, 404]).toContain(response.status());
  await other.goto(`/facility/applications/${id}/edit`);
  await expect(other.getByRole('alert')).toBeVisible();
  note(`"Phản hồi duyệt" shows the note of the administrator; after the correction the status is "Chờ duyệt" and the administrator is notified. Another facility owner gets HTTP ${response.status()} and an error page for that application.`);
});

async function openServices(page: Page) {
  await page.goto('/facility/services');
  await page.getByLabel('Chọn cơ sở').selectOption({ label: 'Happy Paws Pet Spa (Đã duyệt)' });
  await expect(page.getByTestId('service-row').first()).toBeVisible();
}
const serviceRow = (page: Page, name: string) => page.getByTestId('service-row').filter({ has: page.getByText(name, { exact: true }) });

test('TC-UC13-01 Add a service to an owned facility', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await openServices(page);
  await page.getByRole('button', { name: '+ Thêm dịch vụ' }).click();
  await page.getByLabel('Tên dịch vụ').fill('Vệ sinh răng miệng');
  await page.getByLabel('Loại dịch vụ').selectOption('GROOMING');
  await page.getByLabel('Thời lượng (phút)').fill('45');
  await page.getByLabel('Giá dịch vụ (VND)').fill('120000');
  await page.getByLabel('Mô tả').fill('Vệ sinh răng cho chó mèo.');
  await page.getByRole('button', { name: 'Thêm dịch vụ', exact: true }).click();
  await expect(page.getByText('Đã thêm dịch vụ mới.')).toBeVisible();
  await expect(serviceRow(page, 'Vệ sinh răng miệng')).toContainText('Đang hoạt động');
  await shot(page, 'TC-UC13-01');
  const visitor = await windowOf(browser, app);
  const spa = await facilityByName(visitor, 'Happy Paws Pet Spa');
  await visitor.goto(`/facilities/${spa.id}`);
  await expect(visitor.getByRole('row').filter({ hasText: 'Vệ sinh răng miệng' })).toContainText('120.000');
  await expect(visitor.getByRole('radio', { name: /^Vệ sinh răng miệng/ })).toBeVisible();
  note('"Đã thêm dịch vụ mới." is shown and the service is active in the list; the public page of Happy Paws Pet Spa shows it in the price table (120.000 ₫) and in the service selector.');
});

test('TC-UC13-02 A new price keeps the price of existing bookings', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await openServices(page);
  await serviceRow(page, 'Tắm vệ sinh').getByRole('button', { name: 'Sửa' }).click();
  await page.getByLabel('Giá dịch vụ (VND)').fill('250000');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã cập nhật dịch vụ. Giá của các lịch hẹn đã đặt trước đó không bị thay đổi.')).toBeVisible();
  await shot(page, 'TC-UC13-02');
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const spa = await facilityByName(owner, 'Happy Paws Pet Spa');
  await owner.goto(`/facilities/${spa.id}`);
  await expect(owner.getByRole('row').filter({ hasText: 'Tắm vệ sinh' })).toContainText('250.000');
  await owner.goto('/bookings');
  const booked = owner.getByTestId('booking-row').filter({ hasText: 'Tắm vệ sinh' }).filter({ hasText: 'Đã xác nhận' });
  await expect(booked).toContainText('150.000');
  note('The notice "Đã cập nhật dịch vụ. Giá của các lịch hẹn đã đặt trước đó không bị thay đổi." is shown; the public page shows 250.000 ₫ and the booking made before keeps 150.000 ₫.');
});

test('TC-UC13-03 Deactivate a service without touching existing bookings', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await openServices(page);
  await serviceRow(page, 'Tắm vệ sinh').getByRole('button', { name: 'Tắt dịch vụ' }).click();
  await serviceRow(page, 'Tắm vệ sinh').getByRole('button', { name: 'Xác nhận tắt' }).click();
  const message = 'Đã tắt dịch vụ "Tắm vệ sinh". Dịch vụ không còn hiển thị khi tìm kiếm hoặc đặt lịch mới.';
  await expect(page.getByText(message)).toBeVisible();
  await expect(serviceRow(page, 'Tắm vệ sinh')).toContainText('Đã tắt');
  await shot(page, 'TC-UC13-03');
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const spa = await facilityByName(owner, 'Happy Paws Pet Spa');
  expect(spa.services.map((s) => s.name)).not.toContain('Tắm vệ sinh');
  await owner.goto('/facilities');
  await expect(owner.locator('article.facility-card').filter({ hasText: 'Happy Paws Pet Spa' })).not.toContainText('Tắm vệ sinh');
  await owner.goto(`/facilities/${spa.id}`);
  await expect(owner.getByRole('radio', { name: /^Tắm vệ sinh/ })).toHaveCount(0);
  await owner.goto('/bookings');
  await expect(owner.getByTestId('booking-row').filter({ hasText: 'Tắm vệ sinh' }).first()).toBeVisible();
  note('The service shows "Đã tắt" and the notice about hiding it; it is gone from the search result, the facility page and slot selection, while the existing booking of "Tắm vệ sinh" is still listed.');
});

test('TC-UC13-04 Invalid service data and another owner are rejected', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await openServices(page);
  const before = await page.getByTestId('service-row').count();
  const attempt = async (name: string, price: string, duration: string, expected: string) => {
    await page.getByRole('button', { name: '+ Thêm dịch vụ' }).click();
    await page.getByLabel('Tên dịch vụ').fill(name);
    await page.getByLabel('Giá dịch vụ (VND)').fill(price);
    await page.getByLabel('Thời lượng (phút)').fill(duration);
    await page.getByRole('button', { name: 'Thêm dịch vụ', exact: true }).click();
    await expect(page.getByText(expected).first()).toBeVisible();
  };
  await attempt('Dịch vụ giá 0', '0', '30', 'Giá dịch vụ phải là số nguyên lớn hơn 0.');
  await attempt('Thiếu thời lượng', '100000', '', 'Dịch vụ lịch hẹn phải có thời lượng là số nguyên lớn hơn 0 phút.');
  await attempt('TẮM VỆ SINH', '100000', '30', 'Tên dịch vụ đã tồn tại trong cơ sở này.');
  await shot(page, 'TC-UC13-04');
  const facilities = await data<{ id: string; name: string }[]>(page, '/api/facility-owner/facilities');
  const spaId = facilities.find((f) => f.name === 'Happy Paws Pet Spa')!.id;
  const services = await data<any>(page, `/api/facility-owner/services?facilityId=${spaId}`);
  const list = (Array.isArray(services) ? services : services.items) as { id: string; name: string }[];
  expect(list).toHaveLength(before);
  const other = await windowOf(browser, app, 'hung.fo@example.com');
  const view = await other.request.get(`/api/facility-owner/services?facilityId=${spaId}`);
  const change = await send(other, 'post', `/api/facility-owner/services/${list[0]!.id}/deactivate`, { facilityId: spaId });
  expect(view.status()).toBe(403);
  expect(change.status).toBe(403);
  note(`The form shows "Giá dịch vụ phải là số nguyên lớn hơn 0.", "Dịch vụ lịch hẹn phải có thời lượng là số nguyên lớn hơn 0 phút." and "Tên dịch vụ đã tồn tại trong cơ sở này."; nothing is added. Another facility owner gets HTTP 403 ("${change.message}") on list and deactivate.`);
});

async function openStaff(page: Page, facility: string) {
  await page.goto('/facility/staff');
  await page.getByLabel('Chọn cơ sở').selectOption({ label: `${facility} (Đã duyệt)` });
  await expect(page.getByTestId('staff-card').first()).toBeVisible();
}
const staffCard = (page: Page, name: string) => page.getByTestId('staff-card').filter({ has: page.getByRole('heading', { name, exact: true }) });

async function addStaff(page: Page, name: string, email: string) {
  await page.getByRole('button', { name: '+ Thêm nhân viên' }).click();
  await page.getByLabel('Họ và tên').fill(name);
  await page.getByLabel('Vị trí').selectOption('GROOMER');
  await page.getByLabel('E-mail tài khoản').fill(email);
  await page.getByLabel('Số điện thoại').fill('0909999999');
  await page.getByRole('checkbox', { name: /^Tắm vệ sinh/ }).check();
  await page.getByRole('button', { name: 'Tạo nhân viên & tài khoản' }).click();
}

test('TC-UC14-01 Add a staff member with an account and a weekly shift', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await openStaff(page, 'Happy Paws Pet Spa');
  await addStaff(page, 'Nguyễn Minh Tuấn', 'new.staff@example.com');
  await expect(page.getByText('Đã thêm nhân viên và gửi thông tin đăng nhập (mật khẩu tạm) qua hộp thư giả lập (/api/dev/outbox).')).toBeVisible();
  await expect(staffCard(page, 'Nguyễn Minh Tuấn')).toBeVisible();
  const mails = await data<{ to: string; subject: string; body: string }[]>(page, '/api/dev/outbox');
  const mail = mails.find((m) => m.to === 'new.staff@example.com')!;
  expect(mail.subject).toBe('Tài khoản nhân viên tại Happy Paws Pet Spa');
  const temporary = /Mật khẩu tạm: (\S+)/.exec(mail.body)![1]!;
  const staff = await windowOf(browser, app, 'new.staff@example.com', temporary);
  await expect(staff.getByRole('heading', { name: 'Công việc của nhân viên' })).toBeVisible();
  const card = staffCard(page, 'Nguyễn Minh Tuấn');
  await card.getByRole('button', { name: '+ Thêm ca làm' }).click();
  await card.getByLabel('Thứ trong tuần').selectOption('0');
  await card.getByLabel('Giờ bắt đầu').fill('09:00');
  await card.getByLabel('Giờ kết thúc').fill('12:00');
  await card.getByRole('button', { name: 'Lưu ca' }).click();
  await expect(page.getByText('Đã thêm ca làm việc hằng tuần.')).toBeVisible();
  await shot(page, 'TC-UC14-01');
  const spa = await facilityByName(page, 'Happy Paws Pet Spa');
  const service = spa.services.find((s) => s.name === 'Tắm vệ sinh');
  const free = await data<{ slots: { start: string; staff: { name: string }[] }[] }>(page, `/api/facilities/${spa.id}/availability?serviceId=${service.id}&date=${nextSunday()}`);
  expect(free.slots.length).toBeGreaterThan(0);
  expect(free.slots.every((s) => s.staff.some((m) => m.name === 'Nguyễn Minh Tuấn'))).toBe(true);
  note(`The staff member is listed; the outbox holds "Tài khoản nhân viên tại Happy Paws Pet Spa" and the new STAFF account logs in with the temporary password. After the Sunday shift 09:00–12:00, Sunday has ${free.slots.length} free slots (${free.slots[0]!.start}–) with the new staff member.`);
});

test('TC-UC14-02 An e-mail that is already registered is rejected', async ({ page }) => {
  await login(page, 'lan.fo@example.com');
  await openStaff(page, 'Happy Paws Pet Spa');
  const cards = await page.getByTestId('staff-card').count();
  const response = page.waitForResponse((r) => r.url().endsWith('/api/facility-owner/staff') && r.request().method() === 'POST');
  await addStaff(page, 'Người Trùng', 'hang.staff@example.com');
  const reply = await response;
  expect(reply.status()).toBe(409);
  expect((await reply.json()).error.code).toBe('EMAIL_TAKEN');
  await expect(page.getByText('E-mail này đã được đăng ký.').first()).toBeVisible();
  await expect(page.getByTestId('staff-card')).toHaveCount(cards);
  await shot(page, 'TC-UC14-02');
  note(`HTTP 409 EMAIL_TAKEN with "E-mail này đã được đăng ký."; the facility still has ${cards} staff members.`);
});

test('TC-UC14-03 An overlapping weekly shift is rejected', async ({ page }) => {
  await login(page, 'lan.fo@example.com');
  await openStaff(page, 'Happy Paws Pet Spa');
  const card = staffCard(page, 'Phạm Thanh Hằng');
  const shifts = await card.getByTestId('shift-row').count();
  await card.getByRole('button', { name: '+ Thêm ca làm' }).click();
  await card.getByLabel('Thứ trong tuần').selectOption('1');
  await card.getByLabel('Giờ bắt đầu').fill('11:00');
  await card.getByLabel('Giờ kết thúc').fill('15:00');
  await card.getByRole('button', { name: 'Lưu ca' }).click();
  const error = page.getByText(/Ca làm bị chồng với ca hiện có/).first();
  await expect(error).toBeVisible();
  const text = await error.innerText();
  expect(text).toContain('08:00 - 12:00');
  await expect(card.getByTestId('shift-row')).toHaveCount(shifts);
  await shot(page, 'TC-UC14-03');
  note(`The Monday shift 11:00–15:00 is refused: "${text}"; no shift is added.`);
});

test('TC-UC14-04 Staff with upcoming bookings cannot be deleted; other owners are denied', async ({ page, browser, app }) => {
  await login(page, 'lan.fo@example.com');
  await openStaff(page, 'Bubble Pet Grooming');
  const card = staffCard(page, 'Đỗ Khánh Linh');
  await card.getByRole('button', { name: 'Xóa nhân viên' }).click();
  await card.getByRole('button', { name: 'Xác nhận xóa' }).click();
  const error = page.getByText(/Không thể xóa nhân viên/).first();
  await expect(error).toBeVisible();
  const text = await error.innerText();
  await expect(card).toBeVisible();
  await shot(page, 'TC-UC14-04');
  const facilities = await data<{ id: string; name: string }[]>(page, '/api/facility-owner/facilities');
  const spaId = facilities.find((f) => f.name === 'Happy Paws Pet Spa')!.id;
  const other = await windowOf(browser, app, 'hung.fo@example.com');
  const denied = await other.request.get(`/api/facility-owner/staff?facilityId=${spaId}`);
  expect(denied.status()).toBe(403);
  note(`Deleting Đỗ Khánh Linh is blocked: "${text}" The staff member and shifts remain. Another facility owner gets HTTP 403 for the staff of Happy Paws Pet Spa.`);
});
