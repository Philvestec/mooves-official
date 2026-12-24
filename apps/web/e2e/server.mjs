// The same screens against the real API and a real database: a customer, a driver and an operator, each signed in on their own device.
// node e2e/server.mjs   (builds the web app into dist-server, starts both servers on spare ports, cleans up after itself)
import { execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NODE_PATH ??= execSync('npm root -g').toString().trim();
const { chromium } = createRequire(join(process.env.NODE_PATH, 'x'))('playwright');
const web = 'http://localhost:4175';
const api = 'http://localhost:8797';
const dir = mkdtempSync(join(tmpdir(), 'mooves-'));
const password = randomBytes(12).toString('hex');
const root = new URL('../../..', import.meta.url).pathname;
execSync('npx vite build --outDir dist-server --logLevel error', { stdio: 'inherit', env: { ...process.env, VITE_MOOVES_API_URL: api } });
execSync('pnpm --filter @mooves/api build', { cwd: root, stdio: 'ignore' });
const servers = [
  spawn(process.execPath, ['apps/api/dist/main.js'], { cwd: root, stdio: 'ignore', env: { ...process.env, PORT: '8797', MOOVES_DB_FILE: join(dir, 'test.sqlite'), MOOVES_CORS_ORIGINS: web, MOOVES_ADMIN_EMAIL: 'ops@example.com', MOOVES_ADMIN_PASSWORD: password } }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-server', '--port', '4175', '--strictPort', '--host', 'localhost'], { stdio: 'ignore' }),
];
const up = async (u) => { for (let i = 0; i < 50; i++) { if (await fetch(u).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 200)); } throw new Error(`${u} did not start`); };

const browser = await chromium.launch();
const errors = [];
let page;
const device = async () => {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })).newPage();
  p.setDefaultTimeout(12_000); // screens refresh from the server on a timer
  p.on('pageerror', (e) => errors.push(String(e)));
  const at = async (hash) => { page = p; await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(200); };
  const btn = (name, exact = false) => p.getByRole('button', { name, exact }).first();
  const option = (t) => p.locator('.choice label, .vehicle-pick label', { hasText: t }).first();
  const see = (t) => p.getByText(t).first().waitFor();
  const press = async (name) => { page = p; const b = btn(name); await b.waitFor(); await b.focus(); await b.press('Enter'); };
  await p.goto(web);
  return { p, at, btn, option, see, press };
};
const signUp = async (d, role, name) => {
  if (!(await d.p.getByLabel('Full name').isVisible())) await d.at(`join-${role}`);
  await d.p.getByLabel('Full name').fill(name); await d.p.getByLabel('Email').fill(`${role}@example.com`); await d.p.getByLabel('Password').fill(password);
  await d.btn('Create account').click();
};
const code = async (d, label) => { const o = d.p.locator('.code', { hasText: label }).locator('output'); await o.waitFor(); return (await o.getAttribute('aria-label')).replace(/\D/g, ''); };
const file = (name) => ({ name, mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });

let c, d, o, job;
const steps = {
  async 'customer signs up and books from one sentence'() {
    c = await device();
    await c.p.locator('#ask').fill('Sofa from Camden to Brixton tomorrow at 10am');
    await c.btn('Continue to price').click();
    await c.see('Your booking is saved.'); await signUp(c, 'customer', 'Ada Cole'); // the sentence survives making an account
    await c.btn('Add test card').click(); await c.see('ending 4242'); await c.p.getByRole('checkbox', { name: /legal and safe/ }).check(); await c.btn('Book and pay').click();
    await c.p.waitForURL(/c-job-/); job = c.p.url().split('job-')[1]; await c.see('Finding your driver');
  },
  async 'driver signs up and applies'() {
    d = await device(); await signUp(d, 'driver', 'Dev Shaw');
    await d.p.getByRole('heading', { name: 'What do you drive?' }).waitFor(); await d.option('Small van').click(); await d.p.getByLabel('Registration').fill('NH26 VAN'); await d.btn('Next', true).click();
    await d.p.getByLabel('Driving licence number').fill('SHAWX901234D99AB');
    for (const k of ['Driving licence', 'Right to work', 'Vehicle insurance']) await d.p.getByLabel(`${k} file`).setInputFiles(file(`${k}.png`));
    for (const k of ['Driving licence', 'Vehicle insurance']) await d.p.getByLabel(`${k} expiry`).fill(new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10));
    await d.btn('Next', true).click(); await d.btn('Send for checking').click(); await d.see('We’re checking your documents');
  },
  async 'operator signs in and approves the driver'() {
    o = await device(); await o.at('o-compliance'); await o.option('work here').click(); await o.p.getByLabel('Email').fill('ops@example.com');
    await o.p.getByLabel('Password').fill('not the password'); await o.btn('Sign in', true).click(); await o.p.getByRole('alert').first().waitFor();
    await o.p.getByLabel('Password').fill(password); await o.btn('Sign in', true).click(); await o.p.locator('.d-item', { hasText: 'Dev Shaw' }).click(); await o.btn('Approve driver').click(); await o.see(/Approved Today/);
  },
  async 'driver takes the job and delivers it, customer sees each step'() {
    await d.at('d-home'); await d.btn('Go online').click(); await d.btn(/^Current area/).click(); await d.p.getByLabel('Area or postcode district').fill('Camden'); await d.p.locator('.pick-list button').first().click(); await d.p.getByRole('dialog').last().getByRole('button', { name: 'Go online' }).click();
    await d.press('Slide to accept'); await d.p.waitForURL(/d-job-/); await d.press('Slide to set off'); await d.press('Slide when you arrive');
    page = c.p; const pick = await code(c, 'Collection code');
    await d.p.locator('input[type=file]').first().waitFor({ state: 'attached' }); for (const i of await d.p.locator('input[type=file]').all()) await i.setInputFiles(file('p.png'));
    await d.p.getByLabel(/Code from the customer/).fill(pick); await d.press('Slide to confirm collection'); await d.press('Slide to start the trip'); await d.press('Slide when you arrive');
    page = c.p; const drop = await code(c, 'Delivery code');
    await d.p.getByLabel(/Code from the customer/).waitFor(); for (const i of await d.p.locator('input[type=file]').all()) await i.setInputFiles(file('p.png'));
    await d.p.getByLabel(/Code from the customer/).fill(drop); await d.press('Slide to confirm delivery'); await d.see('Delivered. Nice work.');
    page = c.p; await c.btn('See receipt').waitFor(); await c.at(`c-job-${job}`); await c.see('Payment taken');
  },
  async 'operator sees balanced books; a reload keeps the customer signed in; signing out does not'() {
    await o.at('o-finance'); await o.see('Balanced');
    await c.p.reload(); page = c.p; await c.see('Payment taken'); await c.at('c-profile'); await c.btn('Sign out').click(); await c.at('c-activity'); await c.p.getByLabel('Password').waitFor();
  },
};

let failed = 0;
try {
  await Promise.all([up(`${api}/health`), up(web)]);
  for (const [name, run] of Object.entries(steps)) {
    try { await run(); console.log(`✓ server: ${name}`); } catch (e) { failed++; console.log(`✗ server: ${name}\n  ${String(e.message).split('\n').slice(0, 6).join('\n  ')}`); await page?.screenshot({ path: join(tmpdir(), 'fail-server.png') }); break; }
  }
} finally {
  await browser.close();
  for (const s of servers) s.kill();
  rmSync(dir, { recursive: true, force: true });
}
if (errors.length) console.log('Problems seen:\n' + [...new Set(errors)].join('\n'));
process.exit(failed || errors.length ? 1 : 0);
