import { understandRequest, type ServiceId, type Understanding } from '@mooves/core';
import { useState } from 'react';
import { City } from '../art/city';
import { ServiceArt } from '../art/services';
import { draftFrom, isQuoteService, loadDraft, newDraft, saveDraft, stepReady, type Draft } from '../draft';
import { Icon } from '../icons';
import { go, href } from '../route';
import { Button, fmtWhen, itemsText, LinkButton, minutesBetween, Note, RouteLine, short, stateText, tripProgress, useClient, useData } from '../ui';

export const startBooking = (d: Draft) => {
  saveDraft(d);
  go(href('customer', 'book'));
};

const WHAT_IS_MISSING = { what: 'what it is', pickup: 'where to collect', dropoff: 'where it’s going', when: 'when' } as const;

/** Shows exactly what was understood before anything is filled in. Every part can be changed in the booking. */
const Understood = ({ u, serviceName }: { u: Understanding; serviceName?: string }) => {
  if (u.blocked) return <Note tone="bad" icon="alert"><strong>We can’t carry this.</strong> {u.blocked.message}</Note>;
  const rows: [string, string][] = [];
  if (serviceName) rows.push(['Service', serviceName]);
  if (u.items.length) rows.push(['Items', itemsText(u.items)]);
  if (u.pickup) rows.push([u.serviceId === 'task' ? 'Where' : 'From', u.pickup.label]);
  if (u.dropoff) rows.push(['To', u.dropoff.label]);
  if (u.collectionAt) rows.push(['When', u.urgency === 'priority' ? 'As soon as possible' : u.timeGiven ? fmtWhen(u.collectionAt) : `${fmtWhen(u.collectionAt).split(',')[0]}, time to choose`]);
  const floor = (n: number) => `${n === 0 ? 'Ground floor' : `Floor ${n}`}${n && u.lift === false ? ', no lift' : n && u.lift ? ', lift' : ''}`;
  if (u.pickupFloor !== undefined) rows.push(['At pickup', floor(u.pickupFloor)]);
  if (u.dropoffFloor !== undefined) rows.push(['At drop-off', floor(u.dropoffFloor)]);
  if (!rows.length) return <p className="muted">Try the item, both places and a day.</p>;
  return (
    <div className="understood" aria-live="polite">
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {u.missing.length ? <p className="muted">Next we’ll ask {u.missing.map((m) => WHAT_IS_MISSING[m]).join(', ').replace(/, ([^,]*)$/, ' and $1')}.</p> : null}
    </div>
  );
};

export const AskBar = ({ onStart }: { onStart: (d: Draft) => void }) => {
  const client = useClient();
  const [text, setText] = useState('');
  const u = text.trim().length > 3 ? understandRequest(text) : undefined;
  const services = client.services();
  const service = services.find((s) => s.id === u?.serviceId);
  const paused = service?.availability === 'planned';
  const start = () => {
    if (!u || u.blocked || !u.serviceId || paused) return;
    const d = draftFrom(u);
    const first = [0, 1, 2].find((s) => stepReady(d, s)) ?? 3;
    onStart({ ...d, step: first, ...(u.serviceId === 'task' ? { notes: text.trim() } : {}) });
  };
  return (
    <form className="ask" onSubmit={(e) => { e.preventDefault(); start(); }}>
      <label htmlFor="ask" className="sr">Tell us what you need moved</label>
      <div className="ask-box">
        <textarea id="ask" rows={2} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); start(); } }} placeholder="Sofa from Camden to Brixton, Saturday morning" enterKeyHint="go" />
        <button type="submit" className="ask-go" aria-label="Start this booking" disabled={!u?.serviceId || !!u.blocked || paused}><Icon name="next" /></button>
      </div>
      {u ? <Understood u={u} serviceName={service?.name} /> : null}
      {paused ? <Note tone="bad">{service.name} is paused right now.</Note> : null}
      {u?.serviceId && !u.blocked && !paused ? <Button type="submit" kind="hot" wide>{isQuoteService(u.serviceId) ? 'Continue to request offers' : 'Continue to price'}</Button> : null}
    </form>
  );
};

const TILES: { id: ServiceId; title: string; sub: string; big?: boolean }[] = [
  { id: 'instant_delivery', title: 'Send now', sub: 'Collected within the hour', big: true },
  { id: 'house_removal', title: 'Move home', sub: 'Crew, van and packing', big: true },
  { id: 'marketplace_collection', title: 'Collect a buy', sub: 'From any seller' },
  { id: 'bulky_item', title: 'Furniture', sub: 'One big thing' },
  { id: 'parcel', title: 'Parcels', sub: 'Any time you like' },
  { id: 'waste_removal', title: 'Clear waste', sub: 'Licensed carriers' },
  { id: 'recycling_donation', title: 'Donate', sub: 'Or recycle' },
  { id: 'storage', title: 'Store', sub: 'Item by item' },
  { id: 'task', title: 'Get help', sub: 'Build, lift, fix' },
  { id: 'freight', title: 'Freight', sub: 'Pallets and loads' },
];
export const ServiceTiles = ({ onPick, liveOnly }: { onPick: (id: ServiceId) => void; liveOnly?: boolean }) => {
  const services = useClient().services();
  return (
    <div className="tiles">
      {TILES.filter((t) => !liveOnly || !isQuoteService(t.id)).map((t) => {
        const s = services.find((x) => x.id === t.id)!;
        const paused = s.availability === 'planned';
        return (
          <button key={t.id} type="button" className={`tile${t.big ? ' big' : ''}`} disabled={paused} onClick={() => onPick(t.id)}>
            <span><strong>{t.title}</strong><small>{paused ? 'Paused right now' : t.sub}</small></span>
            <span className="tile-art"><ServiceArt id={t.id} /></span>
          </button>
        );
      })}
    </div>
  );
};

