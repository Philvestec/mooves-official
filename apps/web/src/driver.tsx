import { formatGBP, ITEM_SIZES, OFFER_TTL_SECONDS, SERVICE_WORKFLOWS, type DriverDocumentKind, type DriverJobView, type EvidenceKind, type OperationResult, type Place, type QuoteItem, type VehicleClass, VEHICLES } from '@mooves/core';
import { useState, type CSSProperties } from 'react';
import { City } from './art/city';
import { ServiceArt } from './art/services';
import { Vehicle } from './art/vehicles';
import { Chat } from './customer/job';
import { CloseAccount, PersonalDetails } from './customer/account';
import { Icon } from './icons';
import { go, href } from './route';
import { Avatar, Button, Choice, Empty, ErrorNote, Field, fmtDate, fmtDay, fmtWhen, IconButton, ItemsEditor, itemsText, LinkButton, Loading, minutesBetween, Money, Note, PhotoInput, PlacePicker, Rating, RouteLine, Rows, Sheet, short, SlideToConfirm, Stages, stateText, Status, Switch, Tag, TextArea, TextField, tripProgress, useAction, useClient, useData, useNow, useToast, vehicleOf } from './ui';

const ACTIVE = ['DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL'];
const DOCS: { kind: DriverDocumentKind; label: string; why: string; optional?: boolean }[] = [
  { kind: 'driving_licence', label: 'Driving licence', why: 'Front of the photocard' },
  { kind: 'right_to_work', label: 'Right to work', why: 'Passport or share code letter' },
  { kind: 'vehicle_insurance', label: 'Vehicle insurance', why: 'Must cover hire and reward' },
  { kind: 'goods_in_transit_insurance', label: 'Goods in transit insurance', why: 'If you have it', optional: true },
];

const Onboarding = ({ rejected }: { rejected?: string }) => {
  const client = useClient();
  const [step, setStep] = useState(0);
  const [vehicle, setVehicle] = useState<VehicleClass>('small_van');
  const [registration, setReg] = useState('');
  const [licence, setLicence] = useState('');
  const [docs, setDocs] = useState<Partial<Record<DriverDocumentKind, { file: string; expiresOn: string }>>>({});
  const [waste, setWaste] = useState(false);
  const [wasteReg, setWasteReg] = useState('');
  const all = waste ? [...DOCS, { kind: 'waste_carrier_licence' as const, label: 'Waste carrier registration', why: 'The certificate from the Environment Agency' }] : DOCS;
  const missing = all.filter((d) => !('optional' in d && d.optional) && !(docs[d.kind]?.file && (d.kind === 'right_to_work' || docs[d.kind]?.expiresOn)));
  const send = useAction(() => client.call('submitDriverOnboarding', {
    licenceNumber: licence, vehicle: { vehicleClass: vehicle, registration }, wasteCarrierRegistration: waste ? wasteReg : undefined,
    documents: all.filter((d) => docs[d.kind]?.file).map((d) => ({ kind: d.kind, reference: docs[d.kind]!.file, expiresOn: docs[d.kind]!.expiresOn || undefined })),
  }));
  return (
    <div className="page narrow">
      <header className="page-head"><h1>{['What do you drive?', 'Your documents', 'Anything extra?'][step]}</h1></header>
      <div className="book-bar solo" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      {rejected ? <Note tone="bad" icon="alert"><strong>Your last application wasn’t approved.</strong> {rejected}</Note> : null}
      {step === 0 ? (
        <>
          <fieldset className="vehicle-pick"><legend className="sr">Vehicle</legend>{VEHICLES.map((v) => <label key={v.id} className={vehicle === v.id ? 'on' : ''}><input type="radio" name="veh" checked={vehicle === v.id} onChange={() => setVehicle(v.id)} /><span className="v-art"><Vehicle kind={v.id} /></span><span><strong>{v.label}</strong><small>Up to {v.maxKg.toLocaleString('en-GB')} kg, {v.maxM3} m³</small></span></label>)}</fieldset>
          <TextField label={vehicle === 'bike' ? 'A name for your bike' : 'Registration'} value={registration} onChange={(v) => setReg(v.toUpperCase())} maxLength={10} autoComplete="off" />
          <Button wide disabled={registration.trim().length < 2} onClick={() => setStep(1)}>Next</Button>
        </>
      ) : step === 1 ? (
        <>
          <TextField label="Driving licence number" value={licence} onChange={(v) => setLicence(v.toUpperCase())} hint="16 characters, on the front of your licence" maxLength={20} autoComplete="off" />
          {all.map((d) => <div key={d.kind} className="doc panel"><div className="line"><span><strong>{d.label}</strong><small>{d.why}</small></span>{docs[d.kind]?.file ? <Tag tone="ok">Added</Tag> : null}</div>
            <div className="doc-in"><label className="btn btn-plain small"><Icon name="upload" size={18} />{docs[d.kind]?.file ? 'Replace' : 'Choose file'}<input type="file" className="sr" accept="image/*,.pdf" aria-label={`${d.label} file`} onChange={(e) => { const f = e.target.files?.[0]; if (f) setDocs({ ...docs, [d.kind]: { file: f.name, expiresOn: docs[d.kind]?.expiresOn ?? '' } }); }} /></label>
              {d.kind === 'right_to_work' ? null : <label className="mini-field"><span>Runs out on</span><input type="date" aria-label={`${d.label} expiry`} value={docs[d.kind]?.expiresOn ?? ''} onChange={(e) => setDocs({ ...docs, [d.kind]: { file: docs[d.kind]?.file ?? '', expiresOn: e.target.value } })} /></label>}</div>
            {docs[d.kind]?.file ? <small className="muted">{docs[d.kind]!.file}</small> : null}</div>)}
          <Note icon="shield">In this preview only the file’s name is recorded. Secure document storage arrives with hosting.</Note>
          <div className="btn-row"><Button kind="plain" onClick={() => setStep(0)}>Back</Button><Button disabled={licence.trim().length < 5} onClick={() => setStep(2)}>Next</Button></div>
        </>
      ) : (
        <>
          <Switch label="I’m registered to carry waste" hint="Opens up waste removal jobs" on={waste} onChange={setWaste} />
          {waste ? <><TextField label="Registration number" value={wasteReg} onChange={(v) => setWasteReg(v.toUpperCase())} placeholder="CBDU123456" autoComplete="off" />{docs.waste_carrier_licence?.file ? null : <Note icon="upload">Add the certificate on the documents step.</Note>}</> : null}
          {missing.length ? <Note tone="hot" icon="alert">Still needed: {missing.map((m) => m.label.toLowerCase()).join(', ')}{missing.some((m) => docs[m.kind]?.file) ? ' (check the dates)' : ''}.</Note> : <Note tone="ok" icon="check">Everything’s here. A person checks each document before you get any offers.</Note>}
          <div className="btn-row"><Button kind="plain" onClick={() => setStep(1)}>Back</Button><Button kind="hot" busy={send.busy} disabled={missing.length > 0 || (waste && !wasteReg.trim())} onClick={() => void send.run()}>Send for checking</Button></div><ErrorNote error={send.error} />
        </>
      )}
    </div>
  );
};

