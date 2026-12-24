import { FREE_CANCELLATION_STATES, SERVICE_WORKFLOWS, type Job, type JobState, type OperationResult } from '@mooves/core';
import { useEffect, useRef, useState } from 'react';
import { City } from '../art/city';
import { ServiceArt } from '../art/services';
import type { SandboxClient } from '../client';
import { newDraft } from '../draft';
import { Icon } from '../icons';
import { go, href } from '../route';
import { Avatar, Button, Choice, CopyText, Empty, ErrorNote, fmtDate, fmtTime, fmtWhen, IconButton, itemsText, LinkButton, Loading, minutesBetween, Money, newKey, Note, PhotoInput, PriceLines, Rating, RouteLine, Rows, Sheet, short, Stages, stateText, TextArea, Timeline, tripProgress, useAction, useClient, useData, useToast, vehicleOf } from '../ui';
import { CardChooser } from './book';
import { startBooking } from './home';

export type OwnerView = Extract<OperationResult<'getJob'>, { payment?: unknown }> & { job: Job };

const HEAD: Partial<Record<JobState, [string, string]>> = {
  CUSTOMER_CONFIRMED: ['Payment needed', 'Your booking is saved. Pay to send it to drivers.'],
  PAYMENT_FAILED: ['Your card was declined', 'Nothing was taken. Try another card to keep this booking.'],
  SEARCHING: ['Finding your driver', 'We only offer it to verified drivers with the right vehicle.'],
  OFFERED: ['Finding your driver', 'It’s with the nearest verified drivers now.'],
  ASSIGNED: ['Your driver is booked', 'You’ll see them on the map when they set off.'],
  DRIVER_EN_ROUTE: ['On the way to collect', 'Have your collection code ready.'],
  ARRIVED: ['Your driver is at the pickup', 'Give them the collection code once you’ve met.'],
  PICKED_UP: ['Collected', 'Checked in and about to leave.'],
  IN_TRANSIT: ['On the move', 'Your delivery code is below, ready for when they arrive.'],
  DESTINATION_ARRIVAL: ['Your driver has arrived', 'Check everything first, then give them the delivery code.'],
  CLOSED: ['Delivered', 'Paid, and your receipt is ready.'],
  CANCELLED: ['Cancelled', 'Any money we were holding has been released.'],
  FAILED_PICKUP: ['We couldn’t collect', 'Operations will offer a new time or cancel without charge.'],
  FAILED_DELIVERY: ['We couldn’t deliver', 'Your things are still with the driver. Operations is arranging another try.'],
  REASSIGNMENT_REQUIRED: ['Finding a new driver', 'Your driver had to pull out. Your price stays the same.'],
  DISPUTED: ['We’re looking into it', 'Support will reply in your conversation.'],
  REFUNDED: ['Refunded', 'The full amount is going back to your card.'],
};
const STAGE_STATES: JobState[][] = [['CUSTOMER_CONFIRMED', 'PAYMENT_FAILED', 'SEARCHING', 'OFFERED', 'REASSIGNMENT_REQUIRED'], ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'FAILED_PICKUP'], ['PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'FAILED_DELIVERY'], ['DELIVERED', 'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION', 'CLOSED', 'DISPUTED', 'REFUNDED']];

/** Lets one person watch the whole journey without switching apps. It runs the driver's real operations. */
export const PreviewDriver = ({ job }: { job: Job }) => {
  const client = useClient();
  const say = useToast();
  const { run, error, busy } = useAction(async () => say((client as SandboxClient).playDriver(job.id)));
  if (client.mode !== 'sandbox' || !['SEARCHING', 'OFFERED', 'ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL'].includes(job.state)) return null;
  return (
    <div className="preview-step"><span><strong>Preview</strong> Play the sample driver’s next step</span><Button small kind="plain" icon="play" busy={busy} onClick={() => void run()}>Next step</Button><ErrorNote error={error} /></div>
  );
};

export const Chat = ({ job, onClose }: { job: { id: string; ref: string }; onClose: () => void }) => {
  const client = useClient();
  const me = client.session()!.user.id;
  const { data } = useData(() => client.call('listMessages', { jobId: job.id }), [job.id]);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const send = useAction(async (body: string) => { await client.call('sendMessage', { jobId: job.id, body }); setText(''); });
  useEffect(() => { void end.current?.scrollIntoView({ block: 'nearest' }); }, [data?.length]);
  const quick = client.session()!.role === 'driver' ? ['I’m ten minutes away.', 'I’m outside.', 'Where should I park?'] : ['I’ll meet you outside.', 'Please ring the bell.', 'How long will you be?'];
  return (
    <Sheet title={`Messages, ${job.ref}`} onClose={onClose}>
      <div className="chat">
        {data?.length === 0 ? <p className="muted">Messages stay with this job, so support can see what was agreed.</p> : null}
        {data?.map((m) => <div key={m.id} className={`bubble${m.senderId === me ? ' me' : ''}`}><p>{m.body}</p><small>{m.senderId === me ? 'You' : m.senderName.split(' ')[0]}, {fmtTime(m.at)}</small></div>)}
        <div ref={end} />
      </div>
      <div className="chips">{quick.map((q) => <button key={q} type="button" onClick={() => void send.run(q)}>{q}</button>)}</div>
      <form className="chat-send" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send.run(text); }}>
        <label htmlFor="msg" className="sr">Message</label><input id="msg" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" maxLength={1000} autoComplete="off" />
        <Button type="submit" busy={send.busy} disabled={!text.trim()}>Send</Button>
      </form>
      <ErrorNote error={send.error} />
    </Sheet>
  );
};

