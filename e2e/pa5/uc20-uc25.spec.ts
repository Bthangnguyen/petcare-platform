import type { Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { PASSWORD, data, expect, facilityByName, login, note, send, shot, test, windowOf } from './harness';

const bookings = async (page: Page) => {
  const mine = await data<{ upcoming: any[]; past: any[] }>(page, '/api/bookings/mine');
  return [...mine.upcoming, ...mine.past];
};
const completedSpa = async (page: Page) => (await bookings(page)).find((b) => b.status === 'COMPLETED' && b.service.name === 'Tắm và cắt tỉa lông');
const PUBLISHED = 'Đánh giá đã được công khai.';
const HELD = 'Nhận xét chứa từ cấm, đang chờ kiểm duyệt và chưa được công khai.';
const DUPLICATE = 'Bạn đã đánh giá lịch hẹn này. Hãy sửa đánh giá hiện có trong 7 ngày.';
const spaCard = (page: Page) => page.getByTestId('booking-row').filter({ hasText: 'Tắm và cắt tỉa lông' });

async function writeReview(page: Page, stars: string, comment: string) {
  await page.goto('/bookings');
  await spaCard(page).getByRole('link', { name: 'Viết đánh giá' }).click();
  await page.getByLabel('Số sao (1–5)').selectOption(stars);
  await page.getByLabel('Nhận xét').fill(comment);
  await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
}

async function spaReviews(page: Page) {
  const spa = await facilityByName(page, 'Happy Paws Pet Spa');
  await page.goto(`/facilities/${spa.id}`);
  const section = page.locator('#reviews');
  await expect(section.getByRole('heading', { name: 'Đánh giá của khách hàng' })).toBeVisible();
  return section;
}

test('TC-UC20-01 A review of a completed booking is published', async ({ page, browser, app }) => {
  await login(page, 'an.owner@example.com');
  await writeReview(page, '5', 'Nhân viên nhẹ nhàng, bé rất thích.');
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  const visitor = await windowOf(browser, app);
  const section = await spaReviews(visitor);
  await expect(section).toContainText('★ 5.0/5 · 1 đánh giá');
  await expect(section).toContainText('Nhân viên nhẹ nhàng, bé rất thích.');
  await shot(visitor, 'TC-UC20-01');
  await visitor.goto('/facilities');
  await visitor.getByLabel('Sắp xếp').selectOption('ratingDesc');
  await expect(visitor.locator('article.facility-card h2').first()).toHaveText('Happy Paws Pet Spa');
  note(`"${PUBLISHED}"; the facility page shows the review with ★ 5.0/5 · 1 đánh giá and Happy Paws Pet Spa comes first when sorted by rating.`);
});

test('TC-UC20-02 Incomplete bookings and other owners cannot review', async ({ page, browser, app }) => {
  await login(page, 'an.owner@example.com');
  const confirmed = (await bookings(page)).find((b) => b.status === 'CONFIRMED');
  const early = await send(page, 'post', '/api/reviews', { bookingId: confirmed.id, rating: 5, comment: 'Chưa dùng dịch vụ' });
  expect(early.message).toBe('Chỉ có thể đánh giá lịch hẹn đã hoàn thành.');
  await page.goto(`/reviews/new?booking=${confirmed.id}`);
  await expect(page.getByText('Chỉ có thể đánh giá lịch hẹn đã hoàn thành của bạn.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi đánh giá' })).toHaveCount(0);
  await shot(page, 'TC-UC20-02');
  const done = await completedSpa(page);
  const other = await windowOf(browser, app, 'binh.owner@example.com');
  const foreign = await send(other, 'post', '/api/reviews', { bookingId: done.id, rating: 1, comment: 'Không phải lịch của tôi' });
  expect(foreign.status).toBe(404);
  expect(foreign.message).toBe('Không tìm thấy lịch hẹn của bạn.');
  note(`A confirmed booking is rejected with "${early.message}" and the page offers no form. Another owner gets 404 "${foreign.message}".`);
});