type Offer = OperationResult<'listOffers'>[number];
const OfferCard = ({ offer }: { offer: Offer }) => {
  const client = useClient();
  const now = useNow();
  const { job, eligibility } = offer;
  const left = job.offerExpiresAt ? Math.max(0, Math.ceil((new Date(job.offerExpiresAt).getTime() - now) / 1000)) : undefined;
  const accept = useAction(async () => { await client.call('acceptOffer', { jobId: job.id }); go(href('driver', 'job', job.ref)); });
  const skip = useAction(() => client.call('declineOffer', { jobId: job.id }));
  const service = client.services().find((s) => s.id === job.serviceId)!;
  const busy = accept.busy || skip.busy;
  return (
    <article className="offer">
      <div className="offer-top"><span className="row-art"><ServiceArt id={job.serviceId} /></span><div className="grow"><strong className="offer-pay num"><Money pence={job.price.driverEarnings} /></strong><small>To you, after our fee</small></div>
        {left !== undefined ? <span className="ring" style={{ '--t': left / OFFER_TTL_SECONDS } as CSSProperties} role="timer" aria-label={`${left} seconds left`}><b className="num">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b></span> : null}</div>
      <ol className="legs"><li><strong>{job.pickup.label}</strong><small>{eligibility.distanceKm} km from you</small></li><li><strong>{job.dropoff.label}</strong><small>{job.route.distanceKm} km trip, about {job.route.durationMin} min</small></li></ol>
      <Rows rows={[['Service', service.name], ['When', fmtWhen(job.collectionAt)], ['Load', `${itemsText(job.items)}, ${Math.round(job.price.loadKg)} kg`], ['Needs', `${vehicleOf(job.price.vehicle).label}${job.price.helpers > 1 ? `, ${job.price.helpers} people` : ''}`],
        ['Access', [job.details?.pickupAccess?.floor ? `pickup floor ${job.details.pickupAccess.floor}${job.details.pickupAccess.lift ? ' with lift' : ', no lift'}` : '', job.details?.dropoffAccess?.floor ? `drop-off floor ${job.details.dropoffAccess.floor}${job.details.dropoffAccess.lift ? ' with lift' : ', no lift'}` : ''].filter(Boolean).join('; ')], ['Note', job.details?.notes]]} />
      {job.price.labourMin ? <p className="muted">Includes about {job.price.labourMin} min loading. That’s {formatGBP(Math.round(job.price.driverEarnings / Math.max(0.25, (job.price.labourMin + job.route.durationMin) / 60)))} an hour before your costs.</p> : null}
      <SlideToConfirm label="Slide to accept" busy={busy} disabled={left === 0} onConfirm={() => void accept.run()} />
      <Button kind="quiet" wide busy={skip.busy} onClick={() => void skip.run()}>Not this one</Button>
      <ErrorNote error={accept.error ?? skip.error} />
    </article>
  );
};

const GoOnline = ({ onClose }: { onClose: () => void }) => {
  const client = useClient();
  const [place, setPlace] = useState<Place>();
  const on = useAction(async () => { await client.call('setAvailability', { online: true, placeId: place!.id }); onClose(); });
  return <Sheet title="Where are you?" onClose={onClose}><p className="muted">We offer you jobs within 15 km. A phone app would use your location, with your permission.</p><PlacePicker label="Current area" value={place} onChange={setPlace} /><Button kind="hot" wide busy={on.busy} disabled={!place} onClick={() => void on.run()}>Go online</Button><ErrorNote error={on.error} /></Sheet>;
};

