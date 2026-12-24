import { STATE_LABELS, type Job, type LedgerAccount, LEDGER_ACCOUNTS, type OperationResult, type Ticket } from '@mooves/core';
import { useState } from 'react';
import { ServiceArt } from './art/services';
import { Vehicle } from './art/vehicles';
import { Icon } from './icons';
import { go, href } from './route';
import { Table } from './table';
import { Button, Choice, Empty, ErrorNote, fmtDate, fmtTime, fmtWhen, itemsText, LinkButton, Loading, LondonMap, Money, Note, PriceLines, Rating, Rows, Sheet, short, Status, Switch, Tag, TextArea, TextField, Timeline, useAction, useClient, useData, useToast, vehicleOf, type MapPin } from './ui';

const LIVE = ['SEARCHING', 'OFFERED', 'ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'FAILED_PICKUP', 'FAILED_DELIVERY', 'REASSIGNMENT_REQUIRED'];
const title = (s: string) => s.replace(/[_.]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const pounds = (v: string) => Math.round(Number(v) * 100);

const Command = () => {
  const client = useClient();
  const { data: o } = useData(() => client.call('adminOverview'));
  const { data: list } = useData(() => client.call('adminAttention'));
  const { data: jobs } = useData(() => client.call('adminListJobs'));
  const { data: drivers } = useData(() => client.call('adminListDrivers'));
  const [on, setOn] = useState<string>();
  if (!o || !list || !jobs || !drivers) return <Loading />;
  const live = jobs.filter((j) => LIVE.includes(j.state));
  const pins: MapPin[] = [...live.flatMap((j): MapPin[] => [{ id: j.id, at: j.pickup, to: j.dropoff, kind: 'pickup', label: `${j.ref}, collect from ${j.pickup.label}` }, { id: `${j.id}-to`, at: j.dropoff, kind: 'dropoff', label: `${j.ref}, deliver to ${j.dropoff.label}` }]), ...drivers.filter((d) => d.profile.location && d.profile.status === 'approved').map((d): MapPin => ({ id: d.profile.id, at: d.profile.location!, kind: 'driver', label: d.user.name, muted: !d.profile.online }))];
  const job = live.find((j) => j.id === on?.replace(/-to$/, ''));
  const driver = drivers.find((d) => d.profile.id === on);
  return (
    <div className="page">
      <header className="page-head"><div><h1>{list.length ? `${list.length} thing${list.length === 1 ? '' : 's'} need${list.length === 1 ? 's' : ''} you` : 'All clear'}</h1><p>{o.live} live, {o.awaitingDriver} waiting for a driver, {o.driversOnline} driver{o.driversOnline === 1 ? '' : 's'} online</p></div></header>
      <div className="cols wide-right">
        <section className="attention">{list.length ? list.map((a) => <a key={a.id} className={`att ${a.level}`} href={a.jobId ? href('admin', 'jobs', jobs.find((j) => j.id === a.jobId)?.ref) : a.ticketId ? href('admin', 'support', a.ticketId) : href('admin', 'compliance', a.driverId)}><span className="att-dot" aria-label={a.level === 'now' ? 'Now' : 'Soon'} /><span className="grow"><strong>{a.title}</strong><small>{a.why}</small></span><Icon name="next" size={18} /></a>) : <p className="all-clear"><Icon name="check" />No late jobs, failed steps, open questions or papers to check.</p>}</section>
        <section className="panel map-panel"><LondonMap pins={pins} selected={job?.id ?? on} onSelect={setOn} label="Live jobs and drivers" />
          {job ? <div className="map-pick"><span className="grow"><strong>{job.ref}</strong><small>{short(job.pickup)} to {short(job.dropoff)}</small></span><Status state={job.state} exact /><LinkButton small href={href('admin', 'jobs', job.ref)}>Open</LinkButton></div> : driver ? <div className="map-pick"><span className="grow"><strong>{driver.user.name}</strong><small>{driver.profile.vehicle ? vehicleOf(driver.profile.vehicle.vehicleClass).label : ''}, {driver.profile.online ? 'online' : 'offline'}</small></span></div> : <p className="legend"><span className="k pickup" />Pickup<span className="k dropoff" />Drop-off<span className="k driver" />Driver</p>}</section>
      </div>
      <section className="ledger-line"><div><small>Taken from cards</small><strong className="num"><Money pence={o.grossCaptured} /></strong></div><div><small>Our commission</small><strong className="num"><Money pence={o.platformRevenue} /></strong></div><div><small>Owed to drivers</small><strong className="num"><Money pence={o.payable} /></strong></div><div><small>Jobs finished</small><strong className="num">{o.completed}</strong></div></section>
    </div>
  );
};

const REASON: Record<string, string> = { offline: 'Offline', too_far: 'Too far away', vehicle_too_small: 'Vehicle too small', no_location: 'No location', declined: 'Said no already', busy: 'Busy then' };
const JobDetail = ({ job }: { job: Job }) => {
  const client = useClient();
  const say = useToast();
  const { data } = useData(() => client.call('getJob', { jobId: job.id }), [job.id]);
  const { data: who } = useData(() => client.call('dispatchDiagnostics', { jobId: job.id }), [job.id]);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [sheet, setSheet] = useState<'refund' | 'retry' | 'cancel'>();
  const [pick, setPick] = useState<{ id: string; name: string }>();
  const assign = useAction(async () => { await client.call('adminAssign', { jobId: job.id, driverId: pick!.id, reason }); setPick(undefined); setReason(''); say('Driver assigned'); });
  const fix = useAction(async (action: 'retry' | 'cancel') => { await client.call('resolveException', { jobId: job.id, action, reason }); setSheet(undefined); setReason(''); });
  const refund = useAction(async () => { await client.call('refundJob', { jobId: job.id, amount: pounds(amount), reason }); setSheet(undefined); setReason(''); setAmount(''); });
  const payment = data && 'payment' in data ? data.payment : undefined;
  const failed = job.state === 'FAILED_PICKUP' || job.state === 'FAILED_DELIVERY';
  const canAssign = ['SEARCHING', 'OFFERED', 'REASSIGNMENT_REQUIRED', 'ASSIGNED', 'DRIVER_EN_ROUTE'].includes(job.state);
  return (
    <div className="page"><header className="page-head"><a className="icon-btn" href={href('admin', 'jobs')} aria-label="Back to jobs"><Icon name="back" /></a><div><h1>{job.ref}</h1><p>{job.pickup.label} to {job.dropoff.label}</p></div><Status state={job.state} exact /></header>
      {failed ? <div className="panel hot-panel"><h2>{STATE_LABELS[job.state]}</h2><p>{data?.events.at(-1)?.reason}</p><div className="btn-row"><Button onClick={() => setSheet('retry')}>{job.state === 'FAILED_PICKUP' ? 'Find another driver' : 'Send back out'}</Button>{job.state === 'FAILED_PICKUP' ? <Button kind="plain" onClick={() => setSheet('cancel')}>Cancel without charge</Button> : null}</div></div> : null}
      <div className="cols"><div>
        <section className="panel"><LondonMap label={job.ref} selected={job.id} pins={[{ id: job.id, at: job.pickup, to: job.dropoff, kind: 'pickup', label: job.pickup.label }, { id: 'to', at: job.dropoff, kind: 'dropoff', label: job.dropoff.label }]} /><Rows rows={[['Collection', fmtWhen(job.collectionAt)], ['Items', itemsText(job.items)], ['Vehicle', vehicleOf(job.price.vehicle).label], ['Driver', who?.find((d) => d.driverId === job.driverId)?.name], ['Rating', job.review ? <Rating key="r" value={job.review.rating} /> : undefined], ['Notes', job.details?.notes]]} /></section>
        {canAssign ? <section className="panel"><h2>Who can take it</h2><p className="muted">You can override distance and offline. You can’t override checks, licences or load limits.</p><ul className="simple">{who?.map((d) => { const hard = d.reasons.filter((r) => !['offline', 'too_far', 'no_location', 'declined'].includes(r)); return <li key={d.driverId}><span className="grow"><strong>{d.name}</strong><small>{d.driverId === job.driverId ? 'Has this job' : d.reasons.length ? d.reasons.map((r) => REASON[r] ?? title(r)).join(', ') : `Ready${d.distanceKm != null ? `, ${d.distanceKm} km away` : ''}`}</small></span>{d.driverId === job.driverId ? null : <Button small kind={hard.length ? 'plain' : 'dark'} disabled={hard.length > 0} onClick={() => setPick({ id: d.driverId, name: d.name })}>Assign</Button>}</li>; })}</ul></section> : null}
      </div><div>
        <section className="panel"><h2>Money</h2><PriceLines price={job.price} /><Rows rows={[['Driver gets', <Money key="d" pence={job.price.driverEarnings} />], ['Our fee', <Money key="f" pence={job.price.platformFee} />], ['Payment', payment ? title(payment.state) : 'None'], ['Refunded', payment?.refunded ? <Money key="r" pence={payment.refunded} /> : undefined], ['Rate card', job.price.rulesVersion ? `Version ${job.price.rulesVersion}` : undefined]]} />{payment && ['captured', 'partially_refunded'].includes(payment.state) ? <Button kind="plain" onClick={() => { setAmount(((payment.amount - payment.refunded) / 100).toFixed(2)); setSheet('refund'); }}>Refund</Button> : null}</section>
        {job.evidence.length ? <section className="panel"><h2>Proof</h2><ul className="proof">{job.evidence.map((x) => <li key={x.id}>{x.photo ? <img src={x.photo} alt={x.note} /> : <Icon name="shield" size={18} />}<span><strong>{title(x.kind)}</strong><small>{x.note}, {fmtTime(x.capturedAt)}</small></span></li>)}</ul></section> : null}
        <section className="panel"><h2>Every step</h2>{data ? <Timeline events={data.events} exact /> : null}</section>
      </div></div>
      {pick ? <Sheet title={`Give this to ${pick.name}?`} onClose={() => setPick(undefined)}><TextField label="Reason, for the record" value={reason} onChange={setReason} /><Button wide busy={assign.busy} disabled={reason.trim().length < 3} onClick={() => void assign.run()}>Assign {pick.name}</Button><ErrorNote error={assign.error} /></Sheet> : null}
      {sheet ? <Sheet title={sheet === 'refund' ? 'Refund' : sheet === 'retry' ? 'Try again' : 'Cancel this job'} onClose={() => setSheet(undefined)}>{sheet === 'refund' ? <TextField label="Amount in pounds" type="number" inputMode="decimal" value={amount} onChange={setAmount} /> : null}<TextField label="Reason, for the record" value={reason} onChange={setReason} />{sheet === 'refund' ? <Button kind="danger" wide busy={refund.busy} disabled={!(Number(amount) > 0) || reason.trim().length < 3} onClick={() => void refund.run()}>Refund £{amount || '0'}</Button> : <Button wide kind={sheet === 'cancel' ? 'danger' : 'dark'} busy={fix.busy} disabled={reason.trim().length < 3} onClick={() => void fix.run(sheet)}>{sheet === 'cancel' ? 'Cancel job' : 'Try again'}</Button>}<ErrorNote error={refund.error ?? fix.error} /></Sheet> : null}
    </div>
  );
};

const Jobs = ({ arg }: { arg?: string }) => {
  const client = useClient();
  const { data } = useData(() => client.call('adminListJobs'));
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'live' | 'trouble' | 'all'>('all');
  if (!data) return <Loading />;
  const job = arg ? data.find((j) => j.ref === arg) : undefined;
  if (job) return <JobDetail job={job} />;
  const rows = data.filter((j) => (tab === 'all' || (tab === 'live' ? LIVE.includes(j.state) : ['FAILED_PICKUP', 'FAILED_DELIVERY', 'DISPUTED', 'PAYMENT_FAILED', 'REASSIGNMENT_REQUIRED'].includes(j.state))) && `${j.ref} ${j.pickup.label} ${j.dropoff.label} ${itemsText(j.items)} ${STATE_LABELS[j.state]}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <div className="page"><header className="page-head"><h1>Jobs</h1></header><div className="filters"><div className="search"><Icon name="search" size={18} /><label htmlFor="oq" className="sr">Search jobs</label><input id="oq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job, place, item or status" /></div><Choice hideLabel label="Show" value={tab} onChange={setTab} options={[{ id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'trouble', label: 'Trouble' }]} /></div>
    <Table caption="All jobs" rows={rows} keyOf={(j) => j.id} onOpen={(j) => go(href('admin', 'jobs', j.ref))} empty={<Empty art={<ServiceArt id="parcel" />} title="No jobs match" />} columns={[{ head: 'Job', cell: (j) => <><strong>{j.ref}</strong><small>{itemsText(j.items)}</small></> }, { head: 'Trip', cell: (j) => `${short(j.pickup)} to ${short(j.dropoff)}` }, { head: 'Collection', cell: (j) => fmtWhen(j.collectionAt) }, { head: 'Status', cell: (j) => <Status state={j.state} exact /> }, { head: 'Total', end: true, cell: (j) => <Money pence={j.price.total} /> }]} /></div>;
};

const Users = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminListUsers'));
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<OperationResult<'adminListUsers'>[number]>();
  const [reason, setReason] = useState('');
  const set = useAction(async () => { await client.call('setUserStatus', { userId: pick!.id, status: pick!.status === 'active' ? 'suspended' : 'active', reason }); setPick(undefined); setReason(''); });
  if (!data) return <Loading />;
  const me = client.session()!.user.id;
  const rows = data.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <div className="page"><header className="page-head"><h1>People</h1></header><div className="filters"><div className="search"><Icon name="search" size={18} /><label htmlFor="uq" className="sr">Search people</label><input id="uq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" /></div></div>
    <Table caption="People" rows={rows} keyOf={(u) => u.id} empty={<Empty title="Nobody matches" />} columns={[{ head: 'Person', cell: (u) => <><strong>{u.name}</strong><small>{u.email}</small></> }, { head: 'Uses Mooves as', cell: (u) => u.roles.map((r) => (r === 'admin' ? 'Operations' : title(r))).join(', ') }, { head: 'Jobs', end: true, cell: (u) => u.jobs }, { head: 'Joined', cell: (u) => fmtDate(u.createdAt) }, { head: 'Status', cell: (u) => <Tag tone={u.status === 'active' ? 'ok' : u.status === 'suspended' ? 'bad' : 'muted'}>{title(u.status)}</Tag> }, { head: 'Access', end: true, cell: (u) => u.id === me || u.status === 'closed' ? null : <Button small kind="plain" onClick={() => setPick(u)}>{u.status === 'active' ? 'Pause' : 'Restore'}</Button> }]} />
    {pick ? <Sheet title={`${pick.status === 'active' ? 'Pause' : 'Restore'} ${pick.name}?`} onClose={() => setPick(undefined)}><p>{pick.status === 'active' ? 'They won’t be able to use Mooves until you restore them. Jobs already under way stay open.' : 'They get their access back straight away.'}</p><TextField label="Reason, for the record" value={reason} onChange={setReason} /><Button wide kind={pick.status === 'active' ? 'danger' : 'dark'} busy={set.busy} disabled={reason.trim().length < 3} onClick={() => void set.run()}>{pick.status === 'active' ? 'Pause access' : 'Restore access'}</Button><ErrorNote error={set.error} /></Sheet> : null}</div>;
};

const Compliance = ({ arg }: { arg?: string }) => {
  const client = useClient();
  const { data } = useData(() => client.call('adminListDrivers'));
  const [id, setId] = useState(arg);
  const [note, setNote] = useState('');
  const decide = useAction(async (driverId: string, decision: 'approved' | 'rejected') => { await client.call('reviewDriver', { driverId, decision, note: note.trim() || 'Documents checked' }); setNote(''); });
  if (!data) return <Loading />;
  const order = { pending_review: 0, approved: 1, rejected: 2, suspended: 3, onboarding: 4 };
  const rows = [...data].sort((a, b) => order[a.profile.status] - order[b.profile.status]);
  const d = rows.find((x) => x.profile.id === id) ?? rows[0];
  const today = new Date().toISOString().slice(0, 10);
  return <div className="page"><header className="page-head"><div><h1>Compliance</h1><p>Nobody gets an offer until a person has checked their papers.</p></div></header>
    <div className="dispatch"><div className="d-list">{rows.map((x) => <button key={x.profile.id} type="button" className={`d-item${d === x ? ' on' : ''}`} onClick={() => setId(x.profile.id)}><span className="grow"><strong>{x.user.name}</strong><small>{x.profile.vehicle ? vehicleOf(x.profile.vehicle.vehicleClass).label : 'No vehicle yet'}</small></span><Tag tone={x.profile.status === 'approved' ? 'ok' : x.profile.status === 'pending_review' ? 'warn' : x.profile.status === 'onboarding' ? 'muted' : 'bad'}>{title(x.profile.status)}</Tag></button>)}</div>
      {d ? <div className="panel d-job"><h2>{d.user.name}</h2>{d.profile.vehicle ? <div className="veh-card"><span className="v-art"><Vehicle kind={d.profile.vehicle.vehicleClass} /></span><div><strong>{vehicleOf(d.profile.vehicle.vehicleClass).label}</strong><br /><span className="plate">{d.profile.vehicle.registration}</span></div></div> : null}
        <Rows rows={[['Licence number', d.profile.licenceNumber], ['Waste registration', d.profile.wasteCarrierRegistration]]} />
        <ul className="simple">{d.profile.documents.map((x) => <li key={x.kind}><Icon name="shield" /><span className="grow"><strong>{title(x.kind)}</strong><small>{x.reference}</small></span>{x.expiresOn ? <Tag tone={x.expiresOn < today ? 'bad' : 'ok'}>{fmtDate(x.expiresOn)}</Tag> : <Tag>No end date</Tag>}</li>)}</ul>
        {d.profile.documents.length ? null : <p className="muted">Nothing sent yet.</p>}
        {d.profile.status === 'pending_review' ? <><Note icon="alert">The preview records file names only, so there is no document image to inspect yet.</Note><TextArea label="Note (the driver sees this if you turn them down)" value={note} onChange={setNote} /><div className="btn-row"><Button busy={decide.busy} onClick={() => void decide.run(d.profile.id, 'approved')}>Approve driver</Button><Button kind="danger" busy={decide.busy} disabled={note.trim().length < 3} onClick={() => void decide.run(d.profile.id, 'rejected')}>Turn down</Button></div><ErrorNote error={decide.error} /></> : d.profile.review ? <p className="muted">{title(d.profile.review.decision)} {fmtWhen(d.profile.review.at)}. {d.profile.review.note}</p> : null}</div> : null}</div></div>;
};

const Support = ({ arg }: { arg?: string }) => {
  const client = useClient();
  const { data } = useData(() => client.call('listTickets'));
  const [id, setId] = useState(arg);
  const [text, setText] = useState('');
  const [refund, setRefund] = useState('');
  const reply = useAction(async (t: Ticket) => { await client.call('replyTicket', { id: t.id, body: text }); setText(''); });
  const close = useAction(async (t: Ticket) => { await client.call('resolveTicket', { id: t.id, note: text, refund: refund ? pounds(refund) : 0 }); setText(''); setRefund(''); });
  if (!data) return <Loading />;
  const rank = { open: 0, answered: 1, resolved: 2 };
  const rows = [...data].sort((a, b) => rank[a.state] - rank[b.state] || b.updatedAt.localeCompare(a.updatedAt));
  const t = rows.find((x) => x.id === id) ?? rows[0];
  return <div className="page"><header className="page-head"><h1>Support</h1></header>{t ? <div className="dispatch"><div className="d-list">{rows.map((x) => <button key={x.id} type="button" className={`d-item${t === x ? ' on' : ''}`} onClick={() => setId(x.id)}><span className="grow"><strong>{x.category}</strong><small>{x.openedByName}, {fmtWhen(x.updatedAt)}</small></span><Tag tone={x.state === 'open' ? 'warn' : x.state === 'answered' ? 'live' : 'ok'}>{x.state === 'open' ? (x.kind === 'question' ? 'Waiting' : title(x.kind)) : title(x.state)}</Tag></button>)}</div>
    <div className="panel d-job"><div className="head"><div><h2>{t.category}</h2><p className="muted">{t.ref} from {t.openedByName}</p></div>{t.jobRef ? <LinkButton small kind="plain" href={href('admin', 'jobs', t.jobRef)}>{t.jobRef}</LinkButton> : null}</div>
      <div className="chat">{t.messages.map((m, i) => <div key={i} className={`bubble${m.staff ? ' me' : ''}`}><p>{m.body}</p><small>{m.by}, {fmtWhen(m.at)}</small></div>)}</div>{t.photos?.length ? <div className="photos">{t.photos.map((p, i) => <figure key={i}><img src={p} alt={`Photo ${i + 1}`} /></figure>)}</div> : null}
      {t.outcome ? <Note tone="ok" icon="check">{t.outcome.note}{t.outcome.refund ? <> Refunded <Money pence={t.outcome.refund} />.</> : null}</Note> : null}
      {t.state === 'resolved' ? null : <><TextArea label="Reply or outcome" value={text} onChange={setText} />{t.kind === 'dispute' ? <TextField label="Refund in pounds (optional)" type="number" inputMode="decimal" min={0} value={refund} onChange={setRefund} /> : null}<div className="btn-row"><Button busy={reply.busy} disabled={!text.trim()} onClick={() => void reply.run(t)}>Send reply</Button><Button kind="plain" busy={close.busy} disabled={text.trim().length < 3} onClick={() => void close.run(t)}>{Number(refund) > 0 ? `Refund £${refund} and resolve` : 'Resolve'}</Button></div><ErrorNote error={reply.error ?? close.error} /></>}</div></div> : <Empty title="No conversations">Questions, disputes and incidents arrive here.</Empty>}</div>;
};

const Payments = () => {
  const client = useClient();
  const say = useToast();
  const { data: l } = useData(() => client.call('ledger'));
  const { data: o } = useData(() => client.call('adminOverview'));
  const [ask, setAsk] = useState(false);
  const run = useAction(async () => { const r = await client.call('runPayouts'); setAsk(false); say(`${r.length} payout${r.length === 1 ? '' : 's'} recorded`); });
  if (!l || !o) return <Loading />;
  return <div className="page"><header className="page-head"><h1>Finance</h1><Button disabled={o.payable <= 0} onClick={() => setAsk(true)}>Pay drivers</Button></header>
    <div className="cols"><section className="panel"><div className="head"><h2>Where the money sits</h2><Tag tone={l.trialBalance.balanced ? 'ok' : 'bad'}>{l.trialBalance.balanced ? 'Balanced' : 'Not balanced'}</Tag></div><Rows rows={l.trialBalance.rows.map((r) => [LEDGER_ACCOUNTS[r.account as LedgerAccount].name, <Money key={r.account} pence={r.balance} />])} /></section>
      <section className="panel"><h2>Entries</h2><div className="entries">{l.entries.slice(0, 40).map((e) => <details key={e.id}><summary><span className="grow"><strong>{e.memo}</strong><small>{fmtWhen(e.createdAt)}</small></span><Money pence={e.lines.reduce((n, x) => n + x.debit, 0)} /></summary><table className="price"><tbody>{e.lines.map((x, i) => <tr key={i}><td>{LEDGER_ACCOUNTS[x.account].name}</td><td>{x.debit ? <>Debit <Money pence={x.debit} /></> : <>Credit <Money pence={x.credit} /></>}</td></tr>)}</tbody></table></details>)}{l.entries.length ? null : <p className="muted">The first delivered job posts the first entry.</p>}</div></section></div>
    {ask ? <Sheet title="Pay drivers and companies" onClose={() => setAsk(false)}><p>This records payouts of <Money pence={o.payable} /> and clears what’s owed. In the sandbox, no money moves.</p><Button wide kind="hot" busy={run.busy} onClick={() => void run.run()}>Record payouts</Button><ErrorNote error={run.error} /></Sheet> : null}</div>;
};

const Pricing = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminConfig'));
  return data ? <PricingForm key={data.versions.length} data={data} /> : <Loading />;
};
const PricingForm = ({ data }: { data: OperationResult<'adminConfig'> }) => {
  const client = useClient();
  const say = useToast();
  const r = data.card.rules;
  const live = data.services.filter((s) => s.mode === 'live');
  const [rules, setRules] = useState({ fee: String(r.platformFeeBasisPoints / 100), priority: String(r.priorityBasisPoints / 100), hours: String(r.outOfHoursBasisPoints / 100), stairs: (r.stairsPerFlightPerHelper / 100).toFixed(2), carry: (r.carryPer10m / 100).toFixed(2) });
  const [rates, setRates] = useState(() => Object.fromEntries(live.map((s) => [s.id, { baseFee: (s.baseFee / 100).toFixed(2), perKm: (s.perKm / 100).toFixed(2), labourPerMin: (s.labourPerMin / 100).toFixed(2) }])));
  const [note, setNote] = useState('');
  const publish = useAction(async () => { const v = await client.call('publishRateCard', { note, rules: { platformFeeBasisPoints: pounds(rules.fee), priorityBasisPoints: pounds(rules.priority), outOfHoursBasisPoints: pounds(rules.hours), stairsPerFlightPerHelper: pounds(rules.stairs), carryPer10m: pounds(rules.carry) }, services: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, { baseFee: pounds(v.baseFee), perKm: pounds(v.perKm), labourPerMin: pounds(v.labourPerMin) }])) }); say(`Version ${v.version} is live`); });
  const rule = (k: keyof typeof rules, label: string) => <TextField label={label} type="number" inputMode="decimal" min={0} step="0.01" value={rules[k]} onChange={(v) => setRules({ ...rules, [k]: v })} />;
  const cell = (id: string, k: 'baseFee' | 'perKm' | 'labourPerMin', label: string) => <input aria-label={label} type="number" inputMode="decimal" min={0} step="0.01" value={rates[id]![k]} onChange={(e) => setRates({ ...rates, [id]: { ...rates[id]!, [k]: e.target.value } })} />;
  return <div className="page"><header className="page-head"><div><h1>Pricing</h1><p>New prices apply to new quotes. Jobs already quoted keep theirs.</p></div></header>
    <Note tone="hot" icon="alert">These are working figures, not approved Mooves prices. The founder decides the real ones.</Note>
    <div className="cols wide-left"><section className="panel"><h2>Rates in pounds, before VAT</h2><Table caption="Service rates" rows={live} keyOf={(s) => s.id} empty={null} columns={[{ head: 'Service', cell: (s) => <strong>{s.name}</strong> }, { head: 'Start', cell: (s) => cell(s.id, 'baseFee', `${s.name} start`) }, { head: 'Per km', cell: (s) => cell(s.id, 'perKm', `${s.name} per km`) }, { head: 'Loading a minute', cell: (s) => cell(s.id, 'labourPerMin', `${s.name} loading per minute`) }]} />
      <div className="grid-2">{rule('fee', 'Our commission %')}{rule('priority', 'Send now adds %')}{rule('hours', 'Evenings and nights add %')}{rule('stairs', 'Each flight, per person £')}{rule('carry', 'Each extra 10 m of carrying £')}</div><TextField label="What changed and why" value={note} onChange={setNote} /><Button busy={publish.busy} disabled={note.trim().length < 3} onClick={() => void publish.run()}>Publish new version</Button><ErrorNote error={publish.error} /></section>
      <section className="panel"><h2>Versions</h2>{data.versions.length ? <ul className="simple">{data.versions.map((v) => <li key={v.id}><span className="grow"><strong>Version {v.version}</strong><small>{v.note}, {fmtWhen(v.createdAt)}</small></span></li>)}</ul> : <p className="muted">Still on the first rate card.</p>}</section></div></div>;
};

const Configuration = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminConfig'));
  const [pick, setPick] = useState<{ id: string; name: string; on: boolean }>();
  const [note, setNote] = useState('');
  const save = useAction(async () => { await client.call('setServiceEnabled', { serviceId: pick!.id, enabled: pick!.on, note }); setPick(undefined); setNote(''); });
  if (!data) return <Loading />;
  return <div className="page narrow"><header className="page-head"><div><h1>Services</h1><p>Paused services can’t be booked anywhere.</p></div></header><section className="panel">{data.services.map((s) => <div key={s.id} className="svc"><span className="row-art"><ServiceArt id={s.id} /></span><Switch label={s.name} hint={`${s.mode === 'live' ? 'Instant price' : 'Priced by offers'}${s.note ? `. ${s.note}` : ''}`} on={s.enabled} onChange={(on) => setPick({ id: s.id, name: s.name, on })} /></div>)}</section>
    {pick ? <Sheet title={`${pick.on ? 'Turn on' : 'Pause'} ${pick.name.toLowerCase()}?`} onClose={() => setPick(undefined)}><TextField label="Reason, for the record" value={note} onChange={setNote} /><Button wide busy={save.busy} disabled={note.trim().length < 3} onClick={() => void save.run()}>{pick.on ? 'Turn on' : 'Pause service'}</Button><ErrorNote error={save.error} /></Sheet> : null}</div>;
};

const Analytics = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminAnalytics'));
  if (!data) return <Loading />;
  const max = Math.max(1, ...data.byService.map((s) => s.jobs));
  const show = (m: (typeof data.metrics)[number]) => m.value === null ? 'Not enough jobs' : m.unit === 'share' ? `${Math.round(m.value * 100)}%` : m.unit === 'minutes' ? (m.value < 1 ? 'Under a minute' : `${Math.round(m.value)} min`) : m.value.toFixed(1);
  return <div className="page"><header className="page-head"><h1>Analytics</h1></header><div className="cols"><section className="panel"><h2>How we’re doing</h2><dl className="measures">{data.metrics.map((m) => <div key={m.label}><dt>{m.label}<small>{m.definition}</small></dt><dd className="num">{show(m)}</dd></div>)}</dl></section>
    <section className="panel"><h2>Paid jobs by service</h2>{data.byService.length ? <ul className="hbars">{data.byService.map((s) => <li key={s.id}><span>{s.name}</span><div><i style={{ width: `${(s.jobs / max) * 100}%` }} /></div><b className="num">{s.jobs}</b></li>)}</ul> : <p className="muted">No paid jobs yet.</p>}</section></div></div>;
};

const Audit = () => {
  const client = useClient();
  const { data } = useData(() => client.call('auditLog'));
  const { data: users } = useData(() => client.call('adminListUsers'));
  const [q, setQ] = useState('');
  if (!data) return <Loading />;
  const name = (id: string) => users?.find((u) => u.id === id)?.name ?? (id === 'system' ? 'Mooves' : id);
  const rows = data.filter((a) => `${a.action} ${a.target} ${name(a.actorId)} ${JSON.stringify(a.details ?? {})}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 200);
  return <div className="page"><header className="page-head"><div><h1>Audit</h1><p>Who did what, and why. It can’t be edited.</p></div></header><div className="filters"><div className="search"><Icon name="search" size={18} /><label htmlFor="aq" className="sr">Search the audit log</label><input id="aq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Person, action or reason" /></div></div>
    <Table caption="Audit log" rows={rows} keyOf={(a) => a.id} empty={<Empty title="Nothing matches" />} columns={[{ head: 'What', cell: (a) => <strong>{title(a.action)}</strong> }, { head: 'Who', cell: (a) => name(a.actorId) }, { head: 'When', cell: (a) => fmtWhen(a.at) }, { head: 'Detail', cell: (a) => <small>{String(a.details?.reason ?? a.details?.note ?? '') || a.target}</small> }]} /></div>;
};

const Health = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminHealth'));
  if (!data) return <Loading />;
  return <div className="page"><header className="page-head"><h1>System health</h1></header><div className="cols"><section className="panel"><h2>Checks</h2><ul className="simple">{data.checks.map((c) => <li key={c.name}><Icon name={c.ok ? 'check' : 'alert'} /><span className="grow"><strong>{c.name}</strong><small>{c.detail}</small></span><Tag tone={c.ok ? 'ok' : 'bad'}>{c.ok ? 'Fine' : 'Look at this'}</Tag></li>)}</ul></section>
    <section className="panel"><h2>Not connected yet</h2><ul className="simple">{data.notConnected.map((n) => <li key={n}><Icon name="plug" /><span className="grow">{n}</span></li>)}</ul><p className="muted">Payments are in {data.paymentsMode} mode.</p></section></div></div>;
};

const Market = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminListRequests'));
  if (!data) return <Loading />;
  return <div className="page"><header className="page-head"><div><h1>Marketplace</h1><p>Work that customers want priced, and how many offers it has.</p></div></header><Table caption="Requests" rows={data} keyOf={(r) => r.request.id} empty={<Empty art={<ServiceArt id="task" />} title="No requests yet" />} columns={[{ head: 'Request', cell: (r) => <><strong>{r.request.title}</strong><small>{r.request.ref}, {r.customerName}</small></> }, { head: 'Where', cell: (r) => `${short(r.request.pickup)}${r.request.dropoff ? ` to ${short(r.request.dropoff)}` : ''}` }, { head: 'When', cell: (r) => fmtWhen(r.request.collectionAt) }, { head: 'Status', cell: (r) => <Tag tone={r.request.state === 'open' ? 'live' : r.request.state === 'accepted' ? 'ok' : 'muted'}>{title(r.request.state)}</Tag> }, { head: 'Offers', end: true, cell: (r) => r.request.state === 'open' ? r.offers : null }]} /></div>;
};

const VIEWS: Record<string, (p: { arg?: string }) => React.ReactNode> = { home: Command, jobs: Jobs, users: Users, compliance: Compliance, support: Support, market: Market, finance: Payments, pricing: Pricing, services: Configuration, analytics: Analytics, audit: Audit, health: Health };
export const OpsSection = ({ screen, arg }: { screen: string; arg?: string }) => { const View = VIEWS[screen] ?? Command; return <View key={arg} arg={arg} />; };
