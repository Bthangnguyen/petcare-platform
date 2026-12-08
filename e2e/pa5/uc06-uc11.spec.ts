import { book, data, day, expect, facilityByName, login, nextSunday, nextWorkingDay, note, send, shot, test, vn, windowOf } from './harness';

const ALL_APPROVED = ['Bubble Pet Grooming', 'Happy Paws Pet Spa', 'Pet Hotel Sài Gòn', 'Phòng khám thú y Pet Care 24'];

test('TC-UC06-01 Search without login; unapproved facilities are hidden', async ({ page }) => {
  await page.goto('/facilities');
  const names = page.locator('article.facility-card h2');
  await expect(names).toHaveCount(4);
  expect((await names.allInnerTexts()).sort()).toEqual([...ALL_APPROVED].sort());
  await expect(page.getByText('chờ duyệt')).toHaveCount(0);
  await shot(page, 'TC-UC06-01');
  note(`Without login /facilities lists 4 approved facilities: ${(await names.allInnerTexts()).join(', ')}. No pending facility is listed.`);
});

test('TC-UC06-02 Filter by area, type and price, then reset', async ({ page }) => {
  await page.goto('/facilities');
  await page.getByLabel('Khu vực').selectOption('Quận 3');
  await page.getByLabel('Loại dịch vụ').selectOption('VETERINARY');
  await page.getByLabel('Giá từ (₫)').fill('100000');
  await page.getByLabel('Giá tối đa (₫)').fill('200000');
  await page.getByRole('button', { name: 'Tìm kiếm' }).click();
  const names = page.locator('article.facility-card h2');
  await expect(names).toHaveText(['Phòng khám thú y Pet Care 24']);
  await shot(page, 'TC-UC06-02');
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).first().click();
  await expect(names).toHaveCount(4);
  note('The filters return 1 facility, "Phòng khám thú y Pet Care 24"; "Xóa bộ lọc" restores the 4 approved facilities.');
});

test('TC-UC06-03 A keyword that matches nothing', async ({ page }) => {
  await page.goto('/facilities');
  await page.getByLabel('Từ khóa').fill('KhongTonTai');
  await page.getByRole('button', { name: 'Tìm kiếm' }).click();
  await expect(page.getByText('Không tìm thấy cơ sở phù hợp. Hãy mở rộng khu vực hoặc bỏ bớt bộ lọc.')).toBeVisible();
  await expect(page.locator('article.facility-card')).toHaveCount(0);
  note('No facility is listed; the message "Không tìm thấy cơ sở phù hợp. Hãy mở rộng khu vực hoặc bỏ bớt bộ lọc." is shown.');
});

test('TC-UC06-04 Sort by price and open the facility page', async ({ page }) => {
  await page.goto('/facilities');
  const prices = async () => (await page.locator('article.facility-card strong').allInnerTexts()).map((t) => Number(t.replace(/\D/g, '')));
  await page.getByLabel('Sắp xếp').selectOption('priceAsc');
  await expect.poll(async () => (await prices())[0]).toBe(80000);
  const ascending = await prices();
  expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
  await page.getByLabel('Sắp xếp').selectOption('priceDesc');
  await expect.poll(async () => (await prices())[0]).toBe(200000);
  const descending = await prices();
  expect(descending).toEqual([...descending].sort((a, b) => b - a));
  await page.getByRole('link', { name: 'Happy Paws Pet Spa' }).click();
  await expect(page.getByRole('heading', { name: 'Happy Paws Pet Spa' })).toBeVisible();
  await expect(page.getByText('25 Lê Thánh Tôn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh')).toBeVisible();
  await expect(page.getByText('08:00 – 17:00, thứ Hai đến thứ Bảy')).toBeVisible();
  await expect(page.getByText('0281234567')).toBeVisible();
  await expect(page.locator('table.table tbody tr')).toHaveCount(3);
  await expect(page.getByText('Nhân viên: Phạm Thanh Hằng, Võ Quốc Bảo')).toBeVisible();
  await shot(page, 'TC-UC06-04');
  note(`Starting prices ascending ${ascending.join(' < ')} and descending ${descending.join(' > ')}. The page of Happy Paws Pet Spa shows address, opening hours, phone, 3 services with prices and the staff Phạm Thanh Hằng, Võ Quốc Bảo.`);
});