const Pay = ({ job }: { job: Job }) => {
  const client = useClient();
  const [card, setCard] = useState<string>();
  const pay = useAction(() => client.call('authorisePayment', { jobId: job.id, paymentMethodId: card, idempotencyKey: newKey() }));
  return <div className="panel"><h2>Pay <Money pence={job.price.total} /></h2><CardChooser value={card} onChange={setCard} /><Button kind="hot" wide busy={pay.busy} disabled={!card} onClick={() => void pay.run()}>{job.requestId ? 'Pay now' : 'Pay and find a driver'}</Button><ErrorNote error={pay.error} /></div>;
};

const ChangeRequest = ({ job }: { job: Job }) => {
  const client = useClient();
  const [card, setCard] = useState<string>();
  const decide = useAction((approve: boolean) => client.call('decideChange', { jobId: job.id, approve, paymentMethodId: card }));
  if (job.change?.state !== 'pending') return null;
  return (
    <div className="panel hot-panel">
      <h2>Extra items at the pickup</h2>
      <p>Your driver found more than was booked: <strong>{itemsText(job.change.items)}</strong>. {job.change.reason}</p>
      <p className="change-price">{job.change.difference === 0 ? 'No extra charge' : <>Adds <Money pence={job.change.difference} />, new total <Money pence={job.change.price.total} /></>}</p>
      <p className="muted">Our rate card sets this price, not the driver. Nothing extra moves or is charged unless you approve.</p>
      <div className="btn-row"><Button kind="hot" busy={decide.busy} onClick={() => void decide.run(true)}>Approve</Button><Button kind="plain" busy={decide.busy} onClick={() => void decide.run(false)}>Just what I booked</Button></div>
      <ErrorNote error={decide.error} />{decide.error?.code === 'PAYMENT_FAILED' ? <CardChooser value={card} onChange={setCard} /> : null}
    </div>
  );
};

const Reschedule = ({ job, onClose }: { job: Job; onClose: () => void }) => {
  const client = useClient();
  const say = useToast();
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const [at, setAt] = useState(local(new Date(job.collectionAt)));
  const save = useAction(async () => { await client.call('rescheduleJob', { jobId: job.id, collectionAt: new Date(at).toISOString() }); say('Time changed'); onClose(); });
  return (
    <Sheet title="Change the time" onClose={onClose}>
      <div className="field"><label htmlFor="when">New collection time</label><input id="when" type="datetime-local" value={at} min={local(new Date())} onChange={(e) => setAt(e.target.value)} /></div>
      {job.driverId ? <Note icon="van">Your current driver agreed to the old time, so we’ll offer the job out again.</Note> : null}
      <Button wide busy={save.busy} disabled={!at} onClick={() => void save.run()}>Save new time</Button><ErrorNote error={save.error} />
    </Sheet>
  );
};

