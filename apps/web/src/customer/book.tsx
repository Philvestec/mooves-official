import { HOME_PRESETS, SANDBOX_CARDS, type Access, type ItemSize, type SavedAddress, type ServiceId, type WasteKind } from '@mooves/core';
import { useEffect, useMemo, useState } from 'react';
import { City } from '../art/city';
import { ServiceArt } from '../art/services';
import { draftDetails, draftTime, isQuoteService, light, loadDraft, londonDay, needsDropoff, newDraft, saveDraft, slotIso, stepReady, type Draft } from '../draft';
import { Icon } from '../icons';
import { go, href } from '../route';
import { Button, Choice, Empty, ErrorNote, fmtDay, fmtWhen, IconButton, ItemsEditor, itemsText, LoadMeter, Money, newKey, Note, PhotoInput, PlacePicker, PriceLines, Rows, Select, short, Stepper, Switch, TextArea, TextField, useAction, useClient, useData, vehicleOf } from '../ui';
import { ServiceTiles } from './home';

const SUGGEST: Partial<Record<ServiceId, [string, ItemSize][]>> = {
  instant_delivery: [['Documents', 'envelope'], ['Keys', 'envelope'], ['Laptop', 'small'], ['Parcel', 'small'], ['Cake', 'small']],
  parcel: [['Parcel', 'small'], ['Documents', 'envelope'], ['Suitcase', 'medium'], ['Box', 'small']],
  bulky_item: [['Sofa', 'large'], ['Bed', 'large'], ['Mattress', 'large'], ['Wardrobe', 'large'], ['Fridge', 'large'], ['Table', 'large']],
  house_removal: [['Boxes', 'small'], ['Bed', 'large'], ['Sofa', 'large'], ['Wardrobe', 'large'], ['Washing machine', 'large'], ['Bicycle', 'medium']],
  marketplace_collection: [['Sofa', 'large'], ['Table', 'large'], ['Chair', 'medium'], ['TV', 'medium'], ['Bicycle', 'medium']],
  waste_removal: [['Rubbish bag', 'small'], ['Mattress', 'large'], ['Sofa', 'large'], ['Garden waste bag', 'medium'], ['Fridge', 'large']],
  recycling_donation: [['Bag of clothes', 'small'], ['Books', 'small'], ['Chair', 'medium'], ['Laptop', 'small'], ['Sofa', 'large']],
  storage: [['Box', 'small'], ['Suitcase', 'medium'], ['Bed', 'large'], ['Sofa', 'large'], ['Bicycle', 'medium']],
  freight: [['Pallet', 'xl'], ['Crate', 'large'], ['Machinery', 'xl']],
};

const AccessCard = ({ value, onChange, who }: { value: Access; onChange: (a: Access) => void; who: string }) => (
  <div className="access">
    <div className="line"><span><strong>Floor</strong><small>{value.floor === 0 ? 'Ground floor' : `${value.floor} up`}</small></span><Stepper label={`${who} floor`} value={value.floor} max={40} onChange={(floor) => onChange({ ...value, floor })} /></div>
    {value.floor > 0 ? <Switch label="There’s a lift that fits" hint="No stairs charge with a lift" on={value.lift} onChange={(lift) => onChange({ ...value, lift })} /> : null}
    <Choice label="How close can a van park?" value={value.parkingMetres} onChange={(parkingMetres) => onChange({ ...value, parkingMetres })} options={[{ id: 10, label: 'At the door' }, { id: 40, label: 'About 40 m' }, { id: 80, label: '80 m or more' }]} />
  </div>
);