async function chooseSpaService(page: import('@playwright/test').Page, date: string) {
  const spa = await facilityByName(page, 'Happy Paws Pet Spa');
  await page.goto(`/facilities/${spa.id}`);
  await page.getByRole('radio', { name: /^Tắm vệ sinh/ }).check();
  await page.getByLabel('3. Chọn ngày').fill(date);
}

test('TC-UC08-01 Free 30-minute slots on a working day', async ({ page }) => {
  const date = nextWorkingDay();
  await chooseSpaService(page, date);
  const slots = page.locator('button[data-testid^="slot-"]');
  await expect(slots.first()).toBeVisible();
  const texts = await slots.allInnerTexts();
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  for (const text of texts) {
    const [start, end] = text.split(' – ').map((t) => minutes(t.trim())) as [number, number];
    expect(start % 30).toBe(0);
    expect((start >= 480 && end <= 720) || (start >= 780 && end <= 1020), text).toBe(true);
    await expect(slots.filter({ hasText: text })).toHaveAttribute('title', /Phạm Thanh Hằng|Võ Quốc Bảo/);
  }
  await shot(page, 'TC-UC08-01');
  note(`For ${vn(date)}: ${texts.length} free slots in 30-minute steps from ${texts[0]} to ${texts[texts.length - 1]}, none crossing the 12:00–13:00 break; each slot names the available staff.`);
});

test('TC-UC08-02 Nearest dates when the facility is closed', async ({ page }) => {
  const date = nextSunday();
  await chooseSpaService(page, date);
  await expect(page.getByTestId('no-slots')).toBeVisible();
  await expect(page.locator('button[data-testid^="slot-"]')).toHaveCount(0);
  const proposals = page.locator('.alert button');
  const labels = await proposals.allInnerTexts();
  expect(labels.length).toBeGreaterThan(0);
  expect(labels.length).toBeLessThanOrEqual(3);
  await shot(page, 'TC-UC08-02');
  note(`Sunday ${vn(date)} has no slot; ${labels.length} nearest dates are proposed: ${labels.join(', ')}.`);
});

test('TC-UC08-03 A past date is rejected', async ({ page }) => {
  const spa = await facilityByName(page, 'Happy Paws Pet Spa');
  const service = spa.services.find((s) => s.name === 'Tắm vệ sinh');
  const response = await page.request.get(`/api/facilities/${spa.id}/availability?serviceId=${service.id}&date=2025-01-01`);
  const body = await response.json();
  expect(response.status()).toBe(400);
  expect(JSON.stringify(body.error)).toContain('Không thể chọn ngày trong quá khứ.');
  note('GET availability for 2025-01-01 returns HTTP 400 with "Không thể chọn ngày trong quá khứ.".');
});

test('TC-UC08-04 A boarding-only facility offers no time slots', async ({ page }) => {
  const hotel = await facilityByName(page, 'Pet Hotel Sài Gòn');
  expect(hotel.services.map((s) => [s.name, s.type, s.durationMinutes])).toEqual([['Lưu trú chó nhỏ (mỗi đêm)', 'BOARDING', null]]);
  await page.goto(`/facilities/${hotel.id}`);
  await expect(page.getByRole('cell', { name: 'Theo đêm' })).toBeVisible();
  await expect(page.getByText('Cơ sở này chỉ có dịch vụ lưu trú theo đêm; đặt phòng lưu trú sẽ có ở phiên bản sau.')).toBeVisible();
  await expect(page.locator('button[data-testid^="slot-"]')).toHaveCount(0);
  await shot(page, 'TC-UC08-04');
  note('The only service is "Lưu trú chó nhỏ (mỗi đêm)" (per night); the page says boarding booking comes later and shows no time slot.');
});

