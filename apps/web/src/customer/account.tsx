import { useState } from 'react';
import { ServiceArt } from '../art/services';
import { newDraft } from '../draft';
import { Icon } from '../icons';
import { href } from '../route';
import { Button, Empty, ErrorNote, Field, fmtDate, fmtWhen, IconButton, itemsText, LinkButton, Loading, Money, Note, PlacePicker, Sheet, short, Status, Switch, TextField, useAction, useClient, useData, useToast } from '../ui';
import { CardChooser } from './book';
import { startBooking } from './home';
import type { Place } from '@mooves/core';

const DONE = ['CLOSED', 'CANCELLED', 'REFUNDED'];
export const Activity = () => {
  const client = useClient();
  const { data } = useData(() => client.call('listMyJobs'));
  const requests = useData(() => client.call('listMyRequests'));
  const stored = useData(() => client.call('listStoredItems'));
  const [tab, setTab] = useState<'now' | 'past'>('now');
  if (!data) return <Loading />;
  const now = data.filter((j) => !DONE.includes(j.state)).sort((a, b) => a.collectionAt.localeCompare(b.collectionAt));
  const past = data.filter((j) => DONE.includes(j.state));
  const open = (requests.data ?? []).filter((r) => r.request.state === 'open');
  const list = tab === 'now' ? now : past;
  const items = stored.data ?? [];
  const bringBack = () => {
    const first = items.filter((i) => i.state === 'stored');
    const site = first[0]!.site;
    const same = first.filter((i) => i.siteId === site.id);
    startBooking(newDraft('bulky_item', { pickup: site.place, items: same.map((i) => ({ description: i.description, size: i.size, quantity: i.quantity })), step: 1, retrieval: same.map((i) => i.id) }));
  };
  return (
    <div className="page">
      <header className="page-head"><h1>Activity</h1></header>
      <div className="tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'now'} onClick={() => setTab('now')}>In progress <span className="num">{now.length + open.length}</span></button><button type="button" role="tab" aria-selected={tab === 'past'} onClick={() => setTab('past')}>Past <span className="num">{past.length}</span></button></div>
      {tab === 'now' && open.map(({ request, offers }) => <a key={request.id} className="job-row" href={href('customer', 'request', request.ref)}><span className="row-art"><ServiceArt id={request.serviceId} /></span><span className="grow"><strong>{request.title}</strong><small>{fmtWhen(request.collectionAt)}</small></span><span className="end"><span className="status warn">{offers.length ? `${offers.length} offers` : 'Awaiting offers'}</span></span></a>)}
      {list.map((j) => (
        <a key={j.id} className="job-row" href={href('customer', 'job', j.ref)}><span className="row-art"><ServiceArt id={j.serviceId} /></span><span className="grow"><strong>{short(j.pickup)}{j.serviceId === 'task' ? '' : ` to ${short(j.dropoff)}`}</strong><small>{itemsText(j.items)}</small><small>{fmtWhen(j.collectionAt)}, {j.ref}</small></span><span className="end"><Status state={j.state} /><Money pence={j.price.total} /></span></a>
      ))}
      {list.length === 0 && !(tab === 'now' && open.length) ? <Empty art={<ServiceArt id="parcel" />} title={tab === 'now' ? 'Nothing on the move' : 'No past jobs yet'}>{tab === 'now' ? <LinkButton href={href('customer', 'book')}>Book something</LinkButton> : null}</Empty> : null}
      {items.length ? (
        <section className="panel"><div className="head"><h2>In storage</h2>{items.some((i) => i.state === 'stored') ? <Button small onClick={bringBack}>Bring it back</Button> : null}</div>
          <ul className="simple">{items.map((i) => <li key={i.id}><span className="grow"><strong>{i.quantity > 1 ? `${i.quantity} × ` : ''}{i.description}</strong><small>{i.site.name}, since {fmtDate(i.storedAt)}</small></span>{i.state === 'returning' ? <span className="status live">Coming back</span> : <span className="status ok">Stored</span>}</li>)}</ul>
        </section>
      ) : null}
    </div>
  );
};