const Cancel = ({ job, onClose }: { job: Job; onClose: () => void }) => {
  const client = useClient();
  const [reason, setReason] = useState('');
  const go2 = useAction(async () => { await client.call('cancelJob', { jobId: job.id, reason }); onClose(); });
  return (
    <Sheet title="Cancel this job?" onClose={onClose}>
      <p>It’s free to cancel now. The <Money pence={job.price.total} /> we’re holding goes back to your card.</p>
      <Choice label="What changed?" value={reason} onChange={setReason} options={['My plans changed', 'I found another way', 'I booked the wrong thing', 'It’s taking too long'].map((id) => ({ id, label: id }))} />
      <div className="btn-row"><Button kind="danger" busy={go2.busy} disabled={!reason} onClick={() => void go2.run()}>Cancel job</Button><Button kind="plain" onClick={onClose}>Keep it</Button></div><ErrorNote error={go2.error} />
    </Sheet>
  );
};

const Problem = ({ job, onClose }: { job: Job; onClose: () => void }) => {
  const client = useClient();
  const [category, setCategory] = useState('');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const send = useAction(async () => {
    const t = await client.call('openTicket', { kind: job.state === 'CLOSED' ? 'dispute' : 'question', category, body, jobId: job.id, photos: photos.length ? photos : undefined });
    go(href(client.session()!.role, 'help', t.ref));
  });
  const options = job.state === 'CLOSED' ? ['Something is damaged', 'Something is missing', 'I was charged wrongly', 'The service was poor'] : ['Driver is late', 'Change an address', 'Cancel after set-off', 'Something else'];
  return (
    <Sheet title="Report a problem" onClose={onClose}>
      <Choice label="What went wrong?" value={category} onChange={setCategory} options={options.map((id) => ({ id, label: id }))} />
      <TextArea label="What happened?" value={body} onChange={setBody} maxLength={2000} />
      <PhotoInput label="Add a photo" photos={photos} onChange={setPhotos} />
      <Button wide busy={send.busy} disabled={!category || body.trim().length < 5} onClick={() => void send.run()}>Send to support</Button><ErrorNote error={send.error} />
    </Sheet>
  );
};

const Rate = ({ job, name }: { job: Job; name: string }) => {
  const client = useClient();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const send = useAction(() => client.call('reviewJob', { jobId: job.id, rating, comment }));
  if (job.review) return <div className="panel"><h2>You gave {name} {job.review.rating} out of 5</h2>{job.review.comment ? <p>{job.review.comment}</p> : null}</div>;
  return (
    <div className="panel"><h2>How was {name}?</h2>
      <div className="stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}><Icon name="star" size={32} fill={n <= rating} /></button>)}</div>
      {rating ? <><TextArea label="Anything to add? (optional)" value={comment} onChange={setComment} maxLength={500} /><Button busy={send.busy} onClick={() => void send.run()}>Send rating</Button></> : null}
      <ErrorNote error={send.error} />
    </div>
  );
};

export const Receipt = ({ view, onClose }: { view: OwnerView; onClose: () => void }) => {
  const { job, payment } = view;
  return (
    <Sheet title="Receipt" onClose={onClose}>
      <div className="receipt">
        <Rows rows={[['Job', job.ref], ['Date', fmtDate(payment?.createdAt ?? job.createdAt)], ['Trip', `${job.pickup.label} to ${job.dropoff.label}`], ['Items', itemsText(job.items)], ['Paid with', payment?.method], ['Status', payment ? { authorised: 'Held, not taken yet', captured: 'Paid', voided: 'Released', refunded: 'Refunded', partially_refunded: 'Part refunded', failed: 'Declined' }[payment.state] : 'Not paid']]} />
        <PriceLines price={job.price} />
        {payment?.refunded ? <Rows rows={[['Refunded', <Money key="r" pence={payment.refunded} />]]} /> : null}
        <p className="muted">{payment?.processorMode === 'sandbox' ? 'Sandbox receipt. No money moved and this is not a VAT invoice.' : ''}</p>
      </div>
    </Sheet>
  );
};