export const DriverHome = () => {
  const client = useClient();
  const me = useData(() => client.call('me'));
  const now = useNow(5000);
  const offers = useData(async () => (me.data?.driver?.status === 'approved' ? client.call('listOffers') : []), [me.data?.driver?.status, Math.floor(now / 15_000)]);
  const jobs = useData(() => client.call('listMyJobs'));
  const pay = useData(() => client.call('driverEarnings'));
  const [placing, setPlacing] = useState(false);
  const off = useAction(() => client.call('setAvailability', { online: false }));
  const d = me.data?.driver;
  if (!d || !jobs.data) return <Loading />;
  if (d.status === 'onboarding' || d.status === 'rejected') return <Onboarding rejected={d.status === 'rejected' ? d.review?.note : undefined} />;
  if (d.status === 'pending_review') return <div className="page narrow"><Empty art={<Vehicle kind={d.vehicle?.vehicleClass ?? 'small_van'} />} title="We’re checking your documents"><p>A person looks at every one. You’ll get an update here when it’s done.</p>{client.mode === 'sandbox' ? <Note>Preview: switch to Operations and approve this driver to carry on.</Note> : null}</Empty></div>;
  if (d.status === 'suspended') return <div className="page narrow"><Empty title="Your account is paused"><LinkButton href={href('driver', 'help')}>Contact support</LinkButton></Empty></div>;
  const active = jobs.data.find((j) => ACTIVE.includes(j.state));
  const next = jobs.data.filter((j) => j.state === 'ASSIGNED').sort((a, b) => a.collectionAt.localeCompare(b.collectionAt))[0];
  const today = (pay.data?.jobs ?? []).filter((j) => fmtDay(j.at) === 'Today');
  const lead = active ?? next;
  return (
    <div className="drive">
      <div className="drive-map"><City seed={lead?.ref ?? d.location?.placeId ?? 'london'} bare={!lead} progress={lead ? tripProgress(lead, d.location) : undefined} vehicle={d.vehicle?.vehicleClass} label={lead ? `Illustrated trip for ${lead.ref}` : 'Illustrated city'} />
        <div className="earn-chip"><small>Today</small><strong className="num"><Money pence={today.reduce((n, j) => n + j.amount, 0)} /></strong></div></div>
      <div className="drive-sheet">
        <div className="online"><span><strong>{d.online ? 'You’re online' : 'You’re offline'}</strong><small>{d.online ? 'Offers appear here first' : 'Go online to get offers'}</small></span>{d.online ? <Button kind="plain" icon="power" busy={off.busy} onClick={() => void off.run()}>Go offline</Button> : <Button kind="hot" icon="power" onClick={() => setPlacing(true)}>Go online</Button>}</div>
        <ErrorNote error={off.error} />
        {offers.data?.map((o) => <OfferCard key={`${o.job.id}-${o.job.offerRound}`} offer={o} />)}
        {lead ? <a className="next-job" href={href('driver', 'job', lead.ref)}><div className="head"><strong>{active ? stateText(active.state) : 'Next up'}</strong><span className="num"><Money pence={lead.price.driverEarnings} /></span></div><RouteLine from={short(lead.pickup)} to={short(lead.dropoff)} fromSub={fmtWhen(lead.collectionAt)} toSub={itemsText(lead.items)} progress={tripProgress(lead, d.location)} /><span className="btn btn-dark wide">Open job</span></a> : null}
        {!lead && !offers.data?.length ? <Empty title={d.online ? 'No offers right now' : 'Ready when you are'}>{d.online ? <LinkButton kind="plain" href={href('driver', 'find')}>Price open requests</LinkButton> : null}</Empty> : null}
      </div>
      {placing ? <GoOnline onClose={() => setPlacing(false)} /> : null}
    </div>
  );
};

const PROOF: Record<EvidenceKind, string> = { pickup_photo: 'Items before loading', item_condition: 'Condition, any marks', seller_handover: 'Seller handing over', delivery_photo: 'Items where you left them', waste_transfer_note: 'Transfer note' };
const PICKUP: EvidenceKind[] = ['pickup_photo', 'item_condition', 'seller_handover'];

const Extras = ({ job, onClose }: { job: DriverJobView; onClose: () => void }) => {
  const client = useClient();
  const say = useToast();
  const [items, setItems] = useState<QuoteItem[]>([]);
  const [reason, setReason] = useState('');
  const ask = useAction(async () => { const c = await client.call('proposeChange', { jobId: job.id, items, reason }); say(`Sent. The customer sees ${formatGBP(c.difference)} more.`); onClose(); });
  return <Sheet title="Extra items" onClose={onClose}><p className="muted">Add what wasn’t booked. The rate card prices it, and your pay goes up if the customer approves.</p><ItemsEditor items={items} onChange={setItems} /><TextField label="Why is it needed?" value={reason} onChange={setReason} placeholder="Two chairs weren’t on the list" /><Button wide busy={ask.busy} disabled={!items.length || reason.trim().length < 3} onClick={() => void ask.run()}>Ask the customer</Button><ErrorNote error={ask.error} /></Sheet>;
};

