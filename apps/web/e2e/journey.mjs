// End-to-end check of the preview sandbox: customer books, driver onboards, admin approves,
// driver completes the job, admin sees a balanced ledger. Run: node e2e/journey.mjs <url> [shotsDir]
import { createRequire } from 'node:module';

// Uses the machine's installed Playwright (resolved through NODE_PATH).
const { chromium } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const shots = process.argv[3];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && !/fonts|ERR_|Failed to load resource/.test(m.text()) && errors.push(m.text()));
const shot = async (name) => shots && (await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }));
const step = (msg) => console.log(`• ${msg}`);

await page.goto(url + '#customer');
await page.getByRole('heading', { name: 'What are we moving?' }).waitFor();
step('customer: choose service and places');
await page.getByRole('radio', { name: /Furniture & bulky items/ }).click();
await page.getByRole('combobox', { name: 'Pickup' }).fill('Camden');
await page.getByRole('option', { name: /Camden Town/ }).click();
await page.getByRole('combobox', { name: 'Drop-off' }).fill('Brix');
await page.getByRole('option', { name: /Brixton/ }).click();
await page.getByRole('button', { name: 'Get instant price' }).click();
await page.getByRole('button', { name: 'Confirm booking' }).waitFor();
await shot('01-quote');
await page.getByRole('button', { name: 'Confirm booking' }).click();
step('customer: declined card then good card');
await page.getByLabel('Card number').fill('4000000000000002');
await page.getByRole('button', { name: /Authorise/ }).click();
await page.getByText(/Card declined by issuer/).waitFor();
await page.getByLabel('Card number').fill('4242424242424242');
await page.getByRole('button', { name: /Authorise/ }).click();
await page.getByText('Collection code').waitFor();
const pickupCode = (await page.locator('.code').nth(0).textContent()).trim();
const deliveryCode = (await page.locator('.code').nth(1).textContent()).trim();
await page.getByText(/No verified driver/).waitFor();
await shot('02-tracking-searching');

step('driver: onboarding');
await page.goto(url + '#driver');
await page.getByRole('heading', { name: /Get verified/ }).waitFor();
await page.getByLabel('Driving licence number').fill('MORGA753116SM9IJ');
await page.getByLabel('Vehicle registration').fill('LD70 MVS');
const file = { name: 'doc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') };
await page.getByLabel('Driving licence (photo)').setInputFiles({ ...file, name: 'licence.jpg' });
await page.getByLabel('Right to work').setInputFiles({ ...file, name: 'share-code.pdf' });
await page.getByLabel('Vehicle insurance').setInputFiles({ ...file, name: 'insurance.pdf' });
await page.getByRole('button', { name: 'Submit for verification' }).click();
await page.getByRole('heading', { name: 'Documents submitted' }).waitFor();

step('admin: approve driver');
await page.goto(url + '#admin');
await page.getByRole('button', { name: 'Driver verification' }).click();
await page.getByRole('button', { name: 'Approve' }).click();
await page.getByText('approved', { exact: true }).waitFor();

step('driver: go online near Camden and accept');
await page.goto(url + '#driver');
await page.getByLabel('Current location').selectOption('camden-town');
await page.getByRole('button', { name: 'Go online' }).click();
await page.getByRole('button', { name: 'Accept' }).waitFor();
await shot('03-driver-offer');
await page.getByRole('button', { name: 'Accept' }).click();
await page.getByRole('button', { name: 'Start driving to pickup' }).click();
await page.getByRole('button', { name: "I've arrived at pickup" }).click();
step('driver: wrong code is rejected');
await page.getByLabel(/Collection code/).fill(pickupCode === '0000' ? '1111' : '0000');
await page.getByLabel('Evidence: pickup photo').fill('Sofa at front door');
await page.getByLabel('Evidence: item condition').fill('Small scuff on left arm');
await page.getByRole('button', { name: 'Confirm collection' }).click();
await page.getByText(/code is incorrect/).waitFor();
await page.getByLabel(/Collection code/).fill(pickupCode);
await page.getByRole('button', { name: 'Confirm collection' }).click();
await page.getByRole('button', { name: 'Start delivery' }).click();
await page.getByRole('button', { name: "I've arrived at drop-off" }).click();
await page.getByLabel(/Delivery code/).fill(deliveryCode);
await page.getByLabel('Evidence: delivery photo').fill('Placed in living room');
await shot('04-driver-deliver');
await page.getByRole('button', { name: 'Confirm delivery' }).click();
await page.getByRole('button', { name: 'Go offline' }).waitFor();

step('customer: completed + review');
await page.goto(url + '#customer');
await page.getByRole('button', { name: /My Mooves/ }).click();
await page.getByText('Rate this job').waitFor();
await page.getByRole('button', { name: 'Submit review' }).click();
await page.getByText(/You rated this job 5/).waitFor();
await shot('05-customer-complete');

step('admin: ledger balanced, payouts');
await page.goto(url + '#admin');
await page.getByRole('button', { name: 'Ledger & payouts' }).click();
await page.getByRole('heading', { name: /Trial balance · balanced/ }).waitFor();
await page.getByRole('button', { name: 'Run driver payouts' }).click();
await page.getByText(/Paid 1 driver/).waitFor();
await shot('06-admin-ledger');
await page.getByRole('button', { name: 'Jobs & dispatch' }).click();
await page.getByRole('button', { name: 'MV-1001' }).click();
await page.getByText('Lifecycle').waitFor();
await shot('07-admin-job');

if (errors.length) {
  console.error('Console errors:', errors);
  process.exitCode = 1;
}
await browser.close();
console.log(errors.length ? 'FAILED' : 'PASSED: full sandbox journey');