test('TC-UC20-03 One review per booking, editable within 7 days', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  const done = await completedSpa(page);
  await writeReview(page, '4', 'Dịch vụ ổn.');
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  const again = await send(page, 'post', '/api/reviews', { bookingId: done.id, rating: 5, comment: 'Gửi lần hai' });
  expect(again.message).toBe(DUPLICATE);
  await spaCard(page).getByRole('link', { name: 'Xem / sửa đánh giá' }).click();
  await page.getByLabel('Số sao (1–5)').selectOption('5');
  await page.getByLabel('Nhận xét').fill('Dịch vụ rất tốt sau khi trao đổi thêm.');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  const section = await spaReviews(page);
  await expect(section).toContainText('★ 5.0/5 · 1 đánh giá');
  await expect(section).toContainText('Dịch vụ rất tốt sau khi trao đổi thêm.');
  await shot(page, 'TC-UC20-03');
  note(`A second review is rejected with "${DUPLICATE}". Editing within 7 days works and the page shows the new text and 5 stars. Step 3 (after 7 days) is covered by the automated test backend/tests/uc20.test.ts.`);
});

test('TC-UC20-04 Banned words hide a review; accented words are not flagged', async ({ page, browser, app }) => {
  await login(page, 'an.owner@example.com');
  await writeReview(page, '2', 'Phục vụ vcl.');
  await expect(page.getByText(HELD)).toBeVisible();
  const visitor = await windowOf(browser, app);
  const hidden = await spaReviews(visitor);
  await expect(hidden).toContainText('Chưa có đánh giá');
  await expect(hidden).not.toContainText('Phục vụ');
  await page.goto('/bookings');
  await spaCard(page).getByRole('link', { name: 'Xem / sửa đánh giá' }).click();
  const clean = 'Dịch vụ đủ tốt, dù cuối tuần hơi đông nhưng giữ vệ sinh rất dự phòng, nhân viên đeo găng cẩn thận.';
  await page.getByLabel('Nhận xét').fill(clean);
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText(PUBLISHED)).toBeVisible();
  const shown = await spaReviews(visitor);
  await expect(shown).toContainText(clean);
  await shot(visitor, 'TC-UC20-04');
  note(`The review with a banned word gives "${HELD}" and is neither shown nor counted. After editing to clean accented Vietnamese it is published and shown.`);
});