const Trouble = ({ job, onClose }: { job: DriverJobView; onClose: () => void }) => {
  const client = useClient();
  const say = useToast();
  const early = job.state === 'ASSIGNED' || job.state === 'DRIVER_EN_ROUTE';
  const door = job.state === 'ARRIVED' || job.state === 'DESTINATION_ARRIVAL';
  const [what, setWhat] = useState('');
  const [note, setNote] = useState('');
  const incident = what === 'Accident or injury' || what === 'Damage';
  const send = useAction(async () => {
    if (incident) { await client.call('openTicket', { kind: 'incident', category: what, body: note, jobId: job.id }); say('Reported. Operations will contact you.'); }
    else { await client.call('reportFailure', { jobId: job.id, reason: note.trim() ? `${what}: ${note}` : what }); say(early ? 'Released. We’ll find someone else.' : 'Reported to operations.'); }
    onClose();
    if (early && !incident) go(href('driver', 'home'));
  });
  const options = [...(early ? ['I can’t do this job', 'Vehicle trouble'] : door ? ['Nobody’s here', 'Wrong or unsafe items', 'Can’t get access'] : []), 'Damage', 'Accident or injury'];
  return <Sheet title="Something’s wrong" onClose={onClose}><Choice label="What’s happened?" value={what} onChange={setWhat} options={options.map((id) => ({ id, label: id }))} />{what === 'Accident or injury' ? <Note tone="bad" icon="phone">If anyone is hurt or in danger, call 999 first.</Note> : null}<TextArea label={incident ? 'Tell us what happened' : 'Anything to add? (optional)'} value={note} onChange={setNote} /><Button kind="danger" wide busy={send.busy} disabled={!what || (incident && note.trim().length < 5)} onClick={() => void send.run()}>{incident ? 'Report it' : early ? 'Release this job' : 'Tell operations'}</Button><ErrorNote error={send.error} /></Sheet>;
};