export const JobPage = ({ refId, listHref }: { refId: string; listHref: string }) => {
  const client = useClient();
  const role = client.session()!.role;
  const jobs = useData(() => client.call('listMyJobs'));
  const id = jobs.data?.find((j) => j.ref === refId)?.id;
  const { data } = useData(async () => (id ? ((await client.call('getJob', { jobId: id })) as OwnerView) : undefined), [id]);
  const [sheet, setSheet] = useState<'chat' | 'time' | 'cancel' | 'problem' | 'receipt'>();
  if (jobs.data && !id) return <div className="page"><Empty title={`${refId} isn’t on this account`}><LinkButton href={listHref}>See your jobs</LinkButton></Empty></div>;
  if (!data) return <Loading />;
  const { job, driver, events, payment } = data;
  const [title, sub] = HEAD[job.state] ?? [stateText(job.state), ''];
  const at = driver?.location;
  const progress = tripProgress(job, at);
  const eta = at && job.state === 'DRIVER_EN_ROUTE' ? minutesBetween(at, job.pickup) : at && job.state === 'IN_TRANSIT' ? minutesBetween(at, job.dropoff) : undefined;
  const stage = STAGE_STATES.findIndex((s) => s.includes(job.state));
  const done = stage === 3;
  const task = SERVICE_WORKFLOWS[job.serviceId].singleLocation;
  const code = ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED'].includes(job.state) ? { label: SERVICE_WORKFLOWS[job.serviceId].pickupVerification === 'seller_code' ? 'Seller’s handover code' : task ? 'Start code' : 'Collection code', value: job.pickupCode, hint: SERVICE_WORKFLOWS[job.serviceId].pickupVerification === 'seller_code' ? 'Send this to the seller. They read it to the driver at handover.' : 'Read it to the driver when you meet them.' }
    : ['PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL'].includes(job.state) ? { label: task ? 'Finish code' : 'Delivery code', value: job.deliveryCode, hint: 'Only share it once you’ve checked everything.' } : undefined;
  const canMove = FREE_CANCELLATION_STATES.includes(job.state) || job.state === 'ASSIGNED';

  return (
    <div className="job">
      <div className="job-map">
        <City seed={job.ref} progress={job.state === 'CANCELLED' ? undefined : progress} vehicle={driver?.vehicle?.vehicleClass ?? job.price.vehicle} label={`Illustrated trip from ${job.pickup.label} to ${job.dropoff.label}, ${Math.round(progress * 100)}% complete`} />
        <a className="icon-btn map-back" href={listHref} aria-label="Back to activity"><Icon name="back" /></a>
        {eta ? <span className="map-eta num">{eta} min</span> : null}
      </div>
      <div className="job-sheet">
        <header className="job-head"><div><h1>{title}</h1><p>{sub}</p></div><CopyText text={job.ref} label="Job number" /></header>
        {job.state === 'CANCELLED' ? null : <Stages at={stage} steps={['Booked', task ? 'Driver' : 'Collect', task ? 'Working' : 'Moving', 'Done']} />}
        <PreviewDriver job={job} />
        <ChangeRequest job={job} />
        {job.state === 'CUSTOMER_CONFIRMED' || job.state === 'PAYMENT_FAILED' ? <Pay job={job} /> : null}
        {code ? <div className={`code${['ARRIVED', 'DESTINATION_ARRIVAL'].includes(job.state) ? ' hot' : ''}`}><div><strong>{code.label}</strong><small>{code.hint}</small></div><output aria-label={`${code.label} ${code.value.split('').join(' ')}`}>{code.value.split('').map((c, i) => <b key={i}>{c}</b>)}</output></div> : null}

        <div className="job-cols">
          <div>
            {driver ? (
              <div className="driver-card"><Avatar name={driver.name} /><span className="grow"><strong>{driver.name}</strong><small><Rating value={driver.rating} /> {driver.completed ? `${driver.completed} job${driver.completed === 1 ? '' : 's'} done` : ''}</small></span>
                {driver.vehicle ? <span className="plate">{driver.vehicle.registration}</span> : null}
                {done ? null : <Button icon="chat" small onClick={() => setSheet('chat')}>Message</Button>}
              </div>
            ) : null}
            {task ? null : <div className="panel"><RouteLine from={short(job.pickup)} to={short(job.dropoff)} fromSub={job.pickup.area} toSub={job.dropoff.area} progress={progress} /></div>}
            {done && driver && (job.state === 'CLOSED') ? <Rate job={job} name={driver.name.split(' ')[0]!} /> : null}
            <div className="panel"><h2>Details</h2>
              <Rows rows={[['Collection', fmtWhen(job.collectionAt)], ['Items', itemsText(job.items)], ['Vehicle', task ? undefined : vehicleOf(job.price.vehicle).label], ['Trip', job.route.distanceKm ? `${job.route.distanceKm} km` : undefined], ['Reference', job.details?.reference], ['Notes', job.details?.notes], ['Seller', job.details?.seller ? `${job.details.seller.name}, ${job.details.seller.platform}` : undefined]]} />
              <button type="button" className="total-row" onClick={() => setSheet('receipt')}><span><strong className="num"><Money pence={job.price.total} /></strong><small>{payment?.state === 'authorised' ? 'Held until delivery' : payment?.state === 'captured' ? 'Paid' : payment?.state === 'voided' ? 'Released' : payment?.refunded ? 'Refunded' : 'Not paid yet'}</small></span><span>See receipt</span><Icon name="next" size={18} /></button>
            </div>
          </div>
          <div>
            {job.evidence.length ? (
              <div className="panel"><h2>Proof</h2><ul className="proof">{job.evidence.map((x) => <li key={x.id}>{x.photo ? <img src={x.photo} alt={x.note} /> : <Icon name="shield" size={18} />}<span><strong>{x.kind.replace(/_/g, ' ')}</strong><small>{x.note}, {fmtTime(x.capturedAt)}</small></span></li>)}</ul></div>
            ) : null}
            <div className="panel"><h2>So far</h2><Timeline events={events} /></div>
            <div className="actions">
              {canMove && job.state !== 'CUSTOMER_CONFIRMED' && job.state !== 'PAYMENT_FAILED' ? <button type="button" onClick={() => setSheet('time')}><Icon name="clock" />Change the time</button> : null}
              {canMove ? <button type="button" onClick={() => setSheet('cancel')}><Icon name="close" />Cancel, free for now</button> : null}
              {role === 'customer' && ['CLOSED', 'CANCELLED', 'REFUNDED'].includes(job.state) && !['task', 'freight', 'storage'].includes(job.serviceId) ? <button type="button" onClick={() => startBooking(newDraft(job.serviceId, { pickup: job.pickup, dropoff: job.serviceId === 'waste_removal' ? undefined : job.dropoff, items: job.items, asap: false }))}><Icon name="refresh" />Book this again</button> : null}
              {!['CANCELLED', 'DISPUTED', 'REFUNDED'].includes(job.state) ? <button type="button" onClick={() => setSheet('problem')}><Icon name="help" />{job.state === 'CLOSED' ? 'Report a problem' : 'Get help with this job'}</button> : <a href={href(role, 'help')}><Icon name="help" />Open your support conversations</a>}
            </div>
          </div>
        </div>
      </div>
      {sheet === 'chat' ? <Chat job={job} onClose={() => setSheet(undefined)} /> : sheet === 'time' ? <Reschedule job={job} onClose={() => setSheet(undefined)} /> : sheet === 'cancel' ? <Cancel job={job} onClose={() => setSheet(undefined)} /> : sheet === 'problem' ? <Problem job={job} onClose={() => setSheet(undefined)} /> : sheet === 'receipt' ? <Receipt view={data} onClose={() => setSheet(undefined)} /> : null}
    </div>
  );
};

