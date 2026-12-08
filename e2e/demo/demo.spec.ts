import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { data, day, expect, login, nextWorkingDay, test, vn } from '../pa5/harness';

/**
 * The scenario of the live demonstration (docs/demo/DemoScript.md), recorded as the backup video.
 * Run: npx playwright test -c playwright.demo.config.ts  (build the frontend first).
 */
const shots = path.resolve(__dirname, '../results/demo-shots');
const FACILITY = 'Mèo Mập Pet Spa';
const SERVICE = 'Tắm và chăm sóc cơ bản';
const STAFF = 'Nguyễn Minh Tuấn';
const STAFF_EMAIL = 'tuan.staff@example.com';

async function caption(page: Page, text: string) {
  await page.evaluate((value) => {
    sessionStorage.setItem('demo-caption', value);
    window.dispatchEvent(new Event('demo-caption'));
  }, text);
}
/** Slows the recording down, so that a presenter can speak over it. */
const PACE = 2.8;
const pause = (page: Page, seconds = 1.6) => page.waitForTimeout(seconds * PACE * 1000);
async function picture(page: Page, name: string) {
  fs.mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
}
/** Shows an element, then pauses so that the audience can read it. */
async function show(page: Page, locator: ReturnType<Page['locator']>, seconds = 2) {
  await locator.first().scrollIntoViewIfNeeded();
  await pause(page, seconds);
}
async function switchUser(page: Page, email: string, text: string, password?: string) {
  const logout = page.getByRole('button', { name: 'Đăng xuất' });
  if (await logout.isVisible()) {
    await logout.click();
    await expect(logout).toHaveCount(0);
  }
  await page.goto('/login');
  await caption(page, text);
  await login(page, email, password);
}