test('TC-UC09-01 Upcoming and past bookings', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/bookings');
  await expect(page.getByRole('heading', { name: 'Sắp tới' })).toBeVisible();
  const mine = await data<{ upcoming: any[]; past: any[] }>(page, '/api/bookings/mine');
  await expect(page.getByTestId('booking-row')).toHaveCount(mine.upcoming.length + mine.past.length);
  expect(mine.upcoming.length).toBeGreaterThan(0);
  for (const status of ['COMPLETED', 'NO_SHOW', 'CANCELLED']) expect(mine.past.some((b) => b.status === status), status).toBe(true);
  await expect(page.getByText('Lý do hủy: Chủ thú cưng đổi lịch sang tuần sau')).toBeVisible();
  await shot(page, 'TC-UC09-01');
  note(`"Sắp tới" lists ${mine.upcoming.length} bookings (statuses ${[...new Set(mine.upcoming.map((b) => b.status))].join(', ')}); "Đã qua" lists ${mine.past.length} (${[...new Set(mine.past.map((b) => b.status))].join(', ')}), the cancelled one with its reason.`);
});

test('TC-UC09-02 Cancel a booking more than 2 hours before the start', async ({ page, browser, app }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/bookings');
  const row = page.getByTestId('booking-row').filter({ hasText: 'Khám tổng quát' }).filter({ hasText: vn(day(1)) });
  await row.getByRole('button', { name: 'Hủy lịch' }).click();
  await row.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByText('Đã hủy lịch hẹn. Khung giờ được giải phóng và cơ sở đã được thông báo.')).toBeVisible();
  await expect(row).toContainText('Đã hủy');
  await expect(row).toContainText('Lý do hủy: Chủ thú cưng hủy lịch');
  await shot(page, 'TC-UC09-02');
  const clinic = await facilityByName(page, 'Phòng khám thú y Pet Care 24');
  const service = clinic.services.find((s) => s.name === 'Khám tổng quát');
  const free = await data<{ slots: { start: string }[] }>(page, `/api/facilities/${clinic.id}/availability?serviceId=${service.id}&date=${day(1)}`);
  const sunday = new Date(`${day(1)}T00:00:00Z`).getUTCDay() === 0;
  if (!sunday) expect(free.slots.map((s) => s.start)).toContain('16:00');
  const owner = await windowOf(browser, app, 'hung.fo@example.com');
  await owner.goto('/notifications');
  await expect(owner.getByText('Lịch hẹn đã bị hủy')).toBeVisible();
  note(`The booking becomes "Đã hủy" with reason "Chủ thú cưng hủy lịch" and moves to "Đã qua"; ${sunday ? 'the clinic is closed on that day' : 'the 16:00 slot is free again'}; hung.fo@example.com receives "Lịch hẹn đã bị hủy".`);
});

test('TC-UC09-03 A booking that cannot be cancelled online', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  const mine = await data<{ upcoming: any[]; past: any[] }>(page, '/api/bookings/mine');
  const booking = [...mine.upcoming, ...mine.past].find((b) => b.status === 'CHECKED_IN' && b.service.name === 'Cắt tỉa tạo kiểu');
  const reply = await send(page, 'post', `/api/bookings/${booking.id}/cancel`);
  expect(reply.status).toBe(409);
  expect(reply.code).toBe('CANCEL_NOT_ALLOWED');
  expect(reply.message).toContain('0283344556');
  await page.goto('/bookings');
  await expect(page.getByTestId('booking-row').filter({ hasText: 'Cắt tỉa tạo kiểu' }).getByRole('button', { name: 'Hủy lịch' })).toHaveCount(0);
  note(`The request is rejected with 409 CANCEL_NOT_ALLOWED: "${reply.message}". The page offers no "Hủy lịch" button for that booking.`);
});

test('TC-UC09-04 Empty state without bookings', async ({ page }) => {
  await login(page, 'binh.owner@example.com');
  await page.goto('/bookings');
  await expect(page.getByText('Bạn chưa có lịch hẹn nào.')).toBeVisible();
  await expect(page.getByTestId('booking-row')).toHaveCount(0);
  await page.getByRole('link', { name: 'Tìm cơ sở để đặt lịch' }).click();
  await expect(page).toHaveURL(/\/facilities$/);
  note('"Bạn chưa có lịch hẹn nào." is shown with a link that opens /facilities.');
});

test('TC-UC11-01 Filter the bookings of a facility', async ({ page }) => {
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/bookings');
  await page.getByLabel('Cơ sở', { exact: true }).selectOption({ label: 'Bubble Pet Grooming' });
  await page.getByLabel('Trạng thái').selectOption('CONFIRMED');
  const rows = page.getByTestId('facility-booking-row');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Bubble Pet Grooming');
  await expect(rows).toContainText('Đã xác nhận');
  await expect(rows).toContainText('Thú cưng: Milo');
  await expect(rows).toContainText('Dị ứng: Thịt gà');
  await shot(page, 'TC-UC11-01');
  note('Only the confirmed booking of Bubble Pet Grooming of today is listed, with the pet name Milo and the allergy "Thịt gà".');
});