export const Cards = () => {
  const client = useClient();
  const cards = useData(() => client.call('listPaymentMethods'));
  const main = useAction((id: string) => client.call('makeDefaultPaymentMethod', { id }));
  const drop = useAction((id: string) => client.call('removePaymentMethod', { id }));
  const [picked, setPicked] = useState<string>();
  return (
    <section className="panel"><h2>Cards</h2>
      {cards.data?.length ? <ul className="simple">{cards.data.map((c) => <li key={c.id}><Icon name="card" /><span className="grow"><strong>{c.brand} ending {c.last4}</strong><small>{c.isDefault ? 'Used first' : 'Saved'}</small></span>{c.isDefault ? null : <Button small kind="plain" onClick={() => void main.run(c.id)}>Use first</Button>}<IconButton icon="trash" label={`Remove card ending ${c.last4}`} onClick={() => void drop.run(c.id)} /></li>)}</ul> : <CardChooser value={picked} onChange={setPicked} />}
      <Note icon="shield">This preview only accepts test cards. We keep a token and the last four digits, never the card number.</Note><ErrorNote error={main.error ?? drop.error} />
    </section>
  );
};
export const Wallet = () => {
  const client = useClient();
  const tx = useData(() => client.call('listTransactions'));
  const held = (tx.data ?? []).filter((t) => t.state === 'authorised').reduce((n, t) => n + t.amount, 0);
  const LABEL = { authorised: 'Held', captured: 'Paid', voided: 'Released', refunded: 'Refunded', partially_refunded: 'Part refunded', failed: 'Declined' } as const;
  return (
    <div className="page"><header className="page-head"><h1>Payments</h1></header>
      <div className="cols"><div>
        {held ? <div className="panel dark-panel"><small>Held for jobs in progress</small><strong className="huge num"><Money pence={held} /></strong><p>We take it only when a job is delivered. If you cancel in time it is released.</p></div> : null}
        <Cards /></div>
        <section className="panel"><h2>Transactions</h2>
          {tx.data?.length ? <ul className="simple">{tx.data.map((t) => <li key={t.id}><a href={href('customer', 'job', t.ref)} className="tx"><span className="row-art small"><ServiceArt id={t.serviceId} /></span><span className="grow"><strong>{t.ref}</strong><small>{fmtDate(t.at)}, {t.method}</small></span><span className="end"><Money pence={t.amount} /><small>{LABEL[t.state]}{t.refunded && t.state === 'partially_refunded' ? <> <Money pence={t.refunded} /></> : null}</small></span></a></li>)}</ul> : <p className="muted">Payments and refunds appear here after your first booking.</p>}
        </section></div>
    </div>
  );
};

export const Appearance = () => {
  const [v, setV] = useState(() => { try { return localStorage.getItem('mooves.look') ?? 'standard'; } catch { return 'standard'; } });
  return <Field label="Appearance">{(id) => <select id={id} value={v} onChange={(e) => { setV(e.target.value); try { localStorage.setItem('mooves.look', e.target.value); } catch { /* applies for this visit only */ } window.dispatchEvent(new CustomEvent('mooves-look', { detail: e.target.value })); }}><option value="standard">Standard</option><option value="light">Light</option><option value="dark">Dark</option><option value="auto">Match my device</option></select>}</Field>;
};

export const PersonalDetails = () => {
  const client = useClient();
  const say = useToast();
  const user = client.session()!.user;
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [jobUpdates, setJob] = useState(user.preferences?.jobUpdates ?? true);
  const [marketing, setMarketing] = useState(user.preferences?.marketing ?? false);
  const save = useAction(async () => { await client.call('updateProfile', { name, phone, jobUpdates, marketing }); say('Saved'); });
  return (
    <section className="panel"><h2>Your details</h2>
      <TextField label="Name" value={name} onChange={setName} autoComplete="name" /><TextField label="Phone" type="tel" value={phone} onChange={setPhone} autoComplete="tel" /><TextField label="Email" value={user.email} onChange={() => undefined} readOnly hint="Contact support to change your sign-in email" />
      <Switch label="Progress updates" hint="Driver set off, on the move. Anything you must act on is always sent." on={jobUpdates} onChange={setJob} /><Switch label="News and offers" on={marketing} onChange={setMarketing} />
      <Appearance /><Button busy={save.busy} onClick={() => void save.run()}>Save details</Button><ErrorNote error={save.error} />
    </section>
  );
};

