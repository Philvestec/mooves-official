import { CSV_COLUMNS, CSV_TEMPLATE, STATE_LABELS, type DriverJobView, type Job, type OperationResult, type Place, type TeamRole, type VehicleClass, VEHICLES, formatGBP } from '@mooves/core';
import { useMemo, useState } from 'react';
import { ServiceArt } from './art/services';
import { Vehicle } from './art/vehicles';
import { CardChooser } from './customer/book';
import { CloseAccount, Cards, PersonalDetails } from './customer/account';
import { Bars, Marketplace } from './driver';
import { londonDay, slotIso } from './draft';
import { Icon } from './icons';
import { go, href } from './route';
import { Table } from './table';
import { Button, Choice, CopyText, Empty, ErrorNote, fmtDate, fmtTime, fmtWhen, IconButton, itemsText, LinkButton, LoadMeter, Loading, LondonMap, Money, newKey, Note, PlacePicker, Rows, Select, Sheet, short, Status, Switch, Tag, TextField, useAction, useClient, useData, useToast, vehicleOf, type MapPin } from './ui';

type Org = NonNullable<OperationResult<'getBusiness'>>;
const DONE = ['CLOSED', 'CANCELLED', 'REFUNDED'];
const title = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const OrgForm = ({ org, onDone }: { org?: Org['business']; onDone?: () => void }) => {
  const client = useClient();
  const [name, setName] = useState(org?.name ?? '');
  const [companyNumber, setNumber] = useState(org?.companyNumber ?? '');
  const [billingEmail, setEmail] = useState(org?.billingEmail ?? client.session()!.user.email);
  const [base, setBase] = useState<Place | undefined>(org?.base);
  const [operates, setOperates] = useState(org?.operates ?? false);
  const save = useAction(async () => { await client.call(org ? 'updateBusiness' : 'createBusiness', { name, companyNumber, billingEmail, placeId: base!.id, operates }); onDone?.(); });
  return (
    <>
      <TextField label="Business name" value={name} onChange={setName} autoComplete="organization" />
      <TextField label="Company number (optional)" value={companyNumber} onChange={setNumber} hint="8 characters, from Companies House" />
      <TextField label="Billing email" type="email" value={billingEmail} onChange={setEmail} />
      <PlacePicker label="Main location" value={base} onChange={setBase} />
      <Switch label="We have our own vehicles or storage" hint="Lets you price open requests and dispatch your drivers" on={operates} onChange={setOperates} />
      <Button kind={org ? 'dark' : 'hot'} wide={!org} busy={save.busy} disabled={!base || name.trim().length < 2} onClick={() => void save.run()}>{org ? 'Save business' : 'Create business'}</Button><ErrorNote error={save.error} />
    </>
  );
};

/** Loads the organisation once and hands it to whichever section is open. */
export const BusinessSection = ({ screen, arg, onSignOut }: { screen: string; arg?: string; onSignOut: () => void }) => {
  const client = useClient();
  const { data, error } = useData(() => client.call('getBusiness'));
  if (error) return <div className="page"><ErrorNote error={error} /></div>;
  if (data === undefined) return <Loading />;
  if (!data) return <div className="page narrow"><header className="page-head"><h1>Set up your business</h1></header><div className="panel"><OrgForm /></div></div>;
  const View = { home: Overview, jobs: Jobs, dispatch: Dispatch, map: FleetMap, drivers: Drivers, fleet: Fleet, market: Market, storage: Storage, analytics: Analytics, billing: Billing, integrations: Integrations, team: Team }[screen];
  if (View) return <View org={data} arg={arg} />;
  return <div className="page"><header className="page-head"><h1>Settings</h1></header><div className="cols"><section className="panel"><h2>Business</h2>{data.permissions.includes('settings') ? <OrgForm org={data.business} /> : <p className="muted">Ask an owner or manager to change these.</p>}</section><div><PersonalDetails /><section className="panel list-links"><button type="button" onClick={onSignOut}><Icon name="power" /><span className="grow">Sign out</span></button></section><CloseAccount onClosed={onSignOut} /></div></div></div>;
};

