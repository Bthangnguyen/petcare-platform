import { Page, expect, test } from '@playwright/test';
import { actual, apiLogin, createPetApi, ddmmyyyy, registerOwner } from './helpers';

/** UC17 Care reminders. Every test uses a new owner, so the tests of all browser projects stay independent. */

/** The local date (UTC+7, the time zone of the server) that is a number of days from today. */
const inDays = (n: number) => new Date(Date.now() + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);

async function ownerWithPet(page: Page) {
  const account = await registerOwner(page.request);
  await apiLogin(page, account);
  return createPetApi(page, 'Bống');
}

async function vaccinate(page: Page, petId: string, vaccineName: string, revaccinationDate: string, injectionDate = inDays(-1)) {
  const res = await page.request.post(`/api/pets/${petId}/vaccinations`, { data: { vaccineName, injectionDate, revaccinationDate } });
  expect(res.status()).toBe(201);
}

const rows = (page: Page) => page.getByTestId('reminder-row');
const section = (page: Page, name: string) => page.getByRole('region', { name });

test.describe('UC17 Care reminders', () => {
  test('TC-UC17-01 A vaccination with a revaccination date creates a care reminder', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await page.goto(`/pets/${pet.id}`);
    await page.getByLabel('Tên vắc-xin').fill('Vắc-xin 7 bệnh');
    await page.getByLabel('Ngày tiêm nhắc').fill(inDays(60));
    await page.getByRole('button', { name: 'Thêm tiêm phòng' }).click();
    await expect(page.getByRole('cell', { name: 'Vắc-xin 7 bệnh' })).toBeVisible();

    await page.goto('/reminders');
    const row = section(page, 'Sắp tới').getByTestId('reminder-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Tiêm nhắc: Vắc-xin 7 bệnh');
    await expect(row).toContainText(`Bống · Tiêm phòng · đến hạn ${ddmmyyyy(inDays(60))} (còn 60 ngày)`);
    actual(`The page "Nhắc lịch" lists "Tiêm nhắc: Vắc-xin 7 bệnh" for Bống, due ${ddmmyyyy(inDays(60))}.`);
  });

  test('TC-UC17-02 A past revaccination date gives an overdue reminder and a notification at once', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await vaccinate(page, pet.id, 'Vắc-xin dại', inDays(-30), inDays(-400));

    await page.goto('/reminders');
    const row = section(page, 'Quá hạn').getByTestId('reminder-row');
    await expect(row).toContainText('quá hạn 30 ngày');
    await page.goto('/notifications');
    await expect(page.getByText('Lịch chăm sóc đã quá hạn')).toBeVisible();
    await expect(page.getByText(`Bống: Tiêm nhắc: Vắc-xin dại – đã quá hạn từ ngày ${ddmmyyyy(inDays(-30))}.`)).toBeVisible();
    actual('The reminder is in the section "Quá hạn" and a notification "Lịch chăm sóc đã quá hạn" arrives at once.');
  });

  test('TC-UC17-03 The same revaccination date updates the reminder instead of adding one', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await vaccinate(page, pet.id, 'Vắc-xin 5 bệnh', inDays(90));
    await vaccinate(page, pet.id, 'Vắc-xin 5 bệnh (mũi 2)', inDays(90));

    await page.goto('/reminders');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('Tiêm nhắc: Vắc-xin 5 bệnh (mũi 2)');
    actual('There is one reminder only; it has the title of the second vaccination.');
  });

  test('TC-UC17-04 The owner is notified 7 days before the due date', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await vaccinate(page, pet.id, 'Vắc-xin Care', inDays(7));
    // the daily job, started now through the development route
    expect((await page.request.post('/api/dev/reminders/scan')).status()).toBe(200);

    await page.goto('/notifications');
    await expect(page.getByText(`Bống: Tiêm nhắc: Vắc-xin Care – đến hạn ngày ${ddmmyyyy(inDays(7))} (còn 7 ngày).`)).toHaveCount(1);
    await page.goto('/reminders');
    await expect(rows(page)).toContainText('Đã nhắc');
    actual('After the daily job there is one notification "còn 7 ngày" and the reminder shows "Đã nhắc".');
  });

  test('TC-UC17-05 Mark a reminder as completed', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await vaccinate(page, pet.id, 'Vắc-xin 7 bệnh', inDays(20));

    await page.goto('/reminders');
    await rows(page).getByRole('button', { name: 'Hoàn thành' }).click();
    await expect(page.getByText('Đã đánh dấu hoàn thành.')).toBeVisible();
    const done = section(page, 'Đã xong hoặc đã bỏ qua').getByTestId('reminder-row');
    await expect(done).toContainText('Đã hoàn thành');
    await expect(done.getByRole('button')).toHaveCount(0);
    actual('The reminder moves to "Đã xong hoặc đã bỏ qua" with the status "Đã hoàn thành" and has no more actions.');
  });

  test('TC-UC17-06 Postpone a reminder; an earlier date is refused', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await vaccinate(page, pet.id, 'Vắc-xin 7 bệnh', inDays(20));

    await page.goto('/reminders');
    await rows(page).getByRole('button', { name: 'Hoãn' }).click();
    await page.getByLabel('Ngày đến hạn mới').fill(inDays(10));
    await page.getByRole('button', { name: 'Lưu ngày mới' }).click();
    await expect(page.getByText('Ngày mới phải sau hôm nay và sau ngày đến hạn hiện tại.')).toBeVisible();

    await page.getByLabel('Ngày đến hạn mới').fill(inDays(45));
    await page.getByRole('button', { name: 'Lưu ngày mới' }).click();
    await expect(page.getByText(`Đã hoãn nhắc lịch đến ngày ${ddmmyyyy(inDays(45))}.`)).toBeVisible();
    await expect(rows(page)).toContainText(`đến hạn ${ddmmyyyy(inDays(45))} (còn 45 ngày)`);
    actual('The earlier date is refused with a message; the later date is saved and shown on the reminder.');
  });

  test('TC-UC17-07 Dismiss a reminder after a confirmation', async ({ page }) => {
    const pet = await ownerWithPet(page);
    await vaccinate(page, pet.id, 'Vắc-xin 7 bệnh', inDays(20));

    await page.goto('/reminders');
    await rows(page).getByRole('button', { name: 'Bỏ qua' }).click();
    await page.getByRole('button', { name: 'Không' }).click();
    await expect(section(page, 'Sắp tới').getByTestId('reminder-row')).toHaveCount(1);

    await rows(page).getByRole('button', { name: 'Bỏ qua' }).click();
    await page.getByRole('button', { name: 'Xác nhận bỏ qua' }).click();
    await expect(section(page, 'Đã xong hoặc đã bỏ qua').getByTestId('reminder-row')).toContainText('Đã bỏ qua');
    actual('"Không" keeps the reminder; after the confirmation it has the status "Đã bỏ qua".');
  });
});