export const RequestPage = ({ refId }: { refId: string }) => {
  const client = useClient();
  const say = useToast();
  const { data } = useData(() => client.call('listMyRequests'));
  const jobs = useData(() => client.call('listMyJobs'));
  const row = data?.find((r) => r.request.ref === refId);
  const accept = useAction(async (id: string) => { const job = await client.call('acceptProviderOffer', { id }); go(href('customer', 'job', job.ref)); });
  const withdraw = useAction(() => client.call('withdrawRequest', { id: row!.request.id }));
  const sample = useAction(async () => say((client as SandboxClient).playOffers(row!.request.id)));
  if (!data) return <Loading />;
  if (!row) return <div className="page"><Empty title="That request isn’t on this account"><LinkButton href={href('customer', 'activity')}>See your activity</LinkButton></Empty></div>;
  const { request: r, offers } = row;
  const job = jobs.data?.find((j) => j.id === r.jobId);
  return (
    <div className="page narrow">
      <header className="page-head"><a className="icon-btn" href={href('customer', 'activity')} aria-label="Back to activity"><Icon name="back" /></a><div><h1>{r.title}</h1><p>{r.ref}, {r.state === 'open' ? 'open for offers' : r.state === 'accepted' ? 'offer accepted' : 'withdrawn'}</p></div><span className="head-art"><ServiceArt id={r.serviceId} /></span></header>
      <div className="panel"><p>{r.description}</p><Rows rows={[['Where', r.dropoff ? `${r.pickup.label} to ${r.dropoff.label}` : r.pickup.label], ['When', fmtWhen(r.collectionAt)], ['Items', r.items.length ? itemsText(r.items) : undefined], ['Length', r.details?.taskHours ? `About ${r.details.taskHours} h` : r.details?.storageMonths ? `${r.details.storageMonths} month${r.details.storageMonths > 1 ? 's' : ''}` : undefined]]} /></div>
      {job ? <LinkButton wide href={href('customer', 'job', job.ref)}>Open {job.ref}</LinkButton> : null}
      {r.state === 'open' ? (
        <>
          <h2>{offers.length ? `${offers.length} offer${offers.length === 1 ? '' : 's'}` : 'No offers yet'}</h2>
          {offers.length === 0 ? <p className="muted">We’ll tell you when a verified provider sends a price.</p> : null}
          <ul className="offers">{offers.map((o, i) => (
            <li key={o.id} className="panel"><div className="driver-card flat"><Avatar name={o.providerName} /><span className="grow"><strong>{o.providerName}</strong><small>{o.providerKind === 'business' ? 'Company' : <Rating value={o.rating} />} {o.completed ? `${o.completed} job${o.completed === 1 ? '' : 's'} done` : ''}</small></span><strong className="offer-price num"><Money pence={o.amount} /></strong></div>
              {o.note ? <p>{o.note}</p> : null}<p className="muted">All in, with VAT and fees{i === 0 && offers.length > 1 ? '. Lowest price so far' : ''}.</p>
              <Button wide busy={accept.busy} onClick={() => void accept.run(o.id)}>Choose {o.providerName.split(' ')[0]}</Button></li>
          ))}</ul>
          {client.mode === 'sandbox' ? <div className="preview-step"><span><strong>Preview</strong> Ask the sample driver and company to price it</span><Button small kind="plain" icon="play" busy={sample.busy} onClick={() => void sample.run()}>Get sample offers</Button></div> : null}
          <Button kind="quiet" busy={withdraw.busy} onClick={() => void withdraw.run()}>Withdraw this request</Button>
        </>
      ) : null}
      <ErrorNote error={accept.error ?? withdraw.error ?? sample.error} />
    </div>
  );
};