const What = ({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) => {
  if (d.serviceId === 'task')
    return (
      <>
        <TextField label="What needs doing?" value={d.title} onChange={(title) => set({ title })} placeholder="Build a wardrobe" maxLength={100} />
        <TextArea label="Tell people enough to price it" value={d.notes} onChange={(notes) => set({ notes })} placeholder="Two-door flat pack, all parts there. Needs fixing to a brick wall." maxLength={600} />
        <Choice label="How long do you think it takes?" value={d.taskHours} onChange={(taskHours) => set({ taskHours })} options={[1, 2, 4, 8].map((h) => ({ id: h, label: h === 8 ? 'A full day' : `${h} hour${h > 1 ? 's' : ''}` }))} />
        <PhotoInput label="Add a photo" photos={d.photos} onChange={(photos) => set({ photos })} />
      </>
    );
  return (
    <>
      {d.serviceId === 'house_removal' ? (
        <Choice label="How big is the place?" value={d.home} onChange={(home) => set({ home, items: HOME_PRESETS.find((h) => h.id === home)!.items })} options={HOME_PRESETS.map((h) => ({ id: h.id, label: h.label }))} />
      ) : null}
      {d.serviceId === 'house_removal' && d.home ? <Note icon="spark">This is a typical list for that size. Change it to match yours, because the price follows the list.</Note> : null}
      {d.serviceId === 'waste_removal' ? (
        <>
          <Choice<WasteKind> label="What kind of waste?" value={d.wasteKind} onChange={(wasteKind) => set({ wasteKind })} options={[{ id: 'household', label: 'Household' }, { id: 'furniture', label: 'Furniture' }, { id: 'garden', label: 'Garden' }, { id: 'appliances', label: 'Appliances' }, { id: 'builders', label: 'Builders' }]} />
          <Note icon="shield">Only drivers with a waste carrier registration see this job, and you get a transfer note. Paint, chemicals, gas and asbestos need a specialist.</Note>
        </>
      ) : null}
      <h3>{d.serviceId === 'house_removal' ? 'Your list' : 'Items'}</h3>
      <ItemsEditor items={d.items} onChange={(items) => set({ items })} suggestions={(SUGGEST[d.serviceId] ?? []).filter(([n]) => !d.items.some((i) => i.description === n)).map(([description, size]) => ({ description, size }))} />
      {d.serviceId === 'marketplace_collection' ? (
        <div className="group">
          <h3>The seller</h3>
          <Select label="Bought on" value={d.seller.platform} onChange={(platform) => set({ seller: { ...d.seller, platform } })} options={['Facebook Marketplace', 'Gumtree', 'eBay', 'Vinted', 'Preloved', 'Somewhere else'].map((id) => ({ id, label: id }))} />
          <TextField label="Seller’s name" value={d.seller.name} onChange={(name) => set({ seller: { ...d.seller, name } })} autoComplete="off" />
          <TextField label="Seller’s phone (optional)" type="tel" value={d.seller.phone} onChange={(phone) => set({ seller: { ...d.seller, phone } })} hint="Only shown to the driver who takes the job" autoComplete="off" />
          <Switch label="It’s paid for" hint="Drivers never carry cash. Pay the seller first, through the marketplace." on={d.seller.paid} onChange={(paid) => set({ seller: { ...d.seller, paid } })} />
        </div>
      ) : null}
      {d.serviceId === 'storage' ? <Choice label="How long for?" value={d.storageMonths} onChange={(storageMonths) => set({ storageMonths })} options={[1, 3, 6, 12].map((m) => ({ id: m, label: m === 1 ? '1 month' : `${m} months` }))} hideLabel={false} /> : null}
      {light(d.serviceId) ? null : <PhotoInput label="Add a photo" photos={d.photos} onChange={(photos) => set({ photos })} />}
    </>
  );
};

const Where = ({ d, set, saved }: { d: Draft; set: (p: Partial<Draft>) => void; saved: SavedAddress[] }) => {
  const extra = saved.map((a) => ({ label: a.label, place: a.place }));
  const pick = (end: 'pickup' | 'dropoff') => (p: SavedAddress['place']) => {
    const known = saved.find((a) => a.place.id === p.id)?.access;
    set(end === 'pickup' ? { pickup: p, ...(known ? { pickupAccess: known } : {}) } : { dropoff: p, ...(known ? { dropoffAccess: known } : {}) });
  };
  const contact = (end: 'pickupContact' | 'dropoffContact', title: string) => (
    <details className="more" open={!!d[end].name}><summary>{title}</summary>
      <TextField label="Name" value={d[end].name} onChange={(name) => set({ [end]: { ...d[end], name } })} autoComplete="off" />
      <TextField label="Phone" type="tel" value={d[end].phone} onChange={(phone) => set({ [end]: { ...d[end], phone } })} hint="Shared only with the driver who takes the job" autoComplete="off" />
    </details>
  );
  const task = d.serviceId === 'task';
  return (
    <>
      <section className="stop">
        <PlacePicker label={task ? 'Where is the work?' : d.serviceId === 'marketplace_collection' ? 'Collect from the seller in' : 'Collect from'} value={d.pickup} onChange={pick('pickup')} exclude={d.dropoff?.id} extra={extra} />
        {light(d.serviceId) || task ? null : <AccessCard who="Pickup" value={d.pickupAccess} onChange={(pickupAccess) => set({ pickupAccess })} />}
        {contact('pickupContact', task ? 'Someone else will be there' : 'Someone else is handing over')}
      </section>
      {needsDropoff(d.serviceId) ? (
        <section className="stop">
          <PlacePicker label={d.serviceId === 'recycling_donation' ? 'Take it to the charity or recycling point in' : 'Deliver to'} value={d.dropoff} onChange={pick('dropoff')} exclude={d.pickup?.id} extra={extra} />
          {light(d.serviceId) ? null : <AccessCard who="Drop-off" value={d.dropoffAccess} onChange={(dropoffAccess) => set({ dropoffAccess })} />}
          {contact('dropoffContact', 'Someone else is receiving')}
        </section>
      ) : d.serviceId === 'waste_removal' ? <Note icon="shield">You don’t choose the tip. The carrier takes it to an authorised site and records it on the transfer note. We price to the nearest area.</Note>
        : d.serviceId === 'storage' ? <Note icon="store">Each storage company that sends an offer shows you where its site is.</Note> : null}
      {light(d.serviceId) || task ? null : <p className="muted">These details set the price now, so the crew has no reason to change it at your door.</p>}
    </>
  );
};

const When = ({ d, set, priority, daytimeSaving }: { d: Draft; set: (p: Partial<Draft>) => void; priority?: number; daytimeSaving: number }) => {
  const days = Array.from({ length: 14 }, (_, i) => londonDay(i));
  const hours = Array.from({ length: 15 }, (_, i) => i + 7);
  const canAsap = !isQuoteService(d.serviceId) && d.serviceId !== 'house_removal';
  return (
    <>
      {canAsap ? (
        <Choice label="How soon?" hideLabel value={d.asap ? 'now' : 'later'} onChange={(v) => set({ asap: v === 'now' })}
          options={[{ id: 'now', label: 'As soon as possible', sub: priority ? `Adds ${new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(priority / 100)}` : 'Priority dispatch' }, { id: 'later', label: 'Choose a time', sub: 'Standard price' }]} />
      ) : null}
      {d.asap && canAsap ? <Note icon="clock">We offer it to the nearest verified drivers the moment you pay. You only pay once one can take it: until then the money is held, not taken.</Note> : (
        <>
          <fieldset className="days"><legend>Day</legend><div>
            {days.map((day) => { const dt = new Date(`${day}T12:00:00Z`); return <label key={day} className={d.day === day ? 'on' : ''}><input type="radio" name="day" checked={d.day === day} onChange={() => set({ day, asap: false })} /><small>{fmtDay(dt.toISOString()) === 'Today' ? 'Today' : dt.toLocaleDateString('en-GB', { weekday: 'short' })}</small><strong>{dt.getUTCDate()}</strong></label>; })}
          </div></fieldset>
          {d.day ? <Field label="Time" d={d} set={set} hours={hours} /> : null}
        </>
      )}
      {daytimeSaving > 0 ? <Note tone="hot" icon="spark">Collecting between 7am and 8pm would save you <Money pence={daytimeSaving} />.</Note> : null}
    </>
  );
};
const Field = ({ label, d, set, hours }: { label: string; d: Draft; set: (p: Partial<Draft>) => void; hours: number[] }) => (
  <fieldset className="times"><legend>{label}</legend><div>
    {hours.map((h) => { const gone = new Date(slotIso(d.day!, h)).getTime() < Date.now() + 15 * 60_000; return <label key={h} className={`${d.hour === h ? 'on' : ''}${gone ? ' off' : ''}`}><input type="radio" name="hour" disabled={gone} checked={d.hour === h} onChange={() => set({ hour: h, minute: 0, asap: false })} />{`${String(h).padStart(2, '0')}:00`}</label>; })}
    {d.hour !== undefined && (!hours.includes(d.hour) || d.minute) ? <span className="muted">You asked for {String(d.hour).padStart(2, '0')}:{String(d.minute ?? 0).padStart(2, '0')}</span> : null}
  </div></fieldset>
);

export const CardChooser = ({ value, onChange }: { value?: string; onChange: (id: string) => void }) => {
  const client = useClient();
  const cards = useData(() => client.call('listPaymentMethods'));
  const add = useAction(async (cardNumber: string) => { const c = await client.call('addPaymentMethod', { cardNumber }); onChange(c.id); });
  const list = cards.data;
  useEffect(() => {
    if (list?.length && !list.some((c) => c.id === value)) onChange((list.find((c) => c.isDefault) ?? list[0]!).id);
  }, [list, value, onChange]);
  if (!list) return null;
  const has = (l4: string) => list.some((c) => c.last4 === l4);
  return (
    <div className="cards">
      {list.map((c) => <label key={c.id} className={`card-row${value === c.id ? ' on' : ''}`}><input type="radio" name="card" checked={value === c.id} onChange={() => onChange(c.id)} /><Icon name="card" /><span className="grow"><strong>{c.brand} ending {c.last4}</strong><small>{c.last4 === '0002' ? 'Test card that is always declined' : 'Test card'}</small></span></label>)}
      <div className="btn-row">
        {has('4242') ? null : <Button kind="plain" small icon="plus" busy={add.busy} onClick={() => void add.run(SANDBOX_CARDS.success)}>Add test card</Button>}
        {has('0002') ? null : <Button kind="quiet" small busy={add.busy} onClick={() => void add.run(SANDBOX_CARDS.declined)}>Add a card that declines</Button>}
      </div>
      <ErrorNote error={add.error} />
    </div>
  );
};

const STEP_TITLES = (id: ServiceId): string[] => [id === 'task' ? 'What needs doing?' : id === 'waste_removal' ? 'What’s going?' : 'What’s moving?', id === 'task' ? 'Where?' : 'Where from, where to?', 'When?', isQuoteService(id) ? 'Check and post' : 'Check and pay'];

export const Book = () => {
  const client = useClient();
  const { role } = client.session()!;
  const home = role === 'business' ? href('business', 'jobs') : href('customer', 'home');
  const [d, setD] = useState<Draft | undefined>(() => { const x = loadDraft(); return role === 'business' && x && isQuoteService(x.serviceId) ? undefined : x; });
  const [showError, setShowError] = useState(false);
  const [card, setCard] = useState<string>();
  const [agreed, setAgreed] = useState(false);
  const saved = useData(() => client.call('listAddresses'));
  const key = useMemo(newKey, []);
  const set = (p: Partial<Draft>) => setD((x) => { const n = { ...x!, ...p }; saveDraft(n); return n; });
  const time = d && draftTime(d);
  const quoteService = d ? isQuoteService(d.serviceId) : false;
  const input = d && !quoteService && d.items.length && d.pickup && (d.dropoff || !needsDropoff(d.serviceId))
    ? { serviceId: d.serviceId, pickupPlaceId: d.pickup.id, dropoffPlaceId: d.dropoff?.id, items: d.items, urgency: d.asap ? ('priority' as const) : ('standard' as const), insurance: d.cover, collectionAt: time && new Date(time).getTime() > Date.now() ? time : slotIso(londonDay(1), 10), details: { ...draftDetails(d), pickupContact: undefined, dropoffContact: undefined, photos: undefined } }
    : undefined;
  const signature = input ? JSON.stringify({ ...input, collectionAt: d!.asap ? 'asap' : input.collectionAt }) : '';
  const est = useData(async () => (input ? client.call('getEstimate', input) : undefined), [signature]);
  const e = input ? est.data : undefined;

  const pay = useAction(async () => {
    const quote = await client.call('createQuote', { ...input!, collectionAt: draftTime(d!)!, details: draftDetails(d!) });
    const job = await client.call('confirmBooking', { quoteId: quote.id, idempotencyKey: `${key}-${quote.id}` });
    if (d!.retrieval?.length) await client.call('linkRetrieval', { jobId: job.id, itemIds: d!.retrieval });
    saveDraft(undefined);
    await client.call('authorisePayment', { jobId: job.id, paymentMethodId: card, idempotencyKey: `${key}-pay-${job.id}` });
    go(href(role, 'job', job.ref));
  });
  const post = useAction(async () => {
    const r = await client.call('createRequest', {
      serviceId: d!.serviceId as 'freight' | 'task' | 'storage', title: d!.title.trim() || `${d!.serviceId === 'storage' ? 'Store' : 'Move'} ${itemsText(d!.items).toLowerCase()}`.slice(0, 100),
      description: d!.notes.trim().length >= 10 ? d!.notes.trim() : `${itemsText(d!.items)}${d!.dropoff ? `, ${d!.pickup!.label} to ${d!.dropoff.label}` : `, collected from ${d!.pickup!.label}`}.`,
      pickupPlaceId: d!.pickup!.id, dropoffPlaceId: d!.serviceId === 'freight' ? d!.dropoff?.id : undefined, items: d!.serviceId === 'task' ? [] : d!.items, collectionAt: draftTime(d!)!, details: { ...draftDetails(d!), notes: undefined },
    });
    saveDraft(undefined);
    go(href('customer', 'request', r.ref));
  });

  if (!d) return <div className="page"><header className="page-head"><h1>What do you need?</h1></header><ServiceTiles liveOnly={role === 'business'} onPick={(id) => { const n = newDraft(id); saveDraft(n); setD(n); }} /></div>;

  const service = client.services().find((s) => s.id === d.serviceId)!;
  const problem = stepReady(d, d.step);
  const next = () => {
    if (problem) return setShowError(true);
    setShowError(false);
    set({ step: d.step + 1 });
    window.scrollTo(0, 0);
  };
  const back = () => { setShowError(false); if (d.step === 0) go(home); else set({ step: d.step - 1 }); };
  const last = d.step >= 3;
  const allReady = [0, 1, 2].map((s) => stepReady(d, s)).find(Boolean);
  const total = e?.price.total;

  return (
    <div className="book">
      <header className="book-head">
        <IconButton icon="back" label="Back" onClick={back} />
        <div><h1>{STEP_TITLES(d.serviceId)[Math.min(3, d.step)]}</h1><p>{service.name}, step {Math.min(3, d.step) + 1} of 4</p></div>
        <IconButton icon="close" label="Save and leave" onClick={() => go(home)} />
        <div className="book-bar" aria-hidden>{[0, 1, 2, 3].map((i) => <i key={i} className={i <= d.step ? 'on' : ''} />)}</div>
      </header>
      <div className="book-cols">
        <div className="book-main">
          {d.step === 0 ? <What d={d} set={set} /> : null}
          {d.step === 1 ? <Where d={d} set={set} saved={saved.data ?? []} /> : null}
          {d.step === 2 ? <When d={d} set={set} priority={e ? e.totals.priority - e.totals.standard : undefined} daytimeSaving={d.asap ? 0 : time ? e?.daytimeSaving ?? 0 : 0} /> : null}
          {last ? (
            <>
              <div className="review">
                <Rows rows={[
                  [d.serviceId === 'task' ? 'Job' : 'Items', d.serviceId === 'task' ? d.title : itemsText(d.items)], [d.serviceId === 'task' ? 'Where' : 'From', d.pickup?.label], ['To', d.dropoff?.label ?? (e ? e.dropoff.label : undefined)],
                  ['When', d.asap ? 'As soon as possible' : time ? fmtWhen(time) : undefined], ['Trip', e ? `${e.route.distanceKm} km, about ${e.route.durationMin} min` : undefined],
                ]} />
                <div className="btn-row">{['What', 'Where', 'When'].map((t, i) => <Button key={t} kind="plain" small onClick={() => set({ step: i })}>Change {t.toLowerCase()}</Button>)}</div>
              </div>
              {light(d.serviceId) || quoteService ? null : (
                <div className="group"><h3>Extras</h3>
                  <Switch label="Pack it for me" hint="Boxes, wrap and the time to do it" on={d.packing} onChange={(packing) => set({ packing })} />
                  <div className="line"><span><strong>Take apart and rebuild</strong><small>Beds, wardrobes, tables</small></span><Stepper label="Items to take apart" value={d.dismantling} max={20} onChange={(dismantling) => set({ dismantling })} /></div>
                </div>
              )}
              {d.serviceId === 'task' ? null : <TextArea label="Anything the driver should know?" value={d.notes} onChange={(notes) => set({ notes })} placeholder="Buzz flat 4. The left leg is loose." maxLength={600} />}
              {quoteService ? <Note icon="tag">Verified drivers and companies send you a full price. You compare, choose one and pay then. Posting is free and commits you to nothing.</Note> : (
                <>
                  <Switch label="Goods-in-transit cover" hint="No insurer is in place yet, so nothing is covered. The preview shows how it would be priced." on={d.cover} onChange={(cover) => set({ cover })} extra={e ? <span className="num">+<Money pence={e.totals.covered - e.totals.uncovered} /></span> : undefined} />
                  <div className="only-phone">{e ? <><h3>Price</h3><PriceLines price={e.price} /></> : null}</div>
                  <h3>Pay with</h3>
                  <CardChooser value={card} onChange={setCard} />
                  <label className="agree"><input type="checkbox" checked={agreed} onChange={(x) => setAgreed(x.target.checked)} /><span>Everything I’m sending is legal and safe to carry, and I accept the <a href="#terms" target="_blank" rel="noreferrer">draft terms</a>. Cancelling is free until the driver sets off.</span></label>
                </>
              )}
            </>
          ) : null}
          {last && !quoteService && showError && (!card || !agreed) ? <Note tone="bad" icon="alert">{!card ? 'Add a card to pay with.' : 'Tick the box to confirm your items are safe to carry.'}</Note> : null}
          {showError && problem ? <Note tone="bad" icon="alert">{problem}</Note> : null}
          {last && allReady ? <Note tone="bad" icon="alert">{allReady}</Note> : null}
          <ErrorNote error={pay.error ?? post.error ?? (input ? est.error : undefined)} />
        </div>

        <aside className="book-side">
          {d.pickup ? <div className="side-city"><City seed={`${d.pickup.id}${d.dropoff?.id ?? ''}`} crop="wide" bare={!d.dropoff && !e} label="Illustration of the trip" /></div> : <div className="side-art"><ServiceArt id={d.serviceId} /></div>}
          {e ? <><LoadMeter vehicle={e.price.vehicle} m3={e.price.loadM3} kg={e.price.loadKg} /><div className="side-price"><PriceLines price={e.price} /></div></> : <p className="muted">{quoteService ? 'Verified providers will price this for you.' : 'Your full price appears as soon as we know what, from where and to where.'}</p>}
        </aside>
      </div>

      <footer className="book-foot">
        <div className="foot-price">
          {total !== undefined ? <><small>Total with VAT{e && !last ? `, ${vehicleOf(e.price.vehicle).label.toLowerCase()}` : ''}</small><strong className="num"><Money pence={total} /></strong></> : quoteService ? <><small>Posting is free</small><strong>Offers</strong></> : <><small>Total</small><strong className="muted">After places</strong></>}
        </div>
        {last ? (quoteService
          ? <Button kind="hot" busy={post.busy} disabled={!!allReady} onClick={() => void post.run()}>Post request</Button>
          : <Button kind="hot" busy={pay.busy} disabled={!!allReady || !e} onClick={() => { if (!card || !agreed) return setShowError(true); setShowError(false); void pay.run(); }}>Book and pay</Button>)
          : <Button onClick={next}>Next</Button>}
      </footer>
    </div>
  );
};

