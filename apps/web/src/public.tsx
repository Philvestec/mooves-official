import type { Role } from '@mooves/core';
import { useEffect, useState } from 'react';
import { City } from './art/city';
import { ServiceArt } from './art/services';
import { Vehicle } from './art/vehicles';
import type { HttpClient } from './client';
import { AskBar, ServiceTiles, startBooking } from './customer/home';
import { newDraft } from './draft';
import { HELP } from './help';
import { go, href, type Route } from './route';
import { Button, Choice, ErrorNote, LinkButton, LoadMeter, Mark, Note, PriceLines, TextField, useAction, useClient, Wordmark } from './ui';
import { londonDay, slotIso } from './draft';
import type { OperationResult } from '@mooves/core';

const LINKS = [['services', 'Services'], ['how', 'How it works'], ['drivers', 'Drive'], ['companies', 'Business'], ['help', 'Help']] as const;

/** The website opens on a trip that is already moving, because that is what people come to do. */
const Hero = () => {
  const [t, setT] = useState(0.16);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setT(0.6);
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => { const k = Math.min(1, (now - start) / 5200); setT(0.04 + (1 - (1 - k) ** 3) * 0.66); if (k < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <City seed="mooves-hero" crop="wide" progress={t} vehicle="luton_van" label="An illustrated city with a Mooves van on its way" />;
};

const Welcome = () => {
  const client = useClient();
  const [e, setE] = useState<OperationResult<'getEstimate'>>();
  useEffect(() => {
    if (!client.session()) return;
    const door = { lift: false, parkingMetres: 10 };
    client.call('getEstimate', { serviceId: 'bulky_item', pickupPlaceId: 'camden-town', dropoffPlaceId: 'brixton', items: [{ description: 'Sofa', size: 'large', quantity: 1 }], urgency: 'standard', insurance: false, collectionAt: slotIso(londonDay(2), 10), details: { pickupAccess: { floor: 2, ...door }, dropoffAccess: { floor: 0, ...door } } }).then(setE, () => undefined);
  }, [client]);
  return (
    <>
      <section className="hero"><div className="hero-art"><Hero /></div>
        <div className="hero-in"><h1>Make a move at the palm of your hands.</h1><p>Say what needs moving. See one full price. Watch it get there.</p><AskBar onStart={startBooking} /></div></section>
      <section className="w-sec"><h2>From an envelope to a whole house</h2><ServiceTiles onPick={(id) => startBooking(newDraft(id))} /></section>
      <section className="w-sec split"><div><h2>The price you see is the price you pay</h2><p>We ask about stairs, lifts and parking before you book, because that is what crews argue about on the doorstep. VAT and fees are in the total from the start.</p><p>If there’s more to load on the day, our rate card prices it, not the driver, and nothing is added until you say yes.</p></div>
        {e ? <figure className="panel sample"><figcaption>A sofa from a second floor in Camden to Brixton</figcaption><LoadMeter vehicle={e.price.vehicle} m3={e.price.loadM3} kg={e.price.loadKg} /><PriceLines price={e.price} /><small className="muted">Worked out now by our pricing engine, using working rates.</small></figure> : null}</section>
      <section className="w-sec"><h2>Your money waits until it arrives</h2><Steps /></section>
      <section className="doors"><a href="#drivers"><span className="door-art"><Vehicle kind="small_van" /></span><h2>Drive with Mooves</h2><p>See your pay, the load and the stairs before you accept.</p><span className="btn btn-plain">Become a driver</span></a><a href="#companies"><span className="door-art"><ServiceArt id="storage" /></span><h2>Mooves for business</h2><p>Upload a day of deliveries, dispatch your own drivers, connect your shop.</p><span className="btn btn-plain">See the business platform</span></a></section>
    </>
  );
};
const Steps = () => <ol className="how">{[['Book', 'We hold the full price on your card. We don’t take it.'], ['Collect', 'Your driver needs your four-digit code before anything is loaded.'], ['Follow', 'See where it is, message the driver, change the time for free until they set off.'], ['Receive', 'Check it, then give the delivery code. Only then is the payment taken.']].map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol>;

const Services = () => {
  const services = useClient().services();
  return <div className="w-page"><h1>What we move</h1><div className="svc-list">{services.map((s) => <article key={s.id}><span className="svc-art"><ServiceArt id={s.id} /></span><div><h2>{s.name}</h2><p>{s.summary}</p>{s.complianceNote ? <p className="muted">{s.complianceNote}</p> : null}<Button small kind="plain" disabled={s.availability === 'planned'} onClick={() => startBooking(newDraft(s.id))}>{s.availability === 'live' ? 'Get a price' : s.availability === 'quote' ? 'Ask for offers' : 'Paused right now'}</Button></div></article>)}</div></div>;
};
const How = () => <div className="w-page"><h1>How it works</h1><Steps /><div className="split"><div><h2>Two ways to a price</h2><p>Deliveries, removals, collections and waste get an instant price from the list, the distance and the access at each end.</p><p>Freight, storage and tasks vary too much for that, so verified drivers and companies send you a full price and you choose.</p></div><div><h2>Who turns up</h2><p>Every driver’s licence, right to work and insurance is checked by a person before they see a job. Waste only goes to registered carriers.</p><p>If documents run out, offers stop until they’re renewed.</p></div></div></div>;
const Pitch = ({ title, lead, points, role, action, art }: { title: string; lead: string; points: [string, string][]; role: 'driver' | 'business'; action: string; art: React.ReactNode }) => (
  <div className="w-page"><div className="pitch"><div><h1>{title}</h1><p className="lead">{lead}</p><LinkButton kind="hot" href={`#join-${role}`}>{action}</LinkButton></div><div className="pitch-art">{art}</div></div><dl className="points">{points.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>
);
const Drivers = () => <Pitch role="driver" title="Know the job before you take it" lead="Pay, distance, load, floors and parking are on every offer. Say no as often as you like." action="Apply to drive" art={<Vehicle kind="luton_van" />} points={[['Your pay, not a range', 'The offer shows what you receive after our fee.'], ['Extras are paid', 'More to load than booked? Ask in the app. The rate card prices it and your pay goes up if the customer agrees.'], ['Name your price', 'Quote for freight, tasks and bigger moves in the marketplace.'], ['See what you keep', 'Log fuel and parking next to your earnings, by day, week and month.']]} />;
const Companies = () => <Pitch role="business" title="Run every delivery from one place" lead="Book for customers, carry jobs with your own fleet, or do both." action="Set up a business" art={<ServiceArt id="freight" />} points={[['A day’s jobs in one upload', 'Paste or choose a CSV. Every row is checked and priced before you commit.'], ['Your own drivers', 'Win work in the marketplace and assign it to your team, with licence and load checks built in.'], ['Storage that adds up', 'See each item, whose it is, and how full every site is.'], ['Connect your systems', 'API keys and signed webhooks for each step of a job.']]} />;
const Help = () => <div className="w-page"><h1>Help</h1><div className="faq">{HELP.map((h) => <details key={h.q}><summary>{h.q}</summary><p>{h.a}</p></details>)}</div><p>Still stuck? Write to <a href="mailto:info@mooves.com">info@mooves.com</a>.</p></div>;
const Terms = () => <div className="w-page prose"><h1>Draft terms</h1><Note tone="hot" icon="alert">These explain how the product works today. They are not legal terms and need a solicitor before launch.</Note>
  <h2>Your price</h2><p>The total you accept includes VAT and fees. It changes only if you approve extra items or change the booking.</p><h2>Paying</h2><p>We hold the total when you book and take it when delivery is confirmed.</p><h2>Changing your mind</h2><p>You can cancel or change the time for free until the driver sets off. After that, support decides with you.</p><h2>What we can’t carry</h2><p>Weapons, illegal goods, fuel, gas, chemicals, asbestos, clinical waste, loose vehicle batteries and animals.</p><h2>If something goes wrong</h2><p>Tell us in the app within 14 days of delivery. Liability limits and cover terms are still to be agreed.</p></div>;
const Privacy = () => <div className="w-page prose"><h1>Privacy</h1><Note tone="hot" icon="alert">A plain summary of what the product stores. A full privacy notice is needed before launch.</Note><h2>What we keep</h2><p>Your name, email, phone if you add it, addresses, jobs, messages and photos you attach. Card numbers are never stored.</p><h2>Who sees it</h2><p>A driver sees contact details only after taking your job. Offers show the area, load and access, not names or numbers.</p><h2>Photos</h2><p>They’re resized on your device first, which also removes the location saved in them.</p><h2>Closing your account</h2><p>Removes addresses, cards and your phone number. Payment records stay, because the law requires them.</p><h2>In this preview</h2><p>Everything stays in this browser. Use sample details, not real ones.</p></div>;

const PAGES: Record<string, () => React.ReactNode> = { welcome: Welcome, services: Services, how: How, drivers: Drivers, companies: Companies, help: Help, terms: Terms, privacy: Privacy };
export const isPublic = (screen: string) => screen in PAGES;
export const Website = ({ screen }: { screen: string }) => {
  const Page = PAGES[screen] ?? Welcome;
  const client = useClient();
  return (
    <div className="web">
      <header className="w-head"><a href="#welcome" className="brand"><Mark /><Wordmark /></a><nav aria-label="Website">{LINKS.map(([id, t]) => <a key={id} href={`#${id}`} aria-current={screen === id ? 'page' : undefined}>{t}</a>)}</nav><LinkButton small href={client.session() ? href(client.session()!.role, 'home') : '#signin'}>{client.session() ? 'Open the app' : 'Sign in'}</LinkButton></header>
      <main id="main"><Page /></main>
      <footer className="w-foot"><div><Mark size={44} /><p>Make your move today.</p></div><nav aria-label="Footer">{[...LINKS, ['terms', 'Terms'], ['privacy', 'Privacy']].map(([id, t]) => <a key={id} href={`#${id}`}>{t}</a>)}<a href="mailto:info@mooves.com">info@mooves.com</a></nav><p className="muted">© 2026 Mooves. www.Mooves.com</p></footer>
    </div>
  );
};

const HOME: Record<Role, string> = { customer: 'book things to move', driver: 'drive', business: 'run a business', admin: 'work here' };
export const Auth = ({ http, join, route }: { http: HttpClient; join?: Role; route: Route }) => {
  const [mode, setMode] = useState<'in' | 'new'>(join || route.screen === 'book' ? 'new' : 'in');
  const [role, setRole] = useState<Role>(join ?? route.role ?? 'customer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const act = useAction(async () => { if (mode === 'in') await http.login(email, password, role); else await http.register({ email, name, password, role: role === 'admin' ? 'customer' : role }); if (route.role !== role) go(href(role, 'home')); /* otherwise carry on where they were heading */ });
  return <main className="auth"><a href="#welcome" className="brand"><Mark size={40} /></a><form className="panel" onSubmit={(e) => { e.preventDefault(); void act.run(); }}><h1>{mode === 'in' ? 'Welcome back' : 'Create your account'}</h1>{route.screen === 'book' ? <p>Your booking is saved. Next you’ll see the price.</p> : null}<Choice label="I want to" value={role} onChange={setRole} options={(['customer', 'driver', 'business', ...(mode === 'in' ? ['admin'] : [])] as Role[]).map((id) => ({ id, label: HOME[id] }))} />{mode === 'new' ? <TextField label="Full name" value={name} onChange={setName} autoComplete="name" /> : null}<TextField label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" /><TextField label="Password" type="password" value={password} onChange={setPassword} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} hint={mode === 'new' ? 'At least 10 characters' : 'Forgotten it? Write to info@mooves.com'} /><ErrorNote error={act.error} /><Button type="submit" wide busy={act.busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</Button><Button kind="quiet" wide onClick={() => setMode(mode === 'in' ? 'new' : 'in')}>{mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}</Button></form></main>;
};