export const DriverJob = ({ refId }: { refId: string }) => {
  const client = useClient();
  const jobs = useData(() => client.call('listMyJobs'));
  const me = useData(() => client.call('me'));
  const job = jobs.data?.find((j) => j.ref === refId) as DriverJobView | undefined;
  const chat = useData(async () => (job ? client.call('listMessages', { jobId: job.id }) : []), [job?.id]);
  const [code, setCode] = useState('');
  const [proof, setProof] = useState<Partial<Record<EvidenceKind, { photos: string[]; note: string }>>>({});
  const [sheet, setSheet] = useState<'chat' | 'extra' | 'trouble'>();
  const step = useAction(async (to: Parameters<typeof advance>[0]) => advance(to));
  const move = useAction(async (lat: number, lng: number) => client.call('recordLocation', { lat, lng }));
  if (!jobs.data) return <Loading />;
  if (!job) return <div className="page"><Empty title="This job isn’t on your list any more"><LinkButton href={href('driver', 'home')}>Back to home</LinkButton></Empty></div>;
  const service = client.services().find((s) => s.id === job.serviceId)!;
  const task = SERVICE_WORKFLOWS[job.serviceId].singleLocation;
  const at = me.data?.driver?.location;
  const pickupPhase = job.state === 'ARRIVED';
  const dropPhase = job.state === 'DESTINATION_ARRIVAL';
  const needs = pickupPhase || dropPhase ? service.requiredEvidence.filter((k) => PICKUP.includes(k) === pickupPhase) : [];
  const ready = code.length === 4 && needs.every((k) => (proof[k]?.photos.length ?? 0) > 0 || (proof[k]?.note.trim().length ?? 0) > 1);

  async function advance(to: 'DRIVER_EN_ROUTE' | 'ARRIVED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DESTINATION_ARRIVAL' | 'DELIVERED') {
    const gated = to === 'PICKED_UP' || to === 'DELIVERED';
    await client.call('advanceJob', { jobId: job!.id, to, ...(gated ? { code, evidence: needs.flatMap((k) => { const p = proof[k]!; const note = p.note.trim() || PROOF[k]; return p.photos.length ? p.photos.map((photo) => ({ kind: k, note, photo })) : [{ kind: k, note }]; }) } : {}) });
    if (gated) { setCode(''); setProof({}); }
    if (to === 'DELIVERED') window.scrollTo(0, 0);
  }
  const NEXT = { ASSIGNED: ['DRIVER_EN_ROUTE', 'Slide to set off'], DRIVER_EN_ROUTE: ['ARRIVED', 'Slide when you arrive'], ARRIVED: ['PICKED_UP', task ? 'Slide to start work' : 'Slide to confirm collection'], PICKED_UP: ['IN_TRANSIT', 'Slide to start the trip'], IN_TRANSIT: ['DESTINATION_ARRIVAL', 'Slide when you arrive'], DESTINATION_ARRIVAL: ['DELIVERED', task ? 'Slide to finish' : 'Slide to confirm delivery'] } as const;
  const next = NEXT[job.state as keyof typeof NEXT];
  const going = ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED'].includes(job.state) ? job.pickup : job.dropoff;
  const contact = going === job.pickup && ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED'].includes(job.state) ? job.details?.pickupContact ?? (job.details?.seller ? { name: job.details.seller.name, phone: job.details.seller.phone ?? '' } : undefined) : job.details?.dropoffContact;
  const access = ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED'].includes(job.state) ? job.details?.pickupAccess : job.details?.dropoffAccess;
  const moving = job.state === 'DRIVER_EN_ROUTE' || job.state === 'IN_TRANSIT';
  const unread = chat.data?.at(-1) && chat.data.at(-1)!.senderId !== me.data?.user.id;
  const finished = !next;

  return (
    <div className="job">
      <div className="job-map">
        <City seed={job.ref} progress={tripProgress(job, at)} vehicle={me.data?.driver?.vehicle?.vehicleClass} label={`Illustrated trip from ${job.pickup.label} to ${job.dropoff.label}`} />
        <a className="icon-btn map-back" href={href('driver', 'home')} aria-label="Back to home"><Icon name="back" /></a>
        {moving && at ? <div className="nav-strip"><Icon name="turn" size={28} /><span className="grow"><strong>{going.label}</strong><small>{going.area}, about {minutesBetween(at, going)} min away</small></span><a className="btn btn-plain small" href={`https://www.google.com/maps/dir/?api=1&destination=${going.lat},${going.lng}`} target="_blank" rel="noreferrer">Navigate</a></div> : null}
      </div>
      <div className="job-sheet">
        <header className="job-head"><div><h1>{finished ? (job.state === 'CLOSED' ? 'Delivered. Nice work.' : stateText(job.state)) : { ASSIGNED: 'Ready to go', DRIVER_EN_ROUTE: `Head to ${short(job.pickup)}`, ARRIVED: task ? 'Start the job' : 'Collect the items', PICKED_UP: 'Loaded up', IN_TRANSIT: `Head to ${short(job.dropoff)}`, DESTINATION_ARRIVAL: task ? 'Finish the job' : 'Hand over' }[job.state as keyof typeof NEXT]}</h1><p>{job.ref}, {service.name}</p></div><strong className="offer-pay num"><Money pence={job.price.driverEarnings} /></strong></header>
        {job.state === 'CLOSED' ? <Note tone="ok" icon="check">{job.providerBusinessId ? 'Your company is paid for this one.' : <><Money pence={job.price.driverEarnings} /> has been added to your balance.</>}</Note> : null}
        {finished && job.state !== 'CLOSED' ? <Note icon="clock">Operations will tell you what happens next. You can take other work meanwhile.</Note> : null}
        {finished ? null : <Stages at={['ASSIGNED', 'DRIVER_EN_ROUTE'].includes(job.state) ? 0 : job.state === 'ARRIVED' ? 1 : ['PICKED_UP', 'IN_TRANSIT'].includes(job.state) ? 2 : 3} steps={task ? ['Travel', 'Start', 'Work', 'Finish'] : ['To pickup', 'Collect', 'Drive', 'Deliver']} />}

        {pickupPhase || dropPhase ? (
          <div className="panel">
            {job.change?.state === 'pending' ? <Note tone="hot" icon="clock">Waiting for the customer to answer your extra items request.</Note> : job.change && pickupPhase ? <Note tone={job.change.state === 'approved' ? 'ok' : 'info'} icon="check">Extra items {job.change.state}. {job.change.state === 'approved' ? 'Load everything on the list.' : 'Load only what was booked.'}</Note> : null}
            {needs.map((k) => <div key={k} className="proof-in"><strong>{PROOF[k]}</strong><PhotoInput label="Take photo" photos={proof[k]?.photos ?? []} max={2} onChange={(photos) => setProof({ ...proof, [k]: { photos, note: proof[k]?.note ?? '' } })} /><TextField label={k === 'waste_transfer_note' ? 'Transfer note number and site' : proof[k]?.photos.length ? 'Note (optional)' : 'Or describe it'} value={proof[k]?.note ?? ''} onChange={(note) => setProof({ ...proof, [k]: { photos: proof[k]?.photos ?? [], note } })} /></div>)}
            <Field label={pickupPhase && SERVICE_WORKFLOWS[job.serviceId].pickupVerification === 'seller_code' ? 'Code from the seller' : 'Code from the customer'} hint="Four digits. Five wrong tries locks the job.">{(id) => <input id={id} className="code-in" inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="0000" />}</Field>
          </div>
        ) : null}
        {next ? <SlideToConfirm label={next[1]} busy={step.busy} disabled={(pickupPhase || dropPhase) && (!ready || job.change?.state === 'pending')} onConfirm={() => void step.run(next[0])} /> : null}
        <ErrorNote error={step.error ?? move.error} />
        {client.mode === 'sandbox' && moving && at ? <div className="preview-step"><span><strong>Preview</strong> Stand in for live GPS</span><Button small kind="plain" icon="play" busy={move.busy} onClick={() => void move.run(at.lat + (going.lat - at.lat) * 0.4, at.lng + (going.lng - at.lng) * 0.4)}>Drive a bit further</Button></div> : null}

        <div className="job-cols"><div>
          <div className="panel"><h2>{going.label}</h2><Rows rows={[['Contact', contact?.name], ['Floor', access ? (access.floor ? `${access.floor}, ${access.lift ? 'lift' : 'no lift'}` : 'Ground') : undefined], ['Parking', access ? (access.parkingMetres <= 20 ? 'At the door' : `About ${access.parkingMetres} m away`) : undefined], ['Collection', fmtWhen(job.collectionAt)], ['Then to', going === job.pickup && !task ? job.dropoff.label : undefined]]} />
            {contact?.phone && next ? <a className="btn btn-plain wide" href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}><Icon name="phone" size={18} />Call {contact.name.split(' ')[0]}</a> : null}</div>
          {job.details?.notes ? <blockquote className="quote">{job.details.notes}</blockquote> : null}
        </div><div>
          <div className="panel"><h2>Load</h2><ul className="simple">{job.items.map((i, k) => <li key={k}><span className="grow"><strong>{i.quantity} × {i.description}</strong><small>{ITEM_SIZES[i.size].label}{i.fragile ? ', fragile' : ''}</small></span></li>)}</ul>{job.details?.photos?.length ? <div className="photos">{job.details.photos.map((p, i) => <figure key={i}><img src={p} alt={`Customer photo ${i + 1}`} /></figure>)}</div> : null}</div>
          {finished ? null : <div className="actions"><button type="button" onClick={() => setSheet('chat')}><Icon name="chat" />Message the customer{unread ? <span className="unread" aria-label="New message" /> : null}</button>{pickupPhase && !task && service.availability === 'live' ? <button type="button" onClick={() => setSheet('extra')}><Icon name="plus" />Extra items</button> : null}<button type="button" onClick={() => setSheet('trouble')}><Icon name="alert" />Something’s wrong</button></div>}
        </div></div>
      </div>
      {sheet === 'chat' ? <Chat job={job} onClose={() => setSheet(undefined)} /> : sheet === 'extra' ? <Extras job={job} onClose={() => setSheet(undefined)} /> : sheet === 'trouble' ? <Trouble job={job} onClose={() => setSheet(undefined)} /> : null}
    </div>
  );
};

