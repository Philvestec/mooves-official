// Walks every role's journeys in the browser preview and fails on any console error or sideways scroll.
// node e2e/journey.mjs <url> [shotsDir] [phone|desktop]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'); // the machine's own Playwright, found through NODE_PATH
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const shots = process.argv[3];
const size = process.argv[4] ?? 'phone';
if (shots) mkdirSync(shots, { recursive: true });
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {};
const browser = await chromium.launch(proxy);
const context = await browser.newContext({ viewport: size === 'phone' ? { width: 390, height: 844 } : { width: 1360, height: 900 }, deviceScaleFactor: shots ? 2 : 1, reducedMotion: 'reduce' });
const p = await context.newPage();
p.setDefaultTimeout(5000);
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
p.on('console', (m) => m.type() === 'error' && !/fonts|ERR_|Failed to load resource/.test(m.text()) && errors.push(m.text()));

const at = async (hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(150); };
const shot = async (name, opts = {}) => {
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (wide > 0) errors.push(`${name}: page scrolls sideways by ${wide}px`);
  if (!shots) return;
  // Floating bars would land in the middle of a full-length picture.
  const style = await p.addStyleTag({ content: `.toast{display:none}${opts.full ? '.dock{display:none}.book-foot{position:static}' : ''}` });
  if (!opts.keep) await p.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); });
  await p.waitForTimeout(350);
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage: !!opts.full });
  await style.evaluate((n) => n.remove());
};
const btn = (name, exact = false) => p.getByRole('button', { name, exact }).first();
const option = (text) => p.locator('.choice label, .vehicle-pick label', { hasText: text }).first();
const see = (text) => p.getByText(text).first().waitFor();
const press = async (name) => { const b = btn(name); await b.scrollIntoViewIfNeeded(); await b.focus(); await b.press('Enter'); };
const place = async (label, query, name) => { await btn(new RegExp(`^${label}`)).click(); await p.getByLabel('Area or postcode district').fill(query); await p.locator('.pick-list button', { hasText: name }).first().click(); };
const ref = async () => /(?:job|request)-(.+)$/.exec(await p.evaluate(() => location.hash))[1];
const code = async (label) => { const o = p.locator('.code', { hasText: label }).locator('output'); await o.waitFor(); return (await o.getAttribute('aria-label')).replace(/\D/g, ''); };
let photo = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') };
const pay = async () => { const add = btn('Add test card'); if (await add.isVisible().catch(() => false)) await add.click(); await p.getByText('ending 4242').first().waitFor(); await p.getByRole('checkbox', { name: /legal and safe/ }).check(); await p.getByText('ending 4242').first().click(); await btn('Book and pay').click(); await p.waitForURL(/job-/); return ref(); };
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const chooseTime = async () => { const later = option('Choose a time'); if (await later.isVisible().catch(() => false)) await later.click(); await p.locator('.days label').nth(2).click(); await p.locator('.times label', { hasText: '10:00' }).click(); };
const playUntil = async (text) => { for (let i = 0; i < 12; i++) { if (await p.getByRole('heading', { name: text }).first().isVisible().catch(() => false)) return; await btn('Next step').click(); await p.waitForTimeout(250); } throw new Error(`never reached ${text}`); };

