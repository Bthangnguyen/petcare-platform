import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { expect, test as base, type Browser, type Page } from '@playwright/test';

/**
 * Execution of the manual test cases of docs/test/TestCases_PetCarePlatform.xlsx through the browser.
 * Every test case gets its own application server with a fresh database, so each one starts from the clean demo data that
 * the workbook describes. The text given to note() is written to the column "Actual result".
 */
const backend = path.resolve(__dirname, '../../backend');
const tmp = path.resolve(__dirname, '../.tmp');
const shots = path.resolve(__dirname, '../results/pa5/shots');

export const PASSWORD = 'Password123';

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

export const test = base.extend<{ database: string; app: string }>({
  /** The database file of this test case (also read by the cases that check stored data, e.g. result versions). */
  database: async ({}, use) => {
    fs.mkdirSync(tmp, { recursive: true });
    await use(path.join(tmp, `pa5-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.db`));
  },
  app: async ({ database }, use) => {
    const port = await freePort();
    const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: backend,
      env: { ...process.env, PORT: String(port), DB_FILE: database },
      stdio: 'ignore',
    });
    const url = `http://127.0.0.1:${port}`;
    for (let attempt = 0; ; attempt += 1) {
      if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) break;
      if (attempt > 300) throw new Error('The application server did not start.');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await use(url);
    server.kill();
  },
  baseURL: async ({ app }, use) => {
    await use(app);
  },
});

export { expect };

/** Records what was observed; it becomes the "Actual result" of the test case. */
export function note(text: string): void {
  test.info().annotations.push({ type: 'actual', description: text });
}

export async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
}

/** Local date (UTC+7) a number of days from today. */
export const day = (offset: number) => new Date(Date.now() + 7 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);
export const vn = (iso: string) => iso.split('-').reverse().join('/');
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
/** The first date after today that is Monday to Saturday. */
export function nextWorkingDay(): string {
  for (let i = 1; ; i += 1) if (weekday(day(i)) !== 0) return day(i);
}
export function nextSunday(): string {
  for (let i = 1; ; i += 1) if (weekday(day(i)) === 0) return day(i);
}

/** Log in through the login page (UC02). */
export async function login(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
}

/** A second browser window (its own session) logged in as another user. */
export async function windowOf(browser: Browser, app: string, email?: string, password = PASSWORD): Promise<Page> {
  const context = await browser.newContext({ baseURL: app, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  if (email) await login(page, email, password);
  return page;
}

/** GET of the REST API with the session of the page; returns the data of the envelope. */
export async function data<T = any>(page: Page, url: string): Promise<T> {
  const response = await page.request.get(url);
  expect(response.status(), url).toBe(200);
  return (await response.json()).data as T;
}

export interface Reply {
  status: number;
  code?: string;
  message?: string;
  fields?: Record<string, string>;
  data?: any;
}

/** A request of the REST API with the session of the page (for the steps that a case describes at API level). */
export async function send(page: Page, method: 'post' | 'put', url: string, body: unknown = {}): Promise<Reply> {
  const response = await page.request[method](url, { data: body as Record<string, unknown> });
  const json = await response.json().catch(() => ({}));
  return { status: response.status(), code: json.error?.code, message: json.error?.message, fields: json.error?.fields, data: json.data };
}

export async function facilityByName(page: Page, name: string): Promise<{ id: string; services: any[]; staff: { id: string; name: string }[]; facility: any }> {
  const list = await data<{ id: string; name: string }[]>(page, '/api/facilities');
  const found = list.find((f) => f.name === name);
  if (!found) throw new Error(`Facility not found: ${name}`);
  return { id: found.id, ...(await data(page, `/api/facilities/${found.id}`)) };
}

export async function petByName(page: Page, name: string): Promise<{ id: string; name: string }> {
  const pets = await data<{ id: string; name: string }[]>(page, '/api/pets');
  const found = pets.find((p) => p.name === name);
  if (!found) throw new Error(`Pet not found: ${name}`);
  return found;
}

/** Books a slot through the API as the pet owner of the page (the booking itself is tested in UC07). */
export async function book(page: Page, facility: string, service: string, date: string, time: string, staffName?: string): Promise<string> {
  const f = await facilityByName(page, facility);
  const s = f.services.find((x) => x.name === service);
  const pet = await petByName(page, 'Milo');
  const staffId = staffName ? f.staff.find((x) => x.name === staffName)?.id : undefined;
  const reply = await send(page, 'post', '/api/bookings', { petId: pet.id, serviceId: s.id, date, time, ...(staffId ? { staffId } : {}) });
  expect(reply.status, reply.message).toBe(201);
  return reply.data.id as string;
}