export const DriverJobs = () => {
  const client = useClient();
  const { data } = useData(() => client.call('listMyJobs'));
  if (!data) return <Loading />;
  const open = data.filter((j) => [...ACTIVE, 'ASSIGNED', 'FAILED_DELIVERY'].includes(j.state)).sort((a, b) => a.collectionAt.localeCompare(b.collectionAt));
  const past = data.filter((j) => !open.includes(j));
  const row = (j: (typeof data)[number]) => <a key={j.id} className="job-row" href={href('driver', 'job', j.ref)}><span className="row-art"><ServiceArt id={j.serviceId} /></span><span className="grow"><strong>{short(j.pickup)}{j.serviceId === 'task' ? '' : ` to ${short(j.dropoff)}`}</strong><small>{fmtWhen(j.collectionAt)}, {j.ref}</small></span><span className="end"><Status state={j.state} /><Money pence={j.price.driverEarnings} /></span></a>;
  return <div className="page"><header className="page-head"><h1>Jobs</h1><LinkButton small kind="plain" href={href('driver', 'find')} icon="tag">Find work</LinkButton></header>
    <h2>Your schedule</h2>{open.length ? open.map(row) : <Empty title="Nothing booked in">Accepted jobs line up here in time order.</Empty>}{past.length ? <><h2>Past</h2>{past.map(row)}</> : null}</div>;
};