/** For work you won, “finding a driver” is your own job to do. */
const Carried = ({ state }: { state: Job['state'] }) => (state === 'SEARCHING' ? <Tag tone="warn">Needs a driver</Tag> : <Status state={state} />);
type P = { org: Org; arg?: string };
const Overview = ({ org }: P) => {
  const live = org.booked.filter((j) => !DONE.includes(j.state));
  const toAssign = org.operated.filter((j) => j.state === 'SEARCHING' || j.state === 'REASSIGNMENT_REQUIRED');
  const today = londonDay();
  const soon = londonDay(30);
  const issues: { title: string; why: string; to: string; act: string }[] = [
    ...toAssign.map((j) => ({ title: `${j.ref} needs a driver`, why: `${short(j.pickup)} to ${short(j.dropoff)}, ${fmtWhen(j.collectionAt)}`, to: href('business', 'dispatch', j.ref), act: 'Assign' })),
    ...org.booked.filter((j) => ['PAYMENT_FAILED', 'CUSTOMER_CONFIRMED'].includes(j.state)).map((j) => ({ title: `${j.ref} isn’t paid`, why: 'It won’t go to drivers until it is.', to: href('business', 'job', j.ref), act: 'Pay' })),
    ...org.booked.filter((j) => ['FAILED_PICKUP', 'FAILED_DELIVERY'].includes(j.state)).map((j) => ({ title: `${j.ref}: ${STATE_LABELS[j.state].toLowerCase()}`, why: 'Operations is working on it.', to: href('business', 'job', j.ref), act: 'Open' })),
    ...org.booked.filter((j) => j.change?.state === 'pending').map((j) => ({ title: `${j.ref} has extra items to approve`, why: j.change!.reason, to: href('business', 'job', j.ref), act: 'Decide' })),
    ...org.fleet.flatMap((v) => ([['MOT', v.motExpiresOn], ['Insurance', v.insuranceExpiresOn]] as const).filter(([, d]) => d < soon).map(([k, d]) => ({ title: `${v.registration}: ${k} ${d < today ? 'has run out' : 'runs out soon'}`, why: fmtDate(d), to: href('business', 'fleet'), act: 'See fleet' }))),
  ];
  const upcoming = [...live.map((j) => ({ ...j, mine: true })), ...org.operated.filter((j) => !DONE.includes(j.state)).map((j) => ({ ...j, mine: false }))].sort((a, b) => a.collectionAt.localeCompare(b.collectionAt)).slice(0, 8);
  const can = org.permissions.includes('book');
  const moving = live.length + org.operated.filter((j) => !DONE.includes(j.state)).length;
  return (
    <div className="page">
      <header className="page-head"><div><h1>{org.business.name}</h1><p>{moving ? `${moving} job${moving === 1 ? '' : 's'} in progress` : 'Nothing on the move'}{org.business.operates && org.payable ? <>, <Money pence={org.payable} /> to be paid to you</> : null}</p></div>
        {can ? <div className="btn-row"><LinkButton kind="plain" icon="upload" href={href('business', 'jobs', 'upload')}>Upload jobs</LinkButton><LinkButton kind="hot" icon="plus" href={href('business', 'book')}>New job</LinkButton></div> : null}</header>
      <div className="cols wide-left">
        <section className="panel"><h2>Next up</h2>
          {upcoming.length ? upcoming.map((j) => <a key={j.id} className="job-row" href={j.mine ? href('business', 'job', j.ref) : href('business', 'dispatch', j.ref)}><time className="slot num"><b>{fmtTime(j.collectionAt)}</b><small>{fmtWhen(j.collectionAt).split(',').slice(0, -1).join(',')}</small></time><span className="grow"><strong>{short(j.pickup)}{j.serviceId === 'task' ? '' : ` to ${short(j.dropoff)}`}</strong><small>{itemsText(j.items)}{j.details?.reference ? `, ${j.details.reference}` : ''}</small></span><span className="end">{j.mine ? <Status state={j.state} /> : <Carried state={j.state} />}<small>{j.mine ? 'You booked' : 'You’re carrying'}</small></span></a>)
            : <Empty art={<ServiceArt id="parcel" />} title="No jobs yet">{can ? 'Book one, or upload a whole day at once.' : null}</Empty>}
        </section>
        <section className="panel"><h2>Needs you</h2>{issues.length ? <ul className="simple">{issues.map((x, i) => <li key={i}><span className="grow"><strong>{x.title}</strong><small>{x.why}</small></span><LinkButton small kind="plain" href={x.to}>{x.act}</LinkButton></li>)}</ul> : <p className="all-clear"><Icon name="check" />All clear</p>}</section>
      </div>
    </div>
  );
};