test('Demonstration scenario of PA5', async ({ page }) => {
  await page.addInitScript(() => {
    const draw = () => {
      const text = sessionStorage.getItem('demo-caption');
      if (!text || !document.body) return;
      let box = document.getElementById('demo-caption');
      if (!box) {
        box = document.createElement('div');
        box.id = 'demo-caption';
        box.setAttribute('aria-hidden', 'true');
        box.style.cssText =
          'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;background:#102a2a;color:#fff;font:600 18px/1.4 system-ui;padding:10px 20px;border-radius:10px;pointer-events:none;white-space:nowrap';
        document.body.appendChild(box);
      }
      box.textContent = text;
    };
    document.addEventListener('DOMContentLoaded', draw);
    window.addEventListener('demo-caption', draw);
  });
  const date = nextWorkingDay();

  await page.goto('/');
  await caption(page, 'Pet Care Platform – one health profile per pet, online booking, reminders');
  await pause(page, 4);

  // UC12
  await switchUser(page, 'lan.fo@example.com', '1. A facility owner registers a new facility (UC12)');
  await page.goto('/facility/applications/new');
  await page.getByLabel('Tên cơ sở *', { exact: true }).fill(FACILITY);
  await page.getByLabel('Địa chỉ *', { exact: true }).fill('7 Pasteur, Quận 1, TP. Hồ Chí Minh');
  await page.getByLabel('Khu vực *', { exact: true }).fill('Quận 1');
  await page.getByLabel('Số điện thoại *', { exact: true }).fill('0909123456');
  await page.getByLabel('Giờ mở cửa *', { exact: true }).fill('08:00 – 17:00, thứ Hai đến thứ Bảy');
  await page.getByLabel('Tên tệp giấy phép / tài liệu hỗ trợ', { exact: true }).fill('giay-phep-meo-map.pdf');
  await page.getByRole('button', { name: 'Gửi duyệt' }).click();
  await expect(page.getByText(/Đã gửi hồ sơ chờ duyệt/)).toBeVisible();
  await picture(page, '01-register-facility');
  await pause(page, 3);

  // UC21
  await switchUser(page, 'admin@example.com', '2. The administrator reviews and approves it (UC21)');
  await page.goto('/admin/facilities');
  await page.getByRole('article').filter({ hasText: FACILITY }).getByRole('link', { name: 'Xem hồ sơ' }).click();
  await pause(page);
  await page.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận duyệt' }).click();
  await expect(page.getByText('Đã duyệt cơ sở và thông báo cho chủ cơ sở.')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await picture(page, '02-approve');
  await pause(page, 2.5);

  // UC13, UC14
  await switchUser(page, 'lan.fo@example.com', '3. The owner adds a service, a staff member and a work shift (UC13, UC14)');
  await page.goto('/facility/services');
  await page.getByLabel('Chọn cơ sở').selectOption({ label: `${FACILITY} (Đã duyệt)` });
  await page.getByRole('button', { name: '+ Thêm dịch vụ' }).click();
  await page.getByLabel('Tên dịch vụ').fill(SERVICE);
  await page.getByLabel('Thời lượng (phút)').fill('60');
  await page.getByLabel('Giá dịch vụ (VND)').fill('150000');
  await page.getByRole('button', { name: 'Thêm dịch vụ', exact: true }).click();
  await expect(page.getByText('Đã thêm dịch vụ mới.')).toBeVisible();
  await pause(page);
  await page.goto('/facility/staff');
  await page.getByLabel('Chọn cơ sở').selectOption({ label: `${FACILITY} (Đã duyệt)` });
  await page.getByRole('button', { name: '+ Thêm nhân viên' }).click();
  await page.getByLabel('Họ và tên').fill(STAFF);
  await page.getByLabel('E-mail tài khoản').fill(STAFF_EMAIL);
  await page.getByLabel('Số điện thoại').fill('0909000222');
  await page.getByRole('checkbox', { name: new RegExp(`^${SERVICE}`) }).check();
  await page.getByRole('button', { name: 'Tạo nhân viên & tài khoản' }).click();
  const card = page.getByTestId('staff-card').filter({ hasText: STAFF });
  await card.getByRole('button', { name: '+ Thêm ca làm' }).click();
  await card.getByLabel('Thứ trong tuần').selectOption(String(new Date(`${date}T00:00:00Z`).getUTCDay()));
  await card.getByLabel('Giờ bắt đầu').fill('08:00');
  await card.getByLabel('Giờ kết thúc').fill('17:00');
  await card.getByRole('button', { name: 'Lưu ca' }).click();
  await expect(page.getByText('Đã thêm ca làm việc hằng tuần.')).toBeVisible();
  await picture(page, '03-staff-shift');
  await pause(page, 2.5);

  // UC06, UC08, UC07
  await switchUser(page, 'an.owner@example.com', '4. A pet owner searches, sees free slots and books (UC06, UC08, UC07)');
  await page.goto('/facilities');
  await page.getByLabel('Từ khóa').fill('Mèo Mập');
  await page.getByRole('button', { name: 'Tìm kiếm' }).click();
  await pause(page);
  await page.getByRole('link', { name: FACILITY }).click();
  await page.getByRole('radio', { name: new RegExp(`^${SERVICE}`) }).check();
  await page.getByLabel('3. Chọn ngày').fill(date);
  await show(page, page.getByTestId('slot-09:00'), 1.5);
  await page.getByTestId('slot-09:00').click();
  await show(page, page.getByTestId('booking-summary'), 2);
  await picture(page, '04-booking');
  await page.getByRole('button', { name: 'Xác nhận đặt lịch' }).click();
  await show(page, page.getByTestId('booking-success'), 2.5);

  // UC11
  await switchUser(page, 'lan.fo@example.com', '5. At the counter the booking is checked in (UC11) – allergies are shown');
  await page.goto('/facility/bookings');
  await page.getByLabel('Ngày').fill(date);
  const row = page.getByTestId('facility-booking-row').filter({ hasText: SERVICE });
  await show(page, row, 2);
  await row.getByRole('button', { name: 'Check-in' }).click();
  await expect(row).toContainText('Đã check-in');
  await picture(page, '05-check-in');
  await pause(page, 2);

  // UC16
  const mails = await data<{ to: string; body: string }[]>(page, '/api/dev/outbox');
  const password = /Mật khẩu tạm: (\S+)/.exec(mails.find((m) => m.to === STAFF_EMAIL)!.body)![1]!;
  await switchUser(page, STAFF_EMAIL, '6. The staff member records the result and the next vaccination (UC16)', password);
  await page.goto('/staff');
  await pause(page);
  await page.getByRole('link', { name: 'Ghi hoặc xem kết quả' }).click();
  await page.getByLabel('Kết quả', { exact: true }).fill('Da và lông khỏe, đã tiêm nhắc.');
  await page.getByLabel('Cân nặng (kg)').fill('6.4');
  await page.getByLabel('Tên vắc-xin').fill('Vắc-xin 7 bệnh');
  await page.getByLabel('Ngày tiêm', { exact: true }).fill(day(0));
  await page.getByLabel('Ngày tiêm nhắc').fill(day(30));
  await picture(page, '06-result');
  await page.getByRole('button', { name: 'Gửi kết quả' }).click();
  await expect(page.getByText('Đã gửi kết quả cho chủ thú cưng.')).toBeVisible();
  await show(page, page.getByText('Đã gửi kết quả cho chủ thú cưng.'), 2.5);

  // UC25, UC17
  await switchUser(page, 'an.owner@example.com', '7. The owner is notified and gets a care reminder automatically (UC25, UC17)');
  await page.goto('/notifications');
  await pause(page, 2.5);
  await page.goto('/reminders');
  const reminder = page.getByTestId('reminder-row').filter({ hasText: vn(day(30)) }).filter({ hasText: 'Vắc-xin 7 bệnh' });
  await show(page, reminder, 3);
  await picture(page, '07-reminders');

  // UC20
  await caption(page, '8. The owner reviews the service; the rating is public (UC20)');
  await page.goto('/bookings');
  const done = page.getByTestId('booking-row').filter({ hasText: SERVICE });
  await show(page, done, 1.5);
  await done.getByRole('link', { name: 'Viết đánh giá' }).click();
  await page.getByLabel('Số sao (1–5)').selectOption('5');
  await page.getByLabel('Nhận xét').fill('Nhân viên nhẹ nhàng, bé rất thích.');
  await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
  await expect(page.getByText('Đánh giá đã được công khai.')).toBeVisible();
  await pause(page);
  await page.goto('/facilities');
  await page.getByLabel('Từ khóa').fill('Mèo Mập');
  await page.getByRole('button', { name: 'Tìm kiếm' }).click();
  await page.getByRole('link', { name: FACILITY }).click();
  await show(page, page.locator('#reviews article'), 3);
  await picture(page, '08-review');
  await caption(page, 'One pet, one profile, followed from booking to reminder. Thank you!');
  await pause(page, 4);
});