const OPEN = ['CUSTOMER_CONFIRMED', 'PAYMENT_FAILED', 'SEARCHING', 'OFFERED', 'ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'FAILED_PICKUP', 'FAILED_DELIVERY', 'REASSIGNMENT_REQUIRED', 'DISPUTED'];
export const CustomerHome = () => {
  const client = useClient();
  const jobs = useData(() => client.call('listMyJobs'));
  const requests = useData(() => client.call('listMyRequests'));
  const live = (jobs.data ?? []).filter((j) => OPEN.includes(j.state)).sort((a, b) => ['IN_TRANSIT', 'DESTINATION_ARRIVAL', 'ARRIVED', 'PICKED_UP', 'DRIVER_EN_ROUTE'].indexOf(b.state) - ['IN_TRANSIT', 'DESTINATION_ARRIVAL', 'ARRIVED', 'PICKED_UP', 'DRIVER_EN_ROUTE'].indexOf(a.state));
  const lead = live[0];
  const detail = useData(async () => (lead ? client.call('getJob', { jobId: lead.id }) : undefined), [lead?.id]);
  const driver = detail.data && 'driver' in detail.data ? detail.data.driver : undefined;
  const saved = loadDraft();
  const offers = (requests.data ?? []).filter((r) => r.request.state === 'open');
  const past = (jobs.data ?? []).filter((j) => j.state === 'CLOSED').slice(0, 6);
  const name = client.session()!.user.name.split(' ')[0];
  const eta = lead && driver?.location ? (lead.state === 'DRIVER_EN_ROUTE' ? `Collecting in about ${minutesBetween(driver.location, lead.pickup)} min` : lead.state === 'IN_TRANSIT' ? `Arriving in about ${minutesBetween(driver.location, lead.dropoff)} min` : undefined) : undefined;

  return (
    <div className="home">
      <section className="hello">
        <h1>Hello, {name}.<br /><span>What’s moving?</span></h1>
        <AskBar onStart={startBooking} />
      </section>

      {lead ? (
        <a className="live-card" href={href('customer', 'job', lead.ref)}>
          <div className="live-map"><City seed={lead.ref} crop="wide" progress={tripProgress(lead, driver?.location)} vehicle={lead.price.vehicle} label={`Illustration of ${lead.pickup.label} to ${lead.dropoff.label}`} /></div>
          <div className="live-body">
            <p className="live-state"><strong>{eta ?? stateText(lead.state)}</strong><span>{lead.ref}</span></p>
            <RouteLine from={short(lead.pickup)} to={short(lead.dropoff)} fromSub={itemsText(lead.items)} toSub={fmtWhen(lead.collectionAt)} progress={tripProgress(lead, driver?.location)} />
          </div>
        </a>
      ) : null}
      {live.length > 1 ? <a className="more-live" href={href('customer', 'activity')}>{live.length - 1} more in progress<Icon name="next" size={18} /></a> : null}

      {offers.map(({ request, offers: o }) => (
        <a key={request.id} className="strip" href={href('customer', 'request', request.ref)}><span className="strip-art"><ServiceArt id={request.serviceId} /></span><span className="grow"><strong>{request.title}</strong><small>{o.length ? `${o.length} offer${o.length === 1 ? '' : 's'} to compare` : 'Waiting for offers'}</small></span><Icon name="next" /></a>
      ))}
      {saved ? (
        <div className="strip"><span className="strip-art"><ServiceArt id={saved.serviceId} /></span><span className="grow"><strong>Finish your booking</strong><small>{[saved.items.length ? itemsText(saved.items) : '', saved.pickup ? `from ${short(saved.pickup)}` : ''].filter(Boolean).join(' ') || 'You had just started'}</small></span><LinkButton small href={href('customer', 'book')}>Continue</LinkButton></div>
      ) : null}

      <section className="sheet-panel">
        <h2>Services</h2>
        <ServiceTiles onPick={(id) => startBooking(newDraft(id))} />
      </section>

      {past.length ? (
        <section>
          <div className="head"><h2>Book again</h2><a href={href('customer', 'activity')}>See all</a></div>
          <div className="again">
            {past.map((j) => (
              <button key={j.id} type="button" onClick={() => startBooking(newDraft(j.serviceId, { pickup: j.pickup, dropoff: j.serviceId === 'waste_removal' ? undefined : j.dropoff, items: j.items, step: 2, asap: false, pickupAccess: j.details?.pickupAccess ?? newDraft('parcel').pickupAccess, dropoffAccess: j.details?.dropoffAccess ?? newDraft('parcel').dropoffAccess, ...(j.details?.seller ? { step: 0 } : {}) }))}>
                <span className="again-art"><ServiceArt id={j.serviceId} /></span><strong>{itemsText(j.items)}</strong><small>{short(j.pickup)} to {short(j.dropoff)}</small>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
};