test('TC-UC11-02 Advance a booking from confirmed to completed', async ({ page, browser, app }) => {
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const date = nextWorkingDay();
  await book(owner, 'Happy Paws Pet Spa', 'Tắm vệ sinh', date, '09:00');
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/bookings');
  await page.getByLabel('Ngày').fill(date);
  const row = page.getByTestId('facility-booking-row').filter({ hasText: '09:00' });
  for (const [button, label] of [['Check-in', 'Đã check-in'], ['Bắt đầu', 'Đang thực hiện'], ['Hoàn thành', 'Hoàn thành']] as const) {
    await row.getByRole('button', { name: button, exact: true }).click();
    await expect(row.locator('.chip').first()).toHaveText(label);
  }
  await shot(page, 'TC-UC11-02');
  await owner.goto('/notifications');
  await expect(owner.getByText('Cập nhật lịch hẹn')).toHaveCount(3);
  note('Status goes Đã xác nhận → Đã check-in → Đang thực hiện → Hoàn thành; the pet owner has 3 notifications "Cập nhật lịch hẹn".');
});

test('TC-UC11-03 Reassign the staff member; an ineligible one is rejected', async ({ page, browser, app }) => {
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const date = nextWorkingDay();
  const bookingId = await book(owner, 'Happy Paws Pet Spa', 'Tắm vệ sinh', date, '10:00', 'Phạm Thanh Hằng');
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/bookings');
  await page.getByLabel('Ngày').fill(date);
  const row = page.getByTestId('facility-booking-row').filter({ hasText: '10:00' });
  await row.getByRole('button', { name: 'Đổi nhân viên' }).click();
  await row.getByLabel('Chọn nhân viên mới').selectOption({ label: 'Võ Quốc Bảo' });
  await row.getByRole('button', { name: 'Lưu nhân viên' }).click();
  await expect(row).toContainText('Nhân viên: Võ Quốc Bảo');
  await shot(page, 'TC-UC11-03');
  const bubble = await facilityByName(page, 'Bubble Pet Grooming');
  const reply = await send(page, 'post', `/api/facility-bookings/${bookingId}/reassign`, { staffId: bubble.staff[0]!.id });
  expect(reply.status).toBe(400);
  expect(reply.message).toContain('Nhân viên không thực hiện dịch vụ này.');
  note(`The booking moves to Võ Quốc Bảo; reassigning to ${bubble.staff[0]!.name} of another facility returns HTTP 400 "${reply.message}".`);
});

test('TC-UC11-04 Cancelling from the facility needs a reason', async ({ page, browser, app }) => {
  const owner = await windowOf(browser, app, 'an.owner@example.com');
  const date = nextWorkingDay();
  await book(owner, 'Happy Paws Pet Spa', 'Tắm vệ sinh', date, '14:00');
  await login(page, 'lan.fo@example.com');
  await page.goto('/facility/bookings');
  await page.getByLabel('Ngày').fill(date);
  const row = page.getByTestId('facility-booking-row').filter({ hasText: '14:00' });
  await row.getByRole('button', { name: 'Hủy lịch' }).click();
  await row.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByText('Vui lòng nhập lý do hủy.').first()).toBeVisible();
  await expect(row).toContainText('Đã xác nhận');
  await row.getByLabel('Lý do hủy').fill('Nhân viên nghỉ đột xuất');
  await row.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(row).toContainText('Đã hủy');
  await expect(row).toContainText('Lý do hủy: Nhân viên nghỉ đột xuất');
  await shot(page, 'TC-UC11-04');
  await owner.goto('/notifications');
  await expect(owner.getByText(/đã bị cơ sở hủy \(Nhân viên nghỉ đột xuất\)/)).toBeVisible();
  note('Without a reason: "Vui lòng nhập lý do hủy." and the booking stays confirmed. With the reason it becomes "Đã hủy", the reason is saved and the pet owner is notified.');
});