export const CloseAccount = ({ onClosed }: { onClosed: () => void }) => {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const close = useAction(async () => { await client.call('closeAccount', { confirm: text as 'CLOSE' }); onClosed(); });
  return (
    <section className="panel"><h2>Close account</h2><p className="muted">Removes your saved addresses, cards and phone number. Receipts are kept because they are financial records.</p><Button kind="quiet" onClick={() => setOpen(true)}>Close my account</Button>
      {open ? <Sheet title="Close your account?" onClose={() => setOpen(false)}><p>This can’t be undone. You won’t be able to sign in or see past jobs.</p><TextField label="Type CLOSE to confirm" value={text} onChange={setText} autoComplete="off" /><Button kind="danger" busy={close.busy} disabled={text !== 'CLOSE'} onClick={() => void close.run()}>Close account</Button><ErrorNote error={close.error} /></Sheet> : null}
    </section>
  );
};

export const Profile = ({ onSignOut }: { onSignOut: () => void }) => {
  const client = useClient();
  const list = useData(() => client.call('listAddresses'));
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('Home');
  const [place, setPlace] = useState<Place>();
  const [floor, setFloor] = useState('0');
  const [lift, setLift] = useState(false);
  const save = useAction(async () => { await client.call('saveAddress', { label, placeId: place!.id, access: { floor: Number(floor) || 0, lift, parkingMetres: 10 } }); setAdding(false); setPlace(undefined); });
  const drop = useAction((id: string) => client.call('removeAddress', { id }));
  return (
    <div className="page"><header className="page-head"><h1>Profile</h1></header>
      <div className="cols"><div><PersonalDetails /></div><div>
        <section className="panel"><div className="head"><h2>Saved addresses</h2><Button small kind="plain" icon="plus" onClick={() => setAdding(true)}>Add</Button></div>
          {list.data?.length ? <ul className="simple">{list.data.map((a) => <li key={a.id}><Icon name="home" /><span className="grow"><strong>{a.label}</strong><small>{a.place.label}{a.access?.floor ? `, floor ${a.access.floor}${a.access.lift ? ' with lift' : ''}` : ''}</small></span><IconButton icon="trash" label={`Remove ${a.label}`} onClick={() => void drop.run(a.id)} /></li>)}</ul> : <p className="muted">Save home or work once, with its floor and lift, and we’ll fill it in.</p>}<ErrorNote error={drop.error} /></section>
        <section className="panel list-links"><a href={href('customer', 'help')}><Icon name="help" /><span className="grow">Help and support</span><Icon name="next" size={18} /></a><a href={href('customer', 'wallet')}><Icon name="card" /><span className="grow">Cards and receipts</span><Icon name="next" size={18} /></a><a href="#privacy"><Icon name="shield" /><span className="grow">Privacy</span><Icon name="next" size={18} /></a><button type="button" onClick={onSignOut}><Icon name="power" /><span className="grow">Sign out</span></button></section>
        <CloseAccount onClosed={onSignOut} />
      </div></div>
      {adding ? <Sheet title="Save an address" onClose={() => setAdding(false)}><TextField label="Name" value={label} onChange={setLabel} maxLength={40} /><PlacePicker label="Place" value={place} onChange={setPlace} /><TextField label="Floor" type="number" inputMode="numeric" min={0} max={40} value={floor} onChange={setFloor} hint="0 for ground" /><Switch label="There’s a lift" on={lift} onChange={setLift} /><Button wide busy={save.busy} disabled={!place || !label.trim()} onClick={() => void save.run()}>Save address</Button><ErrorNote error={save.error} /></Sheet> : null}
    </div>
  );
};
