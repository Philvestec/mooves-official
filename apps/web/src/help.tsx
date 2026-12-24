import type { Role } from '@mooves/core';
import { useState } from 'react';
import { Icon } from './icons';
import { go, href } from './route';
import { Button, Choice, Empty, ErrorNote, fmtWhen, Loading, Money, Sheet, Tag, TextArea, useAction, useClient, useData } from './ui';

export const HELP: { q: string; a: string; for: Role[] }[] = [
  { q: 'When is my card charged?', a: 'We hold the full price when you book and take it only after delivery is confirmed with your code. If you cancel before the driver sets off, the hold is released.', for: ['customer', 'business'] },
  { q: 'Can the price go up on the day?', a: 'Only if you approve it. If the driver finds extra items, our rate card prices them and you see the new total in the app. Decline and only the booked items move.', for: ['customer', 'business'] },
  { q: 'What are the codes for?', a: 'The collection code proves the right driver has your things. The delivery code proves you’ve checked them. Never share either by phone or message.', for: ['customer', 'business'] },
  { q: 'How do I cancel or change the time?', a: 'Open the job and choose Change the time or Cancel. Both are free until the driver sets off. After that, message them or contact support.', for: ['customer', 'business'] },
  { q: 'Something arrived damaged. What do I do?', a: 'Open the job within 14 days, choose Report a problem and add photos. A person reviews the proof from both ends before deciding on a refund.', for: ['customer', 'business'] },
  { q: 'What can’t I send?', a: 'Weapons, illegal goods, fuel, gas, chemicals, asbestos, clinical waste, loose vehicle batteries and animals.', for: ['customer', 'business', 'driver'] },
  { q: 'Why do I get no offers?', a: 'Offers need you online, near the pickup, free at that time, in a big enough vehicle and with documents in date. Waste jobs also need a waste carrier registration.', for: ['driver'] },
  { q: 'There’s more to load than was booked', a: 'At the pickup, choose Extra items. Our rate card prices them and the customer decides. Don’t load extras or take cash before they approve.', for: ['driver'] },
  { q: 'When am I paid?', a: 'Your pay is added the moment a delivery is confirmed, and paid out in the next payout run. The offer always shows your pay after our fee.', for: ['driver'] },
  { q: 'How do I add drivers?', a: 'In Team, invite the email they use for their Mooves driver account. They still go through our document checks.', for: ['business'] },
];

export const HelpPage = ({ refId }: { refId?: string }) => {
  const client = useClient();
  const { role } = client.session()!;
  const { data } = useData(() => client.call('listTickets'));
  const [asking, setAsking] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const open = useAction(async () => { const t = await client.call('openTicket', { kind: 'question', category, body }); setAsking(false); setBody(''); go(href(role, 'help', t.ref)); });
  const send = useAction(async (id: string) => { await client.call('replyTicket', { id, body: reply }); setReply(''); });
  if (!data) return <Loading />;
  const t = refId ? data.find((x) => x.ref === refId) : undefined;
  if (t)
    return (
      <div className="page narrow"><header className="page-head"><a className="icon-btn" href={href(role, 'help')} aria-label="Back to help"><Icon name="back" /></a><div><h1>{t.category}</h1><p>{t.ref}{t.jobRef ? `, about ${t.jobRef}` : ''}</p></div><Tag tone={t.state === 'resolved' ? 'ok' : t.state === 'answered' ? 'live' : 'warn'}>{t.state === 'open' ? 'With support' : t.state === 'answered' ? 'Your turn' : 'Resolved'}</Tag></header>
        <div className="chat tall">{t.messages.map((m, i) => <div key={i} className={`bubble${m.staff ? '' : ' me'}`}><p>{m.body}</p><small>{m.staff ? m.by : 'You'}, {fmtWhen(m.at)}</small></div>)}{t.photos?.length ? <div className="photos">{t.photos.map((p, i) => <figure key={i}><img src={p} alt={`Your photo ${i + 1}`} /></figure>)}</div> : null}</div>
        {t.outcome ? <div className="panel"><h2>Outcome</h2><p>{t.outcome.note}</p>{t.outcome.refund ? <p>Refunded <Money pence={t.outcome.refund} /></p> : null}</div> : null}
        <TextArea label={t.state === 'resolved' ? 'Still not right? Reopen by replying' : 'Reply'} value={reply} onChange={setReply} /><Button busy={send.busy} disabled={!reply.trim()} onClick={() => void send.run(t.id)}>Send reply</Button><ErrorNote error={send.error} />
      </div>
    );
  const found = HELP.filter((h) => h.for.includes(role) && `${h.q} ${h.a}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="page"><header className="page-head"><h1>Help</h1></header>
      <div className="cols"><div>
        <div className="search"><Icon name="search" size={18} /><label htmlFor="hq" className="sr">Search help</label><input id="hq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help" /></div>
        <div className="faq">{found.map((h) => <details key={h.q}><summary>{h.q}</summary><p>{h.a}</p></details>)}{found.length ? null : <p className="muted">Nothing matches “{q}”. Ask us instead.</p>}</div>
      </div><div>
        <section className="panel"><div className="head"><h2>Your conversations</h2><Button small icon="chat" onClick={() => setAsking(true)}>Ask us</Button></div>
          {data.length ? <ul className="simple">{data.map((x) => <li key={x.id}><a className="tx" href={href(role, 'help', x.ref)}><span className="grow"><strong>{x.category}</strong><small>{x.ref}, {fmtWhen(x.updatedAt)}</small></span><Tag tone={x.state === 'resolved' ? 'ok' : x.state === 'answered' ? 'live' : 'warn'}>{x.state === 'open' ? 'With support' : x.state === 'answered' ? 'Replied' : 'Resolved'}</Tag></a></li>)}</ul> : <p className="muted">Questions and problems you raise are kept here.</p>}</section>
      </div></div>
      {asking ? <Sheet title="Ask support" onClose={() => setAsking(false)}><Choice label="What’s it about?" value={category} onChange={setCategory} options={['A booking', 'Payment', 'My account', 'Something else'].map((id) => ({ id, label: id }))} /><TextArea label="Your question" value={body} onChange={setBody} /><Button wide busy={open.busy} disabled={!category || body.trim().length < 5} onClick={() => void open.run()}>Send</Button><ErrorNote error={open.error} /></Sheet> : null}
    </div>
  );
};

export const Notifications = ({ onClose }: { onClose: () => void }) => {
  const client = useClient();
  const { role } = client.session()!;
  const { data } = useData(() => client.call('listNotifications'));
  const read = useAction(() => client.call('markNotificationsRead'));
  return (
    <Sheet title="Updates" onClose={() => { void read.run(); onClose(); }}>
      {data?.length ? <ul className="simple">{data.map((n) => { const inner = <><span className={`unread${n.readAt ? ' off' : ''}`} aria-hidden /><span className="grow"><strong>{n.title}</strong><small>{n.body}</small><small>{n.jobRef ? `${n.jobRef}, ` : ''}{fmtWhen(n.at)}</small></span></>; return <li key={n.id}>{n.jobRef && role !== 'admin' ? <a className="tx" href={href(role, role === 'driver' ? 'jobs' : 'job', role === 'driver' ? undefined : n.jobRef)} onClick={() => { void read.run(); onClose(); }}>{inner}</a> : <div className="tx">{inner}</div>}</li>; })}</ul> : <Empty title="Nothing new">Updates about your jobs land here.</Empty>}
    </Sheet>
  );
};