/** Open requests a provider can price. Used by drivers and by business dispatchers. */
export const Marketplace = ({ sites = [] }: { sites?: { id: string; name: string }[] }) => {
  const client = useClient();
  const say = useToast();
  const { data, error } = useData(() => client.call('listMarketplace'));
  const [openId, setOpen] = useState<string>();
  const [pounds, setPounds] = useState('');
  const [note, setNote] = useState('');
  const [siteId, setSite] = useState(sites[0]?.id ?? '');
  const send = useAction(async (requestId: string) => { await client.call('sendOffer', { requestId, amount: Math.round(Number(pounds) * 100), note, siteId: siteId || undefined }); setOpen(undefined); say('Offer sent'); });
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty art={<ServiceArt id="task" />} title="No open requests">Tasks, freight{sites.length ? ', storage' : ''} and big moves appear here when customers post them.</Empty>;
  const row = data.find((x) => x.request.id === openId);
  const total = Math.round(Number(pounds) * 100) || 0;
  return (
    <>
      <div className="requests">{data.map(({ request: r, load, vehicle, offers, mine }) => (
        <article key={r.id} className="panel"><div className="driver-card flat"><span className="row-art"><ServiceArt id={r.serviceId} /></span><span className="grow"><strong>{r.title}</strong><small>{r.pickup.label}{r.dropoff ? ` to ${r.dropoff.label}` : ''}</small></span></div>
          <p>{r.description}</p><Rows rows={[['When', fmtWhen(r.collectionAt)], ['Load', r.items.length ? `${itemsText(r.items)}, ${Math.round(load.kg)} kg` : undefined], ['Vehicle', r.serviceId === 'task' ? undefined : vehicleOf(vehicle).label], ['Length', r.details?.taskHours ? `About ${r.details.taskHours} h` : r.details?.storageMonths ? `${r.details.storageMonths} months` : undefined], ['Offers so far', String(offers)]]} />
          {r.details?.photos?.length ? <div className="photos">{r.details.photos.map((p, i) => <figure key={i}><img src={p} alt={`Request photo ${i + 1}`} /></figure>)}</div> : null}
          <Button wide kind={mine ? 'plain' : 'dark'} onClick={() => { setOpen(r.id); setPounds(mine ? String(mine.amount / 100) : ''); setNote(mine?.note ?? ''); }}>{mine ? <>Change your offer, <Money pence={mine.amount} /></> : 'Send a price'}</Button></article>
      ))}</div>
      {row ? <Sheet title="Your price" onClose={() => setOpen(undefined)}><TextField label="Total for the customer, in pounds" value={pounds} onChange={setPounds} inputMode="decimal" type="number" min={5} step="0.01" hint="Everything in: VAT, tolls, helpers and our fee" />
        {total >= 500 ? <Rows rows={[['After VAT at 20%', <Money key="v" pence={Math.round(total / 1.2)} />], [`You receive after our ${row.feeBasisPoints / 100}% fee`, <Money key="y" pence={Math.round(total / 1.2) - Math.round((Math.round(total / 1.2) * row.feeBasisPoints) / 10_000)} />]]} /> : null}
        {row.request.serviceId === 'storage' && sites.length ? <Choice label="Which site?" value={siteId} onChange={setSite} options={sites.map((s) => ({ id: s.id, label: s.name }))} /> : null}
        <TextArea label="A note to win it (optional)" value={note} onChange={setNote} maxLength={500} /><Button wide busy={send.busy} disabled={total < 500} onClick={() => void send.run(row.request.id)}>Send offer</Button><ErrorNote error={send.error} /></Sheet> : null}
    </>
  );
};
export const DriverFind = () => <div className="page"><header className="page-head"><a className="icon-btn" href={href('driver', 'jobs')} aria-label="Back to jobs"><Icon name="back" /></a><div><h1>Find work</h1><p>Name your price for these</p></div></header><Marketplace /></div>;

export const Bars = ({ data, label }: { data: { label: string; value: number }[]; label: string }) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  const [on, setOn] = useState<number>();
  const shown = on ?? data.length - 1;
  return <figure className="bars" aria-label={label}><figcaption><strong className="num">{formatGBP(data[shown]?.value ?? 0)}</strong><small>{data[shown]?.label}</small></figcaption><div>{data.map((d, i) => <button type="button" key={d.label} className={shown === i ? 'on' : ''} onClick={() => setOn(i)} onPointerEnter={() => setOn(i)} aria-label={`${d.label}: ${formatGBP(d.value)}`}><i style={{ height: `${Math.max(d.value ? 6 : 2, (d.value / max) * 100)}%` }} /><small>{d.label.split(' ')[0]}</small></button>)}</div></figure>;
};