const Repeat = ({ job, onClose }: { job: Job; onClose: () => void }) => {
  const client = useClient();
  const say = useToast();
  const [every, setEvery] = useState<1 | 7 | 14>(7);
  const [times, setTimes] = useState<2 | 4 | 8 | 12>(4);
  const [card, setCard] = useState<string>();
  const [rows, setRows] = useState<OperationResult<'previewRepeat'>>();
  const [key] = useState(newKey);
  const d = new Date(job.collectionAt);
  const hour = Number(d.toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
  const price = useAction(async () => setRows(await client.call('previewRepeat', { jobId: job.id, dates: Array.from({ length: times }, (_, i) => slotIso(londonDay((i + 1) * every), hour, d.getMinutes())) })));
  const book = useAction(async () => { const r = await client.call('bookBulk', { quoteIds: rows!.map((x) => x.quoteId), paymentMethodId: card!, idempotencyKey: key }); say(`${r.booked} jobs booked`); onClose(); });
  return <Sheet title={`Repeat ${job.ref}`} onClose={onClose}>
    <Choice label="How often?" value={every} onChange={(v) => { setEvery(v); setRows(undefined); }} options={[{ id: 1, label: 'Every day' }, { id: 7, label: 'Every week' }, { id: 14, label: 'Every two weeks' }]} />
    <Choice label="How many?" value={times} onChange={(v) => { setTimes(v); setRows(undefined); }} options={([2, 4, 8, 12] as const).map((id) => ({ id, label: String(id) }))} />
    {rows ? <><ul className="simple">{rows.map((r) => <li key={r.quoteId}><span className="grow">{fmtWhen(r.collectionAt)}</span><Money pence={r.total} /></li>)}</ul><CardChooser value={card} onChange={setCard} /><Button kind="hot" wide busy={book.busy} disabled={!card} onClick={() => void book.run()}>Book all for {formatGBP(rows.reduce((n, r) => n + r.total, 0))}</Button></> : <Button wide busy={price.busy} onClick={() => void price.run()}>See dates and prices</Button>}
    <ErrorNote error={price.error ?? book.error} /></Sheet>;
};

const Upload = () => {
  const client = useClient();
  const say = useToast();
  const [csv, setCsv] = useState('');
  const [rows, setRows] = useState<OperationResult<'previewBulk'>>();
  const [card, setCard] = useState<string>();
  const [key, setKey] = useState(newKey);
  const check = useAction(async (text: string) => { setKey(newKey()); setRows(await client.call('previewBulk', { csv: text })); });
  const good = rows?.filter((r) => r.quoteId) ?? [];
  const book = useAction(async () => { const r = await client.call('bookBulk', { quoteIds: good.map((x) => x.quoteId!), paymentMethodId: card!, idempotencyKey: key }); say(r.failed ? `${r.failed} of ${r.booked} payments failed` : `${r.booked} jobs booked`); go(href('business', 'jobs')); });
  const sample = `${CSV_TEMPLATE}SHOP-101,parcel,Hackney,Brixton,Box of candles,small,2,${londonDay(2)},09:30,Ring the shop bell\nSHOP-102,bulky_item,Stratford,Ealing,Armchair,large,1,${londonDay(2)},11:00,\nSHOP-103,parcel,Camden,Atlantis,Lamp,medium,1,${londonDay(2)},13:00,\n`;
  return (
    <div className="page"><header className="page-head"><a className="icon-btn" href={href('business', 'jobs')} aria-label="Back to jobs"><Icon name="back" /></a><div><h1>Upload jobs</h1><p>Up to 100 at a time. Nothing is booked until you’ve seen every price.</p></div></header>
      <div className="cols wide-left"><div className="panel">
        <div className="btn-row"><label className="btn btn-dark"><Icon name="upload" size={20} />Choose a CSV<input type="file" accept=".csv,text/csv" className="sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then((t) => { setCsv(t); void check.run(t); }); }} /></label><Button kind="plain" onClick={() => { setCsv(sample); setRows(undefined); }}>Fill in an example</Button></div>
        <div className="field"><label htmlFor="csv">Or paste rows</label><textarea id="csv" className="csv" rows={7} value={csv} spellCheck={false} onChange={(e) => { setCsv(e.target.value); setRows(undefined); }} placeholder={CSV_TEMPLATE} /></div>
        <Button busy={check.busy} disabled={!csv.trim()} onClick={() => void check.run(csv)}>Check and price</Button><ErrorNote error={check.error} />
      </div><div className="panel"><h2>Columns</h2><p className="cols-list">{CSV_COLUMNS.map((c) => <code key={c}>{c}</code>)}</p><p className="muted">Service is a name such as parcel or bulky_item. Size is envelope, small, medium, large or xl. Your reference stops the same order being booked twice.</p><CopyText text={CSV_COLUMNS.join(',')} label="Header row" /></div></div>
      {rows ? <section className="panel"><div className="head"><h2>{good.length} ready{rows.length - good.length ? `, ${rows.length - good.length} to fix` : ''}</h2></div>
        <Table caption="Checked rows" rows={rows} keyOf={(r) => String(r.line)} empty={null} columns={[{ head: 'Job', cell: (r) => <><strong>{r.reference || `Line ${r.line}`}</strong><small>{r.summary}</small></> }, { head: 'Check', cell: (r) => r.errors.length ? <span className="bad-text">{r.errors.join(' ')}</span> : <Tag tone="ok">Ready</Tag> }, { head: 'Price', end: true, cell: (r) => r.total ? <Money pence={r.total} /> : 'Not priced' }]} />
        {good.length ? <><CardChooser value={card} onChange={setCard} /><Button kind="hot" busy={book.busy} disabled={!card} onClick={() => void book.run()}>Book {good.length} for {formatGBP(good.reduce((n, r) => n + r.total!, 0))}</Button><ErrorNote error={book.error} /></> : null}</section> : null}
    </div>
  );
};

const Jobs = ({ org, arg }: P) => {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'live' | 'done' | 'all'>('live');
  const [again, setAgain] = useState<Job>();
  if (arg === 'upload') return <Upload />;
  const can = org.permissions.includes('book');
  const rows = org.booked.filter((j) => (tab === 'all' || (tab === 'done') === DONE.includes(j.state)) && `${j.ref} ${j.details?.reference ?? ''} ${j.pickup.label} ${j.dropoff.label} ${itemsText(j.items)}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="page"><header className="page-head"><h1>Jobs</h1>{can ? <div className="btn-row"><LinkButton kind="plain" icon="upload" href={href('business', 'jobs', 'upload')}>Upload jobs</LinkButton><LinkButton kind="hot" icon="plus" href={href('business', 'book')}>New job</LinkButton></div> : null}</header>
      <div className="filters"><div className="search"><Icon name="search" size={18} /><label htmlFor="jq" className="sr">Search jobs</label><input id="jq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job, reference or place" /></div><Choice hideLabel label="Show" value={tab} onChange={setTab} options={[{ id: 'live', label: 'In progress' }, { id: 'done', label: 'Finished' }, { id: 'all', label: 'All' }]} /></div>
      <Table caption="Jobs you booked" rows={rows} keyOf={(j) => j.id} onOpen={(j) => go(href('business', 'job', j.ref))} empty={<Empty art={<ServiceArt id="parcel" />} title={q ? `Nothing matches “${q}”` : 'No jobs here'} />} columns={[
        { head: 'Job', cell: (j) => <><strong>{j.ref}</strong><small>{j.details?.reference ?? itemsText(j.items)}</small></> }, { head: 'Trip', cell: (j) => `${short(j.pickup)} to ${short(j.dropoff)}` }, { head: 'Collection', cell: (j) => fmtWhen(j.collectionAt) }, { head: 'Status', cell: (j) => <Status state={j.state} /> }, { head: 'Total', end: true, cell: (j) => <Money pence={j.price.total} /> },
        ...(can ? [{ head: 'Repeat', end: true, cell: (j: Job) => j.requestId ? null : <span onClick={(e) => e.stopPropagation()}><IconButton icon="refresh" label={`Repeat ${j.ref}`} onClick={() => setAgain(j)} /></span> }] : []),
      ]} />
      {again ? <Repeat job={again} onClose={() => setAgain(undefined)} /> : null}
    </div>
  );
};

const Dispatch = ({ org, arg }: P) => {
  const client = useClient();
  const say = useToast();
  const [picked, setPicked] = useState(arg);
  const assign = useAction(async (jobId: string, driverId: string, name: string) => { await client.call('assignFleetDriver', { jobId, driverId }); say(`${name} has been told`); });
  const wait = org.operated.filter((j) => j.state === 'SEARCHING' || j.state === 'REASSIGNMENT_REQUIRED');
  const live = org.operated.filter((j) => !DONE.includes(j.state) && !wait.includes(j));
  const job = org.operated.find((j) => j.ref === picked) ?? wait[0] ?? live[0];
  const can = org.permissions.includes('dispatch');
  const load = (id: string) => live.filter((j) => j.driverId === id).length;
  if (!org.business.operates) return <div className="page"><Empty title="Dispatch is for businesses with their own drivers"><LinkButton href={href('business', 'settings')}>Turn it on in settings</LinkButton></Empty></div>;
  const item = (j: DriverJobView) => <button key={j.id} type="button" className={`d-item${job?.id === j.id ? ' on' : ''}`} onClick={() => setPicked(j.ref)}><span className="grow"><strong>{short(j.pickup)}{j.serviceId === 'task' ? '' : ` to ${short(j.dropoff)}`}</strong><small>{fmtWhen(j.collectionAt)}, {j.ref}</small></span><Carried state={j.state} /></button>;
  return (
    <div className="page"><header className="page-head"><h1>Dispatch</h1><LinkButton kind="plain" icon="tag" href={href('business', 'market')}>Find work</LinkButton></header>
      {org.operated.filter((j) => !DONE.includes(j.state)).length === 0 ? <Empty art={<Vehicle kind="luton_van" />} title="No jobs to dispatch">Jobs you win in the marketplace land here, ready for a driver.</Empty> : (
        <div className="dispatch"><div className="d-list"><h2>Needs a driver <span className="num">{wait.length}</span></h2>{wait.map(item)}{wait.length ? null : <p className="muted">Everything has a driver.</p>}<h2>Under way <span className="num">{live.length}</span></h2>{live.map(item)}</div>
          {job ? <div className="panel d-job"><div className="head"><h2>{job.ref}</h2><Carried state={job.state} /></div><LondonMap label={`Map for ${job.ref}`} selected={job.id} pins={[{ id: job.id, at: job.pickup, to: job.dropoff, kind: 'pickup', label: `Pickup, ${job.pickup.label}` }, { id: 'end', at: job.dropoff, kind: 'dropoff', label: `Drop-off, ${job.dropoff.label}` }, ...org.drivers.filter((d) => d.location).map((d): MapPin => ({ id: d.id, at: d.location!, kind: 'driver', label: d.name }))]} />
            <Rows rows={[['Collection', fmtWhen(job.collectionAt)], ['Load', job.items.length ? itemsText(job.items) : undefined], ['You earn', <Money key="m" pence={job.price.driverEarnings} />], ['Notes', job.details?.notes]]} />{job.price.loadM3 ? <LoadMeter vehicle={job.price.vehicle} m3={job.price.loadM3} kg={job.price.loadKg} /> : null}
            {wait.includes(job) ? <><h3>Choose a driver</h3>{org.drivers.length ? <ul className="simple">{[...org.drivers].sort((a, b) => load(a.id) - load(b.id)).map((d) => <li key={d.id}>{d.vehicle ? <span className="row-art"><Vehicle kind={d.vehicle.vehicleClass} /></span> : <Icon name="user" />}<span className="grow"><strong>{d.name}</strong><small>{d.vehicle ? vehicleOf(d.vehicle.vehicleClass).label : 'No vehicle yet'}, {load(d.id) ? `${load(d.id)} on now` : 'free'}</small></span>{can ? <Button small busy={assign.busy} disabled={d.status !== 'approved'} onClick={() => void assign.run(job.id, d.id, d.name)}>{d.status === 'approved' ? 'Assign' : 'Not verified'}</Button> : null}</li>)}</ul> : <Empty title="No drivers yet"><LinkButton href={href('business', 'team')}>Invite one</LinkButton></Empty>}<ErrorNote error={assign.error} /></> : <Rows rows={[['Driver', org.drivers.find((d) => d.id === job.driverId)?.name]]} />}
          </div> : null}</div>
      )}
    </div>
  );
};

const FleetMap = ({ org }: P) => {
  const [on, setOn] = useState<string>();
  const live = [...org.booked, ...org.operated].filter((j, i, all) => !DONE.includes(j.state) && all.findIndex((x) => x.id === j.id) === i);
  const pins: MapPin[] = [...live.flatMap((j): MapPin[] => [{ id: j.id, at: j.pickup, to: j.dropoff, kind: 'pickup', label: `${j.ref}, collect from ${j.pickup.label}` }, { id: `${j.id}-to`, at: j.dropoff, kind: 'dropoff', label: `${j.ref}, deliver to ${j.dropoff.label}` }]), ...org.sites.map((s): MapPin => ({ id: s.id, at: s.place, kind: 'site', label: s.name })), ...org.drivers.filter((d) => d.location).map((d): MapPin => ({ id: d.id, at: d.location!, kind: 'driver', label: `${d.name}, ${d.online ? 'online' : 'offline'}`, muted: !d.online }))];
  const job = live.find((j) => j.id === on?.replace(/-to$/, ''));
  const driver = org.drivers.find((d) => d.id === on);
  const site = org.sites.find((s) => s.id === on);
  return (
    <div className="page"><header className="page-head"><h1>Map</h1></header><div className="cols wide-left"><div className="panel map-panel"><LondonMap pins={pins} selected={job?.id ?? on} onSelect={setOn} label="Live jobs, drivers and sites" /><p className="legend"><span className="k pickup" />Pickup<span className="k dropoff" />Drop-off<span className="k driver" />Driver<span className="k site" />Storage</p></div>
      <div className="panel">{job ? <><div className="head"><h2>{job.ref}</h2><Status state={job.state} /></div><Rows rows={[['From', job.pickup.label], ['To', job.dropoff.label], ['Collection', fmtWhen(job.collectionAt)]]} /><LinkButton wide href={org.booked.some((b) => b.id === job.id) ? href('business', 'job', job.ref) : href('business', 'dispatch', job.ref)}>Open job</LinkButton></> : driver ? <><h2>{driver.name}</h2><Rows rows={[['Status', driver.online ? 'Online' : 'Offline'], ['Vehicle', driver.vehicle?.registration], ['Last seen', driver.location ? fmtWhen((driver.location as { at: string }).at) : undefined]]} /></> : site ? <><h2>{site.name}</h2><Rows rows={[['Where', site.place.label], ['In use', `${site.usedM3} of ${site.capacityM3} m³`]]} /></> : <><h2>On the map</h2><ul className="simple">{live.map((j) => <li key={j.id}><button type="button" className="tx" onClick={() => setOn(j.id)}><span className="grow"><strong>{j.ref}</strong><small>{short(j.pickup)} to {short(j.dropoff)}</small></span><Status state={j.state} /></button></li>)}</ul>{live.length ? null : <p className="muted">Live jobs show here. Choose a pin for details.</p>}</>}</div></div></div>
  );
};

const Drivers = ({ org }: P) => {
  const today = londonDay();
  return <div className="page"><header className="page-head"><h1>Drivers</h1><LinkButton icon="plus" href={href('business', 'team')}>Invite a driver</LinkButton></header>
    <Table caption="Your drivers" rows={org.drivers} keyOf={(d) => d.id} empty={<Empty title="No drivers yet">Invite people by the email on their Mooves driver account.</Empty>} columns={[{ head: 'Driver', cell: (d) => <strong>{d.name}</strong> }, { head: 'Checks', cell: (d) => { const old = d.documents.filter((x) => x.expiresOn && x.expiresOn < today); return old.length ? <Tag tone="bad">{title(old[0]!.kind)} expired</Tag> : <Tag tone={d.status === 'approved' ? 'ok' : 'warn'}>{d.status === 'approved' ? 'Verified' : title(d.status ?? 'not started')}</Tag>; } }, { head: 'Vehicle', cell: (d) => d.vehicle ? `${vehicleOf(d.vehicle.vehicleClass).label}, ${d.vehicle.registration}` : 'None yet' }, { head: 'Now', cell: (d) => d.online ? <Tag tone="live">Online</Tag> : <Tag>Offline</Tag> }, { head: 'Finished', end: true, cell: (d) => org.operated.filter((j) => j.driverId === d.id && j.state === 'CLOSED').length }]} /></div>;
};

const Fleet = ({ org }: P) => {
  const client = useClient();
  const [adding, setAdding] = useState(false);
  const [vehicleClass, setClass] = useState<VehicleClass>('small_van');
  const [registration, setReg] = useState('');
  const [mot, setMot] = useState('');
  const [ins, setIns] = useState('');
  const add = useAction(async () => { await client.call('addFleetVehicle', { vehicleClass, registration, motExpiresOn: mot, insuranceExpiresOn: ins }); setAdding(false); setReg(''); });
  const drop = useAction((id: string) => client.call('removeFleetVehicle', { id }));
  const [today, soon] = [londonDay(), londonDay(30)];
  const due = (d: string) => <Tag tone={d < today ? 'bad' : d < soon ? 'warn' : 'ok'}>{d < today ? 'Ran out ' : ''}{fmtDate(d)}</Tag>;
  const can = org.permissions.includes('dispatch');
  return <div className="page"><header className="page-head"><h1>Fleet</h1>{can ? <Button icon="plus" onClick={() => setAdding(true)}>Add vehicle</Button> : null}</header>
    {org.fleet.length ? <div className="garage">{org.fleet.map((v) => <article key={v.id} className="panel"><span className="v-art"><Vehicle kind={v.vehicleClass} /></span><div className="head"><span className="plate">{v.registration}</span>{can ? <IconButton icon="trash" label={`Remove ${v.registration}`} onClick={() => void drop.run(v.id)} /> : null}</div><Rows rows={[['Type', vehicleOf(v.vehicleClass).label], ['MOT', due(v.motExpiresOn)], ['Insurance', due(v.insuranceExpiresOn)]]} /></article>)}</div> : <Empty art={<Vehicle kind="luton_van" />} title="No vehicles yet">Add each one with its MOT and insurance dates, and we’ll warn you 30 days before they run out.</Empty>}
    {adding ? <Sheet title="Add a vehicle" onClose={() => setAdding(false)}><Select label="Type" value={vehicleClass} onChange={setClass} options={VEHICLES.map((v) => ({ id: v.id, label: v.label }))} /><TextField label="Registration" value={registration} onChange={(v) => setReg(v.toUpperCase())} /><TextField label="MOT runs out" type="date" value={mot} onChange={setMot} /><TextField label="Insurance runs out" type="date" value={ins} onChange={setIns} /><Button wide busy={add.busy} disabled={!registration || !mot || !ins} onClick={() => void add.run()}>Add vehicle</Button><ErrorNote error={add.error} /></Sheet> : null}</div>;
};

const Market = ({ org }: P) => <div className="page"><header className="page-head"><div><h1>Marketplace</h1><p>Open requests from customers. Win one and it goes to Dispatch.</p></div></header>{org.business.operates ? <Marketplace sites={org.sites} /> : <Empty title="Only businesses with vehicles or storage can price work"><LinkButton href={href('business', 'settings')}>Change this in settings</LinkButton></Empty>}</div>;

const Storage = ({ org }: P) => {
  const client = useClient();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [place, setPlace] = useState<Place>();
  const [capacity, setCapacity] = useState('');
  const add = useAction(async () => { await client.call('addStorageSite', { name, placeId: place!.id, capacityM3: Number(capacity) }); setAdding(false); setName(''); });
  return <div className="page"><header className="page-head"><h1>Storage</h1>{org.permissions.includes('settings') ? <Button icon="plus" onClick={() => setAdding(true)}>Add site</Button> : null}</header>
    {org.sites.length ? org.sites.map((s) => <section key={s.id} className="panel"><div className="head"><div><h2>{s.name}</h2><p className="muted">{s.place.label}</p></div><p className="num">{s.usedM3} of {s.capacityM3} m³</p></div><div className="meter" role="img" aria-label={`${Math.round((s.usedM3 / s.capacityM3) * 100)}% full`}><i style={{ width: `${Math.min(100, (s.usedM3 / s.capacityM3) * 100)}%` }} /></div><Table caption={`Items at ${s.name}`} rows={s.items} keyOf={(i) => i.id} empty={<p className="muted">Empty. Items check in here when a storage job is delivered.</p>} columns={[{ head: 'Item', cell: (i) => <strong>{i.quantity > 1 ? `${i.quantity} × ` : ''}{i.description}</strong> }, { head: 'Came in', cell: (i) => `${fmtDate(i.storedAt)}, ${i.jobRef}` }, { head: 'Status', cell: (i) => i.state === 'returning' ? <Tag tone="live">Going back</Tag> : <Tag tone="ok">Stored</Tag> }]} /></section>) : <Empty art={<ServiceArt id="storage" />} title="No storage sites">Add one to price storage requests and track what’s inside.</Empty>}
    {adding ? <Sheet title="Add a site" onClose={() => setAdding(false)}><TextField label="Name" value={name} onChange={setName} /><PlacePicker label="Where" value={place} onChange={setPlace} /><TextField label="Space in m³" type="number" inputMode="numeric" min={1} value={capacity} onChange={setCapacity} /><Button wide busy={add.busy} disabled={!place || !name || !(Number(capacity) > 0)} onClick={() => void add.run()}>Add site</Button><ErrorNote error={add.error} /></Sheet> : null}</div>;
};

const Analytics = ({ org }: P) => {
  const paid = org.booked.filter((j) => !['CUSTOMER_CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'].includes(j.state));
  const weeks = useMemo(() => Array.from({ length: 8 }, (_, k) => { const s = new Date(); s.setHours(0, 0, 0, 0); s.setDate(s.getDate() - ((s.getDay() + 6) % 7) - (7 - k) * 7); const e = new Date(s); e.setDate(e.getDate() + 7); return { label: s.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), value: paid.filter((j) => new Date(j.createdAt) >= s && new Date(j.createdAt) < e).reduce((n, j) => n + j.price.total, 0) }; }), [paid]);
  const done = paid.filter((j) => j.state === 'CLOSED').length;
  const total = paid.reduce((n, j) => n + j.price.total, 0);
  const lanes = Object.entries(paid.reduce<Record<string, { n: number; v: number }>>((m, j) => { const k = `${short(j.pickup)} to ${short(j.dropoff)}`; m[k] = { n: (m[k]?.n ?? 0) + 1, v: (m[k]?.v ?? 0) + j.price.total }; return m; }, {})).sort((a, b) => b[1].v - a[1].v).slice(0, 6);
  if (!paid.length) return <div className="page"><header className="page-head"><h1>Analytics</h1></header><Empty title="Nothing to count yet">Your spend by week and by route appears after your first paid job.</Empty></div>;
  return <div className="page"><header className="page-head"><h1>Analytics</h1></header><div className="cols"><section className="panel"><h2>Spend by week</h2><Bars data={weeks} label="Spend by week booked" /></section><section className="panel"><h2>In all</h2><Rows rows={[['Jobs paid for', paid.length], ['Finished', done], ['Total spend', <Money key="t" pence={total} />], ['Average job', <Money key="a" pence={Math.round(total / paid.length)} />], ['Average cost per km', <Money key="k" pence={Math.round(total / Math.max(1, paid.reduce((n, j) => n + j.route.distanceKm, 0)))} />]]} /><p className="muted">Counted from your job records, including VAT. Cancelled and unpaid jobs are left out.</p></section></div>
    <section className="panel"><h2>Routes you use most</h2><Table caption="Routes" rows={lanes} keyOf={([k]) => k} empty={null} columns={[{ head: 'Route', cell: ([k]) => <strong>{k}</strong> }, { head: 'Jobs', end: true, cell: ([, x]) => x.n }, { head: 'Spend', end: true, cell: ([, x]) => <Money pence={x.v} /> }]} /></section></div>;
};

const Billing = ({ org }: P) => {
  const paid = org.booked.filter((j) => !['CUSTOMER_CONFIRMED', 'PAYMENT_FAILED'].includes(j.state));
  const months = [...new Set(paid.map((j) => j.createdAt.slice(0, 7)))].sort().reverse();
  const [month, setMonth] = useState(months[0] ?? londonDay().slice(0, 7));
  const say = useToast();
  const rows = paid.filter((j) => j.createdAt.startsWith(month));
  const billable = rows.filter((j) => !['CANCELLED', 'REFUNDED'].includes(j.state));
  const name = (m: string) => new Date(`${m}-15`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const csv = () => ['job,reference,date,from,to,net,vat,total,status', ...rows.map((j) => [j.ref, j.details?.reference ?? '', j.createdAt.slice(0, 10), j.pickup.label, j.dropoff.label, (j.price.subtotal / 100).toFixed(2), (j.price.vat / 100).toFixed(2), (j.price.total / 100).toFixed(2), STATE_LABELS[j.state]].map((x) => `"${/^[=+@-]/.test(x) ? `'${x}` : x.replace(/"/g, '""')}"`).join(','))].join('\n');
  return <div className="page"><header className="page-head"><h1>Billing</h1></header><div className="cols wide-left"><section className="panel"><div className="head"><h2>Statement</h2>{months.length ? <Button small kind="plain" icon="copy" onClick={() => void navigator.clipboard?.writeText(csv()).then(() => say('Statement copied as CSV'), () => say('Copy did not work in this browser'))}>Copy as CSV</Button> : null}</div>
    {months.length ? <><Select label="Month" value={month} onChange={setMonth} options={months.map((id) => ({ id, label: name(id) }))} /><Rows rows={[['Net', <Money key="n" pence={billable.reduce((n, j) => n + j.price.subtotal, 0)} />], ['VAT', <Money key="v" pence={billable.reduce((n, j) => n + j.price.vat, 0)} />], ['Total', <Money key="t" pence={billable.reduce((n, j) => n + j.price.total, 0)} />]]} /><Table caption="Statement lines" rows={rows} keyOf={(j) => j.id} onOpen={(j) => go(href('business', 'job', j.ref))} empty={null} columns={[{ head: 'Job', cell: (j) => <><strong>{j.ref}</strong><small>{j.details?.reference}</small></> }, { head: 'Date', cell: (j) => fmtDate(j.createdAt) }, { head: 'Status', cell: (j) => <Status state={j.state} /> }, { head: 'Total', end: true, cell: (j) => <Money pence={j.price.total} /> }]} /></> : <p className="muted">Your monthly statement builds itself from paid jobs.</p>}
    <p className="muted">Sandbox statement. It isn’t a VAT invoice.</p></section><div>{org.business.operates ? <section className="panel dark-panel"><small>Owed to you for jobs carried</small><strong className="huge num"><Money pence={org.payable} /></strong><p>{org.payouts.length ? <>Last payout <Money pence={org.payouts.at(-1)!.amount} />, {fmtDate(org.payouts.at(-1)!.createdAt)}</> : 'Paid in the next payout run.'}</p></section> : null}<Cards /></div></div></div>;
};