const PENDING = 'Pet Mới Mở (chờ duyệt)';
const pendingCard = (page: Page, name: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

async function openPending(page: Page, name: string) {
  await page.goto('/admin/facilities');
  await pendingCard(page, name).getByRole('link', { name: 'Xem hồ sơ' }).click();
  await expect(page.getByRole('heading', { name: 'Quyết định hồ sơ' })).toBeVisible();
}
const audit = (database: string) => {
  const db = new Database(database, { readonly: true });
  const rows = db.prepare('SELECT action_type, message FROM admin_actions').all() as { action_type: string; message: string | null }[];
  db.close();
  return rows;
};

test('TC-UC21-01 Approve a pending application', async ({ page, browser, app, database }) => {
  await login(page, 'admin@example.com');
  await page.goto('/admin');
  const counter = page.getByText('hồ sơ đang chờ xem xét.');
  await expect(counter).toBeVisible();
  const before = Number((await counter.innerText()).match(/\d+/)![0]);
  await openPending(page, PENDING);
  await expect(page.getByText('giay-phep-kinh-doanh.pdf')).toBeVisible();
  await expect(page.getByText('lan.fo@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận duyệt' }).click();
  await expect(page.getByText('Đã duyệt cơ sở và thông báo cho chủ cơ sở.')).toBeVisible();
  await shot(page, 'TC-UC21-01');
  await page.goto('/admin');
  await expect(counter).toContainText(`${before - 1} `);
  expect(audit(database)).toHaveLength(1);
  const owner = await windowOf(browser, app, 'lan.fo@example.com');
  await owner.goto('/notifications');
  await expect(owner.getByText('Cơ sở đã được duyệt')).toBeVisible();
  const facilities = await data<{ id: string; name: string }[]>(owner, '/api/facility-owner/facilities');
  const added = await send(owner, 'post', '/api/facility-owner/services', {
    facilityId: facilities.find((f) => f.name === PENDING)!.id, name: 'Tắm cơ bản', type: 'GROOMING', durationMinutes: 60, price: 100000, capacity: null, description: '',
  });
  expect(added.status, added.message).toBe(201);
  await owner.goto('/facilities');
  await expect(owner.getByRole('link', { name: PENDING })).toBeVisible();
  note(`Approved: "Đã duyệt cơ sở và thông báo cho chủ cơ sở.", pending count ${before} → ${before - 1}, one audit record. The owner gets "Cơ sở đã được duyệt" and, once a service is active, the facility appears in the public search.`);
});

test('TC-UC21-02 Rejecting needs a reason', async ({ page, browser, app }) => {
  await login(page, 'admin@example.com');
  await openPending(page, PENDING);
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận từ chối' }).click();
  await expect(page.locator('#decision-note-error')).toBeVisible();
  const validation = await page.locator('#decision-note-error').innerText();
  await expect(page.locator('.chip').first()).toHaveText('Chờ duyệt');
  const reason = 'Giấy phép đã hết hạn.';
  await page.getByLabel('Lý do từ chối *').fill(reason);
  await page.getByRole('button', { name: 'Xác nhận từ chối' }).click();
  await expect(page.getByText('Đã từ chối hồ sơ và gửi lý do cho chủ cơ sở.')).toBeVisible();
  await shot(page, 'TC-UC21-02');
  const owner = await windowOf(browser, app, 'lan.fo@example.com');
  await owner.goto('/notifications');
  await expect(owner.getByText(new RegExp(reason.replace('.', '\\.'))).first()).toBeVisible();
  await owner.goto('/facility/applications');
  const card = pendingCard(owner, PENDING);
  await expect(card).toContainText('Bị từ chối');
  await expect(card).toContainText(reason);
  await expect(card.getByRole('link', { name: 'Sửa hồ sơ' })).toBeVisible();
  note(`Without a reason: "${validation}" and the status stays "Chờ duyệt". With the reason the application is "Bị từ chối", the owner is notified, sees the reason and can edit and resubmit.`);
});

test('TC-UC21-03 Duplicate address warning and request for information', async ({ page, browser, app, database }) => {
  const name = 'Happy Paws Quận 1 (chờ duyệt)';
  await login(page, 'admin@example.com');
  await openPending(page, name);
  await expect(page.getByText('Cảnh báo trùng địa chỉ')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Duyệt', exact: true })).toBeEnabled();
  await shot(page, 'TC-UC21-03');
  await page.getByRole('button', { name: 'Yêu cầu bổ sung', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận yêu cầu bổ sung' }).click();
  await expect(page.locator('#decision-note-error')).toBeVisible();
  const question = 'Vui lòng giải thích vì sao trùng địa chỉ với Happy Paws Pet Spa.';
  await page.getByLabel('Thông tin cần bổ sung *').fill(question);
  await page.getByRole('button', { name: 'Xác nhận yêu cầu bổ sung' }).click();
  await expect(page.getByText('Đã gửi yêu cầu bổ sung cho chủ cơ sở.')).toBeVisible();
  expect(audit(database)).toHaveLength(1);
  const owner = await windowOf(browser, app, 'hung.fo@example.com');
  await owner.goto('/facility/applications');
  await expect(pendingCard(owner, name)).toContainText('Cần bổ sung thông tin');
  await expect(pendingCard(owner, name)).toContainText(question);
  await owner.goto('/notifications');
  await expect(owner.getByText(/trùng địa chỉ với Happy Paws Pet Spa/).first()).toBeVisible();
  note('The warning "Cảnh báo trùng địa chỉ" is shown and does not block a decision. An empty question is refused; with the question the status is "Cần bổ sung thông tin", one audit record is saved and the owner receives the question.');
});

test('TC-UC21-04 No second decision; administrators only', async ({ page, browser, app, database }) => {
  await login(page, 'admin@example.com');
  await openPending(page, PENDING);
  const second = await page.context().newPage();
  await second.goto(page.url());
  await expect(second.getByRole('heading', { name: 'Quyết định hồ sơ' })).toBeVisible();
  await page.getByRole('button', { name: 'Duyệt', exact: true }).click();
  await page.getByRole('button', { name: 'Xác nhận duyệt' }).click();
  await expect(page.getByText('Đã duyệt cơ sở và thông báo cho chủ cơ sở.')).toBeVisible();
  await second.getByRole('button', { name: 'Duyệt', exact: true }).click();
  const response = second.waitForResponse((r) => r.url().includes('/decision'));
  await second.getByRole('button', { name: 'Xác nhận duyệt' }).click();
  expect((await response).status()).toBe(409);
  const error = second.getByRole('alert').first();
  await expect(error).toBeVisible();
  const message = await error.innerText();
  await expect(second.getByRole('button', { name: 'Xác nhận duyệt' })).toBeDisabled();
  await expect(second.getByRole('button', { name: 'Tải lại hồ sơ' })).toBeVisible();
  await shot(second, 'TC-UC21-04');
  expect(audit(database)).toHaveLength(1);
  const statuses: number[] = [];
  for (const email of ['an.owner@example.com', 'lan.fo@example.com', 'hang.staff@example.com']) {
    const other = await windowOf(browser, app, email);
    await other.goto('/admin');
    await expect(other).not.toHaveURL(/\/admin/);
    statuses.push((await other.request.get('/api/admin/facilities')).status());
  }
  expect(statuses).toEqual([403, 403, 403]);
  note(`Tab 2 receives HTTP 409 ("${message}"), its confirm button is disabled and it offers "Tải lại hồ sơ"; only one audit record exists. Pet owner, facility owner and staff are redirected from /admin and get 403 from /api/admin.`);
});

const NEUTRAL = 'Nếu e-mail khớp với một tài khoản, liên kết đặt lại mật khẩu đã được gửi.';
const INVALID = 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.';
const DONE = 'Mật khẩu đã được đặt lại. Hãy đăng nhập bằng mật khẩu mới.';
const outbox = (page: Page) => data<{ to: string; body: string }[]>(page, '/api/dev/outbox');

async function requestLink(page: Page, email: string): Promise<void> {
  await page.goto('/forgot-password');
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Gửi liên kết đặt lại' }).click();
  await expect(page.getByText(NEUTRAL)).toBeVisible();
}
async function resetPath(page: Page, email: string): Promise<string> {
  const mail = (await outbox(page)).find((m) => m.to === email)!;
  const link = new URL(/(https?:\/\/\S+)/.exec(mail.body)![1]!);
  return `${link.pathname}${link.search}`;
}
async function newPassword(page: Page, password: string, confirmation = password) {
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
  await page.getByLabel('Nhập lại mật khẩu mới').fill(confirmation);
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
}

test('TC-UC24-01 Reset the password; old password and sessions stop working', async ({ page, browser, app }) => {
  const windowA = await windowOf(browser, app, 'binh.owner@example.com');
  await requestLink(page, 'binh.owner@example.com');
  const path = await resetPath(page, 'binh.owner@example.com');
  await page.goto(path);
  await newPassword(page, 'MatKhauMoi123');
  await expect(page.getByText(DONE)).toBeVisible();
  await shot(page, 'TC-UC24-01');
  await windowA.goto('/pets');
  await expect(windowA).toHaveURL(/\/login/);
  await windowA.getByLabel('E-mail').fill('binh.owner@example.com');
  await windowA.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await windowA.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(windowA.getByRole('alert').first()).toContainText('E-mail hoặc mật khẩu không đúng.');
  await login(windowA, 'binh.owner@example.com', 'MatKhauMoi123');
  note(`The neutral message is shown and the outbox holds the reset link; "${DONE}". The old session is sent to the login page, the old password is rejected and the new one works.`);
});

test('TC-UC24-02 Same message for unknown e-mail and locked account', async ({ page }) => {
  const before = (await outbox(page)).length;
  await requestLink(page, 'nobody.unknown@example.com');
  for (let i = 0; i < 5; i += 1) await send(page, 'post', '/api/auth/login', { email: 'binh.owner@example.com', password: 'sai-mat-khau' });
  const locked = await send(page, 'post', '/api/auth/login', { email: 'binh.owner@example.com', password: PASSWORD });
  expect(locked.status).toBeGreaterThanOrEqual(400);
  await requestLink(page, 'binh.owner@example.com');
  await shot(page, 'TC-UC24-02');
  expect((await outbox(page)).length).toBe(before);
  note(`Both requests show "${NEUTRAL}" and the outbox stays at ${before} mails (the locked account answers login with "${locked.message}").`);
});

test('TC-UC24-03 Invalid or used links are rejected', async ({ page }) => {
  await page.goto('/reset-password?token=invalid-token-123');
  await expect(page.getByText(INVALID)).toBeVisible();
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toHaveCount(0);
  await requestLink(page, 'binh.owner@example.com');
  const path = await resetPath(page, 'binh.owner@example.com');
  await page.goto(path);
  await newPassword(page, 'MatKhauMoi123');
  await expect(page.getByText(DONE)).toBeVisible();
  await page.goto(path);
  await expect(page.getByText(INVALID)).toBeVisible();
  await shot(page, 'TC-UC24-03');
  await page.getByRole('link', { name: 'Yêu cầu liên kết mới' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  note(`An invented token and an already used link both show "${INVALID}" without the password form; "Yêu cầu liên kết mới" opens /forgot-password. (Expiry after 15 minutes is covered by backend/tests/uc24.test.ts.)`);
});

test('TC-UC24-04 Password errors do not consume the link', async ({ page }) => {
  await requestLink(page, 'binh.owner@example.com');
  await page.goto(await resetPath(page, 'binh.owner@example.com'));
  await newPassword(page, '123456');
  await expect(page.getByText('Mật khẩu phải có ít nhất 8 ký tự.')).toBeVisible();
  await newPassword(page, 'NewPass123', 'NewPass999');
  await expect(page.getByText('Mật khẩu nhập lại không khớp.')).toBeVisible();
  await shot(page, 'TC-UC24-04');
  await newPassword(page, 'NewPass123');
  await expect(page.getByText(DONE)).toBeVisible();
  note('"Mật khẩu phải có ít nhất 8 ký tự." and "Mật khẩu nhập lại không khớp." are shown; the same link then accepts a valid password.');
});

const badge = async (page: Page) => Number((await page.getByRole('link', { name: /^Thông báo, \d+ chưa đọc/ }).getAttribute('aria-label'))!.match(/\d+/)![0]);

test('TC-UC25-01 Notifications newest first with the unread count', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/notifications');
  const list = await data<{ items: { createdAt: string; isRead: boolean }[]; unread: number }>(page, '/api/notifications');
  await expect(page.locator('article.notice')).toHaveCount(list.items.length);
  expect(list.items.map((n) => n.createdAt)).toEqual([...list.items.map((n) => n.createdAt)].sort().reverse());
  expect(list.unread).toBe(list.items.filter((n) => !n.isRead).length);
  await expect.poll(() => badge(page)).toBe(list.unread);
  await shot(page, 'TC-UC25-01');
  note(`/notifications lists ${list.items.length} items newest first (${list.unread} unread); the header badge shows ${list.unread}.`);
});

test('TC-UC25-02 Mark one notification as read', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/notifications');
  await expect(page.locator('article.notice.unread').first()).toBeVisible();
  const unread = await page.locator('article.notice.unread').count();
  await expect.poll(() => badge(page)).toBe(unread);
  await page.getByRole('button', { name: 'Đánh dấu đã đọc' }).first().click();
  await expect(page.locator('article.notice.unread')).toHaveCount(unread - 1);
  await expect.poll(() => badge(page), { timeout: 3_000 }).toBe(unread - 1);
  await shot(page, 'TC-UC25-02');
  note(`The item becomes read and the header badge drops from ${unread} to ${unread - 1} at once, without reloading the page.`);
});

test('TC-UC25-03 Mark all notifications as read', async ({ page }) => {
  await login(page, 'an.owner@example.com');
  await page.goto('/notifications');
  await expect(page.locator('article.notice.unread').first()).toBeVisible();
  const unread = await page.locator('article.notice.unread').count();
  await page.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }).click();
  await expect(page.locator('article.notice.unread')).toHaveCount(0);
  await expect.poll(() => badge(page), { timeout: 3_000 }).toBe(0);
  await shot(page, 'TC-UC25-03');
  note(`All ${unread} unread items become read and the header badge drops to 0 at once.`);
});

test('TC-UC25-04 Empty state without notifications', async ({ page }) => {
  await login(page, 'binh.owner@example.com');
  await page.goto('/notifications');
  await expect(page.getByText('Bạn chưa có thông báo nào. Cập nhật về lịch hẹn sẽ xuất hiện ở đây.')).toBeVisible();
  await expect.poll(() => badge(page)).toBe(0);
  note('The list is empty, the unread count is 0 and the message "Bạn chưa có thông báo nào. Cập nhật về lịch hẹn sẽ xuất hiện ở đây." is shown.');
});