const journeys = {
  async 'website: every page, then one sentence becomes a booking'() {
    await p.goto(url);
    await p.getByRole('heading', { name: /palm of your hands/ }).waitFor();
    await see('Worked out now by our pricing engine');
    photo = { ...photo, buffer: await p.locator('.tile', { hasText: 'Furniture' }).screenshot() };
    await shot('01-website'); await shot('01-website-full', { full: true });
    for (const s of ['services', 'how', 'drivers', 'companies', 'help', 'terms', 'privacy']) { await at(s); await p.getByRole('heading', { level: 1 }).waitFor(); await shot(`02-website-${s}`); }
    await at('welcome');
    await p.locator('#ask').fill('gas bottle from camden to brixton'); await see(/We can’t carry this/);
    await p.locator('#ask').fill('Sofa and 2 boxes from Camden to Brixton tomorrow at 10am, 2nd floor no lift');
    await see('Continue to price'); await shot('03-one-sentence', { keep: true });
    await btn('Continue to price').click();
    await p.getByRole('heading', { name: /Check and pay/ }).waitFor();
  },
  async 'customer: review, declined card, retry, booked'() {
    await see('Goods-in-transit cover'); await shot('04-check-and-pay', { full: size === 'phone' });
    await btn('Change where').click(); await see('How close can a van park?'); await shot('05-where');
    await btn('Back', true).click(); await see('Something else'); await shot('06-items');
    await btn('Next', true).click(); await btn('Next', true).click(); await p.locator('.days').waitFor(); await shot('07-when');
    await btn('Next', true).click();
    await btn('Add a card that declines').click(); await p.getByText('ending 0002').first().waitFor();
    await p.getByRole('checkbox', { name: /legal and safe/ }).check(); await btn('Book and pay').click();
    await p.getByRole('heading', { name: 'Your card was declined' }).waitFor();
    await btn('Add test card').click(); await p.getByText('ending 4242').first().click(); await btn('Pay and find a driver').click();
    await p.getByRole('heading', { name: 'Finding your driver' }).waitFor();
    this.job = await ref(); await shot('08-finding-driver');
  },
  async 'driver: offer, accept by sliding, collect with proof and code'() {
    await at('d-home'); await see('To you, after our fee'); await shot('20-driver-offer', { full: true });
    const s = p.getByRole('button', { name: 'Slide to accept' }); await s.scrollIntoViewIfNeeded(); const b = await s.boundingBox();
    await p.mouse.move(b.x + 34, b.y + 30); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + 30, { steps: 5 }); await p.mouse.move(b.x + b.width - 6, b.y + 30, { steps: 5 }); await p.mouse.up();
    await p.waitForURL(/d-job-/); await press('Slide to set off'); await see(/min away/); await press('Drive a bit further'); await shot('21-driver-navigate');
    await at(`c-job-${this.job}`); await see('On the way to collect'); await btn('Message').click(); await btn('Please ring the bell.').click(); await p.locator('.bubble').waitFor(); await shot('09-chat', { keep: true }); await btn('Close').click();
    const pin = await code('Collection code'); await shot('10-driver-coming');
    await at(`d-job-${this.job}`); await p.getByLabel('New message').waitFor(); await press('Slide when you arrive');
    await btn('Extra items').click(); await p.getByLabel('Something else').fill('Lamp'); await btn('Add item').click(); await p.getByLabel('Why is it needed?').fill('It was not on the list'); await btn('Ask the customer').click();
    await see('Waiting for the customer');
    await at(`c-job-${this.job}`); await see('Extra items at the pickup'); await shot('11-approve-extra', { full: true }); await btn('Approve').click(); await p.getByText('Extra items at the pickup').waitFor({ state: 'detached' });
    await at(`d-job-${this.job}`); await see(/Extra items approved/);
    await p.locator('input[type=file]').first().setInputFiles(photo); await p.locator('.photos img').first().waitFor();
    for (const f of await p.getByLabel('Or describe it').all()) await f.fill('Good condition');
    await p.getByLabel(/Code from the customer/).fill(pin === '0000' ? '1111' : '0000'); await press('Slide to confirm collection'); await p.getByRole('alert').first().waitFor(); await shot('22-driver-collect', { full: true });
    await p.getByLabel(/Code from the customer/).fill(pin); await press('Slide to confirm collection');
    await press('Slide to start the trip'); await see(/min away/); await press('Drive a bit further');
  },
  async 'customer tracks, driver delivers, both see the money'() {
    await at(`c-job-${this.job}`); await p.getByRole('heading', { name: 'On the move' }).waitFor(); await shot('12-on-the-move'); await at('c-home'); await see(/Arriving in about/); await shot('13-home-live', { full: true });
    await at(`c-job-${this.job}`); const pin = await code('Delivery code');
    await at(`d-job-${this.job}`); await press('Slide when you arrive'); for (const f of await p.getByLabel('Or describe it').all()) await f.fill('Left in the hall');
    await p.getByLabel(/Code from the customer/).fill(pin); await press('Slide to confirm delivery'); await see('Delivered. Nice work.'); await shot('23-driver-done');
    await at('d-earnings'); await btn('Add', true).click(); await p.getByLabel('Amount in pounds').fill('6.50'); await btn('Save cost').click(); await see('Left over'); await shot('24-driver-earnings', { full: size === 'phone' });
    await at('d-jobs'); await shot('25-driver-jobs'); await at('d-profile'); await see('Documents'); await shot('26-driver-profile', { full: true });
    await at(`c-job-${this.job}`); await p.getByRole('radio', { name: '5 stars' }).click(); await p.getByLabel(/Anything to add/).fill('Careful and on time'); await btn('Send rating').click(); await see(/5 out of 5/);
    await btn('See receipt').click(); await see('Sandbox receipt'); await shot('14-receipt', { keep: true }); await btn('Close').click(); await shot('15-delivered', { full: true });
  },
  async 'customer: dispute, support reply, partial refund'() {
    await btn('Report a problem').click(); await option('Something is damaged').click(); await p.getByLabel('What happened?').fill('The sofa leg is cracked.'); await btn('Send to support').click();
    await p.waitForURL(/c-help-HELP/); await at('o-home'); await see(/Dispute: Something is damaged/); await shot('40-ops-command', { full: size === 'phone' }); await p.locator('.att', { hasText: 'Dispute' }).click();
    await p.getByLabel('Reply or outcome').fill('Thanks. The photos show it. Refunding part.'); await p.getByLabel(/Refund in pounds/).fill('20'); await shot('41-ops-support', { full: size === 'phone' }); await btn(/Refund £20 and resolve/).click(); await see(/Refunded/);
    await at('c-help'); await p.locator('a.tx', { hasText: 'damaged' }).click(); await see('Outcome'); await shot('16-support-outcome'); await at('c-wallet'); await see('Part refunded'); await shot('17-payments');
  },
  async 'customer: request offers, compare, choose (task and storage)'() {
    await at('c-home'); await btn(/Get help/).click(); await p.getByLabel('What needs doing?').fill('Build a wardrobe'); await p.getByLabel(/Tell people enough/).fill('Two-door flat pack, all parts are there.'); await btn('Next', true).click();
    await place('Where is the work', 'Hackney', 'Hackney'); await btn('Next', true).click(); await chooseTime(); await btn('Next', true).click(); await btn('Post request').click(); await p.waitForURL(/request-/); this.task = await ref();
    await btn('Get sample offers').click(); await btn(/^Choose/).waitFor(); await shot('18-compare-offers', { full: size === 'phone' });
    await at('d-find'); await see('Build a wardrobe'); await btn(/Change your offer/).click(); await p.getByLabel(/Total for the customer/).fill('30'); await see(/You receive after our/); await shot('27-driver-price', { keep: true }); await btn('Send offer').click();
    await at(`c-request-${this.task}`); await btn(/^Choose Dee/).click(); await btn('Pay now').click(); await p.getByRole('heading', { name: 'Your driver is booked' }).waitFor(); await playUntil('Delivered');
    await at('c-home'); await btn(/^Store/).click(); await btn('Bed').click(); await btn('Next', true).click(); await place('Collect from', 'Soho', 'Soho'); await btn('Next', true).click(); await chooseTime(); await btn('Next', true).click(); await btn('Post request').click(); await p.waitForURL(/request-/);
    await btn('Get sample offers').click(); await btn(/^Choose Harbour/).click(); await btn('Pay now').click(); await p.getByRole('heading', { name: 'Finding your driver' }).waitFor(); this.store = await ref();
  },
  async 'business: dispatch own driver, storage in and back out'() {
    await at('b-home'); await see(/needs a driver/); await shot('30-business-overview', { full: size === 'phone' });
    await at(`b-dispatch-${this.store}`); await see('Choose a driver'); await shot('31-business-dispatch', { full: true }); await btn('Assign').click(); await see('Everything has a driver.');
    await at(`c-job-${this.store}`); await playUntil('Delivered'); await at('b-storage'); await see('Stored'); await shot('32-business-storage');
    await at('c-activity'); await btn('Bring it back').click(); await place('Deliver to', 'Soho', 'Soho'); await btn('Next', true).click(); await chooseTime(); await btn('Next', true).click(); await pay(); await at('c-activity'); await see('Coming back'); await shot('19-activity', { full: size === 'phone' });
  },
  async 'business: upload, repeat, every section'() {
    await at('b-jobs-upload'); await btn('Fill in an example').click(); await btn('Check and price').click(); await see('2 ready, 1 to fix'); await btn('Add test card').click(); await p.getByText('ending 4242').first().waitFor(); await shot('33-business-upload', { full: true }); await btn(/^Book 2 for/).click(); await p.waitForURL(/b-jobs$/); await see('SHOP-101'); await shot('34-business-jobs');
    await btn(/^Repeat MV/).click(); await btn('See dates and prices').click(); await btn(/^Book all for/).click(); await p.getByRole('dialog').waitFor({ state: 'detached' });
    await at('b-fleet'); await btn('Add vehicle').click(); await p.getByLabel('Registration').fill('hr26 van'); await p.getByLabel('MOT runs out').fill(day(12)); await p.getByLabel('Insurance runs out').fill(day(200)); await p.getByRole('dialog').getByRole('button', { name: 'Add vehicle' }).click(); await see('HR26 VAN'); await shot('35-business-fleet');
    await at('b-integrations'); await p.getByLabel('Name a new key').fill('Web shop'); await btn('Create key').click(); await see(/mk_sandbox_/); await btn('I’ve saved it').click(); await p.getByLabel('Send job updates to').fill('https://shop.example/mooves'); await btn('Add webhook').click(); await see(/whsec_/); await btn('I’ve saved it').click(); await shot('36-business-integrations', { full: size === 'phone' });
    await at('b-team'); await btn('Invite').click(); await p.getByLabel('Their email').fill('fin@example.com'); await option('Finance').click(); await btn('Add to team').click(); await see('Invited'); await shot('37-business-team');
    for (const s of ['map', 'drivers', 'market', 'analytics', 'billing', 'settings', 'help']) { await at(`b-${s}`); await p.getByRole('heading', { level: 1 }).waitFor(); await shot(`38-business-${s}`); }
    await at('b-book'); await btn(/^Parcels/).click(); await see('Your full price').catch(() => undefined); await see('Something else');
  },
  async 'new driver: apply, get approved, take a job, fail a pickup'() {
    await at('join-driver'); await p.getByLabel('Your name').fill('Noor Hale'); await btn('Create account').click(); await p.getByRole('heading', { name: 'What do you drive?' }).waitFor(); await shot('28-driver-apply', { full: size === 'phone' });
    await option('Luton van').click(); await p.getByLabel('Registration').fill('NH26 VAN'); await btn('Next', true).click(); await p.getByLabel('Driving licence number').fill('HALEN901234NO9AB');
    for (const d of ['Driving licence', 'Right to work', 'Vehicle insurance']) await p.getByLabel(`${d} file`).setInputFiles({ ...photo, name: `${d}.png` });
    for (const d of ['Driving licence', 'Vehicle insurance']) await p.getByLabel(`${d} expiry`).fill(day(20));
    await shot('29-driver-documents', { full: true }); await btn('Next', true).click(); await btn('Send for checking').click(); await see('We’re checking your documents');
    await at('o-compliance'); await p.locator('.d-item', { hasText: 'Noor Hale' }).click(); await shot('42-ops-compliance', { full: size === 'phone' }); await btn('Approve driver').click(); await see(/Approved Today/);
    await at('d-home'); await btn('Go online').click(); await place('Current area', 'Brent', '').catch(async () => { await p.getByLabel('Area or postcode district').fill('Wimb'); await p.locator('.pick-list button').first().click(); }); await p.getByRole('dialog').last().getByRole('button', { name: 'Go online' }).click(); await see('You’re online');
  },
  async 'cancel, reschedule and failed pickup handled by operations'() {
    await at('c-home'); await p.locator('#ask').fill('Parcel from Camden to Hackney tomorrow at 2pm'); await btn('Continue to price').click(); const job = await pay();
    await btn('Change the time').click(); await btn('Save new time').click(); await p.getByRole('dialog').waitFor({ state: 'detached' });
    await at(`o-jobs-${job}`); await see('Who can take it'); await p.locator('.simple li', { hasText: 'Noor Hale' }).getByRole('button', { name: 'Assign' }).click(); await p.getByLabel(/Reason/).fill('Closest free van'); await btn('Assign Noor Hale').click(); await see('Has this job'); await shot('43-ops-job', { full: true });
    await at(`d-job-${job}`); await press('Slide to set off'); await press('Slide when you arrive'); await btn('Something’s wrong').click(); await option('Nobody’s here').click(); await btn('Tell operations').click(); 
    await at(`o-jobs-${job}`); await btn('Cancel without charge').click(); await p.getByLabel(/Reason/).fill('Customer asked to stop'); await btn('Cancel job').click(); await at(`c-job-${job}`); await p.getByRole('heading', { name: 'Cancelled' }).waitFor();
    await at('c-home'); await p.locator('#ask').fill('Parcel from Soho to Hackney tomorrow at 4pm'); await btn('Continue to price').click(); await pay(); await btn(/Cancel, free/).click(); await option('My plans changed').click(); await btn('Cancel job').click(); await p.getByRole('heading', { name: 'Cancelled' }).waitFor();
  },
  async 'operations: pay drivers, pricing, services, people, records'() {
    await at('o-finance'); await see('Balanced'); await shot('44-ops-finance', { full: size === 'phone' }); await btn('Pay drivers').click(); await btn('Record payouts').click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await see('Balanced');
    await at('o-pricing'); await p.getByLabel('Our commission %').fill('18'); await p.getByLabel('What changed and why').fill('Launch trial'); await shot('45-ops-pricing', { full: size === 'phone' }); await btn('Publish new version').click(); await see('Launch trial');
    await at('o-services'); await p.getByRole('switch', { name: /Freight/ }).click(); await p.getByLabel(/Reason/).fill('No carriers yet'); await btn('Pause service').click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await shot('46-ops-services'); await at('c-home'); await btn(/^Freight/).waitFor(); if (await btn(/^Freight/).isEnabled()) throw new Error('paused service can still be booked');
    await at('o-users'); await p.locator('tr', { hasText: 'Noor Hale' }).getByRole('button', { name: 'Pause' }).click(); await p.getByLabel(/Reason/).fill('Test pause'); await btn('Pause access').click(); await see('Suspended'); await shot('47-ops-people');
    for (const s of ['home', 'jobs', 'market', 'analytics', 'audit', 'health']) { await at(`o-${s}`); await p.getByRole('heading', { level: 1 }).waitFor(); await shot(`48-ops-${s}`); }
  },
  async 'new business and customer account care'() {
    await at('join-business'); await p.getByLabel('Your name').fill('Ola Reed'); await btn('Create account').click(); await p.getByLabel('Business name').fill('Reed Interiors'); await place('Main location', 'Camden', 'Camden'); await shot('39-business-setup'); await btn('Create business').click(); await p.getByRole('heading', { name: 'Reed Interiors' }).waitFor();
    await at('c-profile'); await btn('Add', true).click(); await place('Place', 'Hackney', 'Hackney'); await btn('Save address').click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await see('Hackney'); await p.getByLabel('Phone').fill('07700 900123'); await btn('Save details').click(); await see('Saved'); await p.getByLabel('Appearance').selectOption('dark'); await shot('19b-profile-dark', { full: size === 'phone' }); await at('c-home'); await shot('19c-home-dark'); await at('c-profile'); await p.getByLabel('Appearance').selectOption('standard');
    await at('join-customer'); await p.getByLabel('Your name').fill('Ana Bell'); await btn('Create account').click(); await see('Hello, Ana.'); await at('c-profile'); await btn('Close my account').click(); await p.getByLabel(/Type CLOSE/).fill('CLOSE'); await btn('Close account', true).click(); await p.getByRole('heading', { name: /palm of your hands/ }).waitFor();
    await btn(/Options|Customer|Website/).click(); await btn('Start over').click(); await btn('Clear everything').click(); await at('c-home'); await see('Hello, Sam.');
  },
};

const ctx = {};
let failed = 0;
for (const [name, run] of Object.entries(journeys)) {
  try { await run.call(ctx); console.log(`✓ ${name}`); } catch (e) { failed++; console.log(`✗ ${name}\n  ${String(e.message).split('\n').slice(0, 6).join('\n  ')}`); await p.screenshot({ path: `/tmp/fail-${failed}.png` }); break; }
}
if (errors.length) console.log('Problems seen:\n' + [...new Set(errors)].join('\n'));
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