const Integrations = ({ org }: P) => {
  const client = useClient();
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState<{ what: string; value: string }>();
  const key = useAction(async () => { const r = await client.call('createApiKey', { label }); setSecret({ what: `API key for ${label}`, value: r.secret }); setLabel(''); });
  const hook = useAction(async () => { const r = await client.call('addWebhook', { url }); setSecret({ what: 'Signing secret', value: r.secret }); setUrl(''); });
  const revoke = useAction((id: string) => client.call('revokeApiKey', { id }));
  const stop = useAction((id: string) => client.call('removeWebhook', { id }));
  if (!org.permissions.includes('settings')) return <div className="page"><Empty title="Ask an owner or manager">Integrations can book and pay, so only they can open this.</Empty></div>;
  const hooks = org.webhooks.filter((w) => !w.disabledAt);
  return <div className="page"><header className="page-head"><div><h1>Integrations</h1><p>Book from your shop or system, and hear back at every step.</p></div></header>
    <div className="cols"><section className="panel"><h2>API keys</h2>{org.apiKeys.length ? <ul className="simple">{org.apiKeys.map((k) => <li key={k.id}><span className="grow"><strong>{k.label}</strong><small>{k.prefix}…, {k.lastUsedAt ? `used ${fmtWhen(k.lastUsedAt)}` : 'never used'}</small></span>{k.revokedAt ? <Tag>Revoked</Tag> : <Button small kind="danger" onClick={() => void revoke.run(k.id)}>Revoke</Button>}</li>)}</ul> : null}<TextField label="Name a new key" value={label} onChange={setLabel} placeholder="Web shop" /><Button busy={key.busy} disabled={label.trim().length < 2} onClick={() => void key.run()}>Create key</Button><ErrorNote error={key.error ?? revoke.error} /></section>
      <section className="panel"><h2>Webhooks</h2>{hooks.length ? <ul className="simple">{hooks.map((w) => <li key={w.id}><span className="grow"><strong className="break">{w.url}</strong><small>Added {fmtDate(w.createdAt)}</small></span><IconButton icon="trash" label="Remove webhook" onClick={() => void stop.run(w.id)} /></li>)}</ul> : null}<TextField label="Send job updates to" type="url" value={url} onChange={setUrl} placeholder="https://shop.example/mooves" /><Button busy={hook.busy} disabled={!url.startsWith('https://')} onClick={() => void hook.run()}>Add webhook</Button><ErrorNote error={hook.error ?? stop.error} /></section></div>
    <section className="panel"><h2>Recent deliveries</h2><Table caption="Webhook deliveries" rows={org.deliveries} keyOf={(d) => d.id} empty={<p className="muted">Each job change queues a signed message here.</p>} columns={[{ head: 'Event', cell: (d) => <strong>{d.event}</strong> }, { head: 'When', cell: (d) => fmtWhen(d.createdAt) }, { head: 'Status', cell: (d) => <Tag tone={d.state === 'delivered' ? 'ok' : d.state === 'failed' ? 'bad' : 'warn'}>{title(d.state)}</Tag> }, { head: 'Tries', end: true, cell: (d) => d.attempts }]} />{client.mode === 'sandbox' ? <p className="muted">In this preview messages queue but aren’t sent. The Mooves server sends and retries them.</p> : null}</section>
    {secret ? <Sheet title={secret.what} onClose={() => setSecret(undefined)}><p>Copy it now. We only keep a fingerprint, so it can’t be shown again.</p><CopyText text={secret.value} label={secret.what} /><Button wide onClick={() => setSecret(undefined)}>I’ve saved it</Button></Sheet> : null}</div>;
};