export const DriverEarnings = () => {
  const client = useClient();
  const { data } = useData(() => client.call('driverEarnings'));
  const [span, setSpan] = useState<'day' | 'week' | 'month'>('day');
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<'fuel' | 'parking' | 'tolls' | 'maintenance' | 'other'>('fuel');
  const [on, setOn] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const add = useAction(async () => { await client.call('addExpense', { category, amount: Math.round(Number(amount) * 100), note, on }); setAdding(false); setAmount(''); setNote(''); });
  const drop = useAction((id: string) => client.call('removeExpense', { id }));
  if (!data) return <Loading />;
  const n = span === 'day' ? 7 : 6;
  const buckets = Array.from({ length: n }, (_, k) => {
    const back = n - 1 - k;
    const start = new Date(); start.setHours(0, 0, 0, 0);
    if (span === 'day') start.setDate(start.getDate() - back);
    else if (span === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - back * 7);
    else { start.setDate(1); start.setMonth(start.getMonth() - back); }
    const end = new Date(start);
    if (span === 'day') end.setDate(end.getDate() + 1); else if (span === 'week') end.setDate(end.getDate() + 7); else end.setMonth(end.getMonth() + 1);
    const inside = (t: Date) => t >= start && t < end;
    return { label: span === 'day' ? start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : span === 'week' ? start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : start.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }), value: data.jobs.filter((j) => inside(new Date(j.at))).reduce((s, j) => s + j.amount, 0), out: data.expenses.filter((e) => inside(new Date(`${e.on}T12:00:00`))).reduce((s, e) => s + e.amount, 0) };
  });
  const cur = buckets.at(-1)!;
  return (
    <div className="page"><header className="page-head"><h1>Earnings</h1></header>
      <div className="cols"><div>
        <div className="panel dark-panel"><small>Ready for your next payout</small><strong className="huge num"><Money pence={data.payableBalance} /></strong><p>{data.completedJobs} job{data.completedJobs === 1 ? '' : 's'} done, <Money pence={data.lifetimeEarned} /> earned in all.</p></div>
        <section className="panel"><Choice hideLabel label="Period" value={span} onChange={setSpan} options={[{ id: 'day', label: 'Days' }, { id: 'week', label: 'Weeks' }, { id: 'month', label: 'Months' }]} /><Bars key={span} data={buckets} label={`Earnings by ${span}`} /><Rows rows={[[`Earned ${span === 'day' ? 'today' : `this ${span}`}`, <Money key="e" pence={cur.value} />], ['Costs you logged', <Money key="o" pence={cur.out} />], ['Left over', <strong key="l" className="num">{formatGBP(cur.value - cur.out)}</strong>]]} /></section>
      </div><div>
        <section className="panel"><div className="head"><h2>Costs</h2><Button small kind="plain" icon="plus" onClick={() => setAdding(true)}>Add</Button></div>{data.expenses.length ? <ul className="simple">{data.expenses.map((e) => <li key={e.id}><span className="grow"><strong>{e.category[0]!.toUpperCase() + e.category.slice(1)}</strong><small>{fmtDate(e.on)}{e.note ? `, ${e.note}` : ''}</small></span><Money pence={e.amount} /><IconButton icon="trash" label="Remove cost" onClick={() => void drop.run(e.id)} /></li>)}</ul> : <p className="muted">Log fuel and parking to see what you really keep.</p>}</section>
        <section className="panel"><h2>Jobs</h2>{data.jobs.length ? <ul className="simple">{data.jobs.map((j) => <li key={j.ref}><a className="tx" href={href('driver', 'job', j.ref)}><span className="grow"><strong>{j.from.split(',')[0]} to {j.to.split(',')[0]}</strong><small>{fmtWhen(j.at)}, {j.ref}</small></span><Money pence={j.amount} /></a></li>)}</ul> : <p className="muted">Your finished jobs and pay show here.</p>}</section>
        {data.payouts.length ? <section className="panel"><h2>Payouts</h2><ul className="simple">{data.payouts.map((p) => <li key={p.id}><span className="grow"><strong>{fmtDate(p.createdAt)}</strong><small>{p.state === 'paid_sandbox' ? 'Sandbox, no money moved' : 'On its way'}</small></span><Money pence={p.amount} /></li>)}</ul></section> : null}
      </div></div>
      {adding ? <Sheet title="Add a cost" onClose={() => setAdding(false)}><Choice label="Type" value={category} onChange={setCategory} options={(['fuel', 'parking', 'tolls', 'maintenance', 'other'] as const).map((id) => ({ id, label: id[0]!.toUpperCase() + id.slice(1) }))} /><TextField label="Amount in pounds" type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={setAmount} /><TextField label="Date" type="date" value={on} max={new Date().toISOString().slice(0, 10)} onChange={setOn} /><TextField label="Note (optional)" value={note} onChange={setNote} /><Button wide busy={add.busy} disabled={!(Number(amount) > 0)} onClick={() => void add.run()}>Save cost</Button><ErrorNote error={add.error} /></Sheet> : null}
    </div>
  );
};

export const DriverProfilePage = ({ onSignOut }: { onSignOut: () => void }) => {
  const client = useClient();
  const { data } = useData(() => client.call('me'));
  const [renew, setRenew] = useState(false);
  if (!data?.driver) return <Loading />;
  const d = data.driver;
  if (renew) return <><Onboarding /><div className="page narrow"><Button kind="quiet" onClick={() => setRenew(false)}>Keep my current documents</Button></div></>;
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  return (
    <div className="page"><header className="page-head"><Avatar name={data.user.name} /><div><h1>{data.user.name}</h1><p><Rating value={d.ratingCount ? d.ratingTotal / d.ratingCount : null} /></p></div><Tag tone={d.status === 'approved' ? 'ok' : 'warn'}>{d.status === 'approved' ? 'Verified' : d.status.replace('_', ' ')}</Tag></header>
      <div className="cols"><div>
        {d.vehicle ? <section className="panel veh-card"><span className="v-art"><Vehicle kind={d.vehicle.vehicleClass} /></span><div><h2>{vehicleOf(d.vehicle.vehicleClass).label}</h2><span className="plate">{d.vehicle.registration}</span><p className="muted">Up to {d.vehicle.maxKg.toLocaleString('en-GB')} kg and {d.vehicle.maxM3} m³</p></div></section> : null}
        <section className="panel"><div className="head"><h2>Documents</h2>{d.status === 'approved' ? <Button small kind="plain" onClick={() => setRenew(true)}>Send new ones</Button> : null}</div>
          <ul className="simple">{d.documents.map((x) => { const state = !x.expiresOn ? undefined : x.expiresOn < today ? 'bad' : x.expiresOn < soon ? 'warn' : 'ok'; return <li key={x.kind}><Icon name="shield" /><span className="grow"><strong>{x.kind.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}</strong><small>{x.expiresOn ? `Runs out ${fmtDate(x.expiresOn)}` : 'No end date'}</small></span>{state ? <Tag tone={state}>{state === 'bad' ? 'Expired' : state === 'warn' ? 'Renew soon' : 'In date'}</Tag> : null}</li>; })}</ul></section>
        <section className="panel list-links"><a href={href('driver', 'help')}><Icon name="help" /><span className="grow">Help and support</span><Icon name="next" size={18} /></a><button type="button" onClick={onSignOut}><Icon name="power" /><span className="grow">Sign out</span></button></section>
      </div><div><PersonalDetails /><CloseAccount onClosed={onSignOut} /></div></div>
    </div>
  );
};