const ROLE: Record<Exclude<TeamRole, 'owner'>, string> = { manager: 'Everything except removing the owner', dispatcher: 'Book jobs and assign drivers', finance: 'Statements and cards', driver: 'Does the jobs, in the driver app' };
const Team = ({ org }: P) => {
  const client = useClient();
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState('');
  const [teamRole, setRole] = useState<Exclude<TeamRole, 'owner'>>('dispatcher');
  const add = useAction(async () => { await client.call('inviteMember', { email, teamRole }); setAdding(false); setEmail(''); });
  const drop = useAction((id: string) => client.call('removeMember', { id }));
  const can = org.permissions.includes('team');
  return <div className="page"><header className="page-head"><h1>Team</h1>{can ? <Button icon="plus" onClick={() => setAdding(true)}>Invite</Button> : null}</header><ErrorNote error={drop.error} />
    <Table caption="Team" rows={org.members} keyOf={(m) => m.id} empty={null} columns={[{ head: 'Person', cell: (m) => <><strong>{m.name ?? m.email}</strong>{m.name ? <small>{m.email}</small> : null}</> }, { head: 'Role', cell: (m) => title(m.teamRole) }, { head: 'Status', cell: (m) => <Tag tone={m.state === 'active' ? 'ok' : 'warn'}>{m.state === 'active' ? 'Active' : 'Invited'}</Tag> }, { head: 'Remove', end: true, cell: (m) => can && m.teamRole !== 'owner' && m.id !== org.member.id ? <IconButton icon="trash" label={`Remove ${m.name ?? m.email}`} onClick={() => void drop.run(m.id)} /> : null }]} />
    {adding ? <Sheet title="Invite someone" onClose={() => setAdding(false)}><TextField label="Their email" type="email" value={email} onChange={setEmail} /><Choice label="What will they do?" value={teamRole} onChange={setRole} options={(Object.keys(ROLE) as (keyof typeof ROLE)[]).map((id) => ({ id, label: title(id), sub: ROLE[id] }))} /><Note>They join when they sign in with this email. We don’t send emails yet, so let them know yourself.</Note><Button wide busy={add.busy} disabled={!email.includes('@')} onClick={() => void add.run()}>Add to team</Button><ErrorNote error={add.error} /></Sheet> : null}</div>;
};
