import type { Role } from '@mooves/core';
import { useEffect, useState, type ReactNode } from 'react';
import type { SandboxClient } from './client';
import { SANDBOX_PERSONAS } from './client';
import { Notifications } from './help';
import { Icon, type IconName } from './icons';
import { go, href, type Route } from './route';
import { Avatar, Button, Choice, ErrorNote, IconButton, Mark, Sheet, TextField, useAction, useClient, useData, Wordmark } from './ui';

type Item = [screen: string, label: string, icon: IconName];
const NAV: Record<Role, Item[]> = {
  customer: [['home', 'Home', 'home'], ['activity', 'Activity', 'activity'], ['wallet', 'Payments', 'card'], ['profile', 'Profile', 'user'], ['help', 'Help', 'help']],
  driver: [['home', 'Home', 'home'], ['jobs', 'Jobs', 'list'], ['find', 'Find work', 'tag'], ['earnings', 'Earnings', 'chart'], ['profile', 'Profile', 'user'], ['help', 'Help', 'help']],
  business: [['home', 'Overview', 'home'], ['jobs', 'Jobs', 'activity'], ['dispatch', 'Dispatch', 'van'], ['map', 'Map', 'map'], ['drivers', 'Drivers', 'user'], ['fleet', 'Fleet', 'van'], ['market', 'Marketplace', 'tag'], ['storage', 'Storage', 'store'], ['analytics', 'Analytics', 'chart'], ['billing', 'Billing', 'card'], ['integrations', 'Integrations', 'plug'], ['team', 'Team', 'team'], ['settings', 'Settings', 'cog'], ['help', 'Help', 'help']],
  admin: [['home', 'Command', 'home'], ['jobs', 'Jobs', 'activity'], ['support', 'Support', 'chat'], ['compliance', 'Compliance', 'shield'], ['users', 'People', 'team'], ['market', 'Marketplace', 'tag'], ['finance', 'Finance', 'wallet'], ['pricing', 'Pricing', 'card'], ['services', 'Services', 'power'], ['analytics', 'Analytics', 'chart'], ['audit', 'Audit', 'book'], ['health', 'System health', 'plug']],
};
const DOCK: Record<Role, { left: string[]; right: string[]; mid?: [string, string, IconName] }> = {
  customer: { left: ['home', 'activity'], right: ['wallet', 'profile'], mid: ['book', 'New booking', 'plus'] },
  driver: { left: ['home', 'jobs'], right: ['earnings', 'profile'], mid: ['find', 'Find work', 'tag'] },
  business: { left: ['home', 'jobs'], right: ['dispatch'], mid: ['book', 'New job', 'plus'] },
  admin: { left: ['home', 'jobs'], right: ['support', 'compliance'] },
};
const NAME: Record<Role, string> = { customer: 'Customer', driver: 'Driver', business: 'Business', admin: 'Operations' };
const WHAT: Record<Role, string> = { customer: 'Sam books, tracks and pays', driver: 'Dee takes and completes jobs', business: 'Bea runs a delivery company', admin: 'The Mooves team keeps it all moving' };
const ROLES: Role[] = ['customer', 'driver', 'business', 'admin'];

/** Lets one person walk through every side of Mooves. Never rendered against a real server. */
export const PreviewBar = ({ role, join }: { role?: Role; join?: 'customer' | 'driver' | 'business' }) => {
  const client = useClient() as SandboxClient;
  const [open, setOpen] = useState<'switch' | 'new' | 'reset' | undefined>(join ? 'new' : undefined);
  const [kind, setKind] = useState<'customer' | 'driver' | 'business'>(join ?? 'customer');
  const [name, setName] = useState('');
  useEffect(() => { if (join) { setKind(join); setOpen('new'); } }, [join]);
  const shut = () => { setOpen(undefined); if (join) go('#welcome'); };
  const make = useAction(async () => { client.newAccount(kind, { name, email: `${name.trim().toLowerCase().replace(/[^a-z]+/g, '.')}.${Date.now().toString(36)}@sandbox.mooves` }); setOpen(undefined); setName(''); go(href(kind, 'home')); });
  return (
    <div className="preview-bar">
      <p><strong>Preview</strong><span>No real money</span></p>
      <nav aria-label="Switch side">{ROLES.map((r) => <a key={r} href={href(r, 'home')} aria-current={role === r ? 'page' : undefined}>{NAME[r]}</a>)}</nav>
      <button type="button" className="switcher" onClick={() => setOpen('switch')}><span className="phone-only">{role ? NAME[role] : 'Website'}</span><span className="wide-only">Options</span><Icon name="down" size={16} /></button>
      {open === 'switch' ? <Sheet title="See Mooves as" onClose={shut}><ul className="pick-list">{ROLES.map((r) => <li key={r}><a href={href(r, 'home')} onClick={() => setOpen(undefined)}><Avatar name={SANDBOX_PERSONAS[r].name} /><span><strong>{NAME[r]}</strong><small>{WHAT[r]}</small></span>{role === r ? <Icon name="check" /> : null}</a></li>)}<li><a href="#welcome" onClick={() => setOpen(undefined)}><Mark size={34} /><span><strong>Website</strong><small>What visitors see first</small></span></a></li></ul><div className="btn-row"><Button kind="plain" icon="plus" onClick={() => setOpen('new')}>Start a new account</Button><Button kind="quiet" onClick={() => setOpen('reset')}>Start over</Button></div><p className="muted">Everything stays in this browser. No money moves and nobody is contacted.</p></Sheet>
        : open === 'new' ? <Sheet title="Start a new account" onClose={shut}><p className="muted">Go through sign-up as a brand new person.</p><Choice label="I’m a" value={kind} onChange={setKind} options={[{ id: 'customer', label: 'Customer' }, { id: 'driver', label: 'Driver' }, { id: 'business', label: 'Business' }]} /><TextField label="Your name" value={name} onChange={setName} /><Button wide busy={make.busy} disabled={name.trim().length < 2} onClick={() => void make.run()}>Create account</Button><ErrorNote error={make.error} /></Sheet>
          : open === 'reset' ? <Sheet title="Start over?" onClose={shut}><p>This clears every sample job, account and payment in this browser.</p><div className="btn-row"><Button kind="danger" onClick={() => { client.reset(); setOpen(undefined); go('#welcome'); }}>Clear everything</Button><Button kind="plain" onClick={shut}>Keep it</Button></div></Sheet> : null}
    </div>
  );
};

export const Shell = ({ role, route, children }: { role: Role; route: Route; children: ReactNode }) => {
  const client = useClient();
  const [sheet, setSheet] = useState<'news' | 'more'>();
  const news = useData(() => client.call('listNotifications'), [role]);
  const unread = (news.data ?? []).some((n) => !n.readAt);
  const active = route.screen === 'job' ? (role === 'customer' ? 'activity' : 'jobs') : route.screen === 'request' ? 'activity' : route.screen;
  const items = NAV[role];
  const console = role === 'business' || role === 'admin';
  const focus = route.screen === 'book' || route.screen === 'job';
  const dock = DOCK[role];
  const link = (id: string) => { const [s, label, icon] = items.find((i) => i[0] === id)!; return <a key={s} href={href(role, s)} aria-current={active === s ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></a>; };
  const bell = <IconButton icon="bell" label={unread ? 'Updates, new' : 'Updates'} dot={unread} onClick={() => setSheet('news')} />;
  return (
    <div className={`app ${console ? 'has-rail' : 'has-top'}${focus ? ' focus' : ''}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      {console ? (
        <aside className="rail"><a className="brand" href={href(role, 'home')}><Mark size={28} /><Wordmark height={13} /></a><nav aria-label="Sections">{items.map(([s]) => link(s))}</nav><div className="rail-me"><Avatar name={client.session()!.user.name} /><span className="grow">{client.session()!.user.name}</span>{bell}</div></aside>
      ) : null}
      <header className="topbar"><a className="brand" href={href(role, 'home')}><Mark size={28} /><Wordmark height={13} /></a>{console ? null : <nav aria-label="Sections">{items.map(([s, l]) => <a key={s} href={href(role, s)} aria-current={active === s ? 'page' : undefined}>{l}</a>)}</nav>}{role === 'customer' ? <a className="btn btn-hot small top-new" href={href('customer', 'book')}><Icon name="plus" size={18} />New booking</a> : null}{bell}</header>
      <main id="main" tabIndex={-1}>{children}</main>
      {focus ? null : <nav className="dock" aria-label="Main">{dock.left.map(link)}{dock.mid ? <a className="mid" href={href(role, dock.mid[0])} aria-label={dock.mid[1]}><Icon name={dock.mid[2]} size={26} /></a> : null}{dock.right.map(link)}{console ? <button type="button" onClick={() => setSheet('more')}><Icon name="menu" /><span>More</span></button> : null}</nav>}
      {sheet === 'news' ? <Notifications onClose={() => setSheet(undefined)} /> : null}
      {sheet === 'more' ? <Sheet title="More" onClose={() => setSheet(undefined)}><ul className="more-grid">{items.filter(([s]) => !dock.left.includes(s) && !dock.right.includes(s)).map(([s, l, i]) => <li key={s}><a href={href(role, s)} onClick={() => setSheet(undefined)}><Icon name={i} />{l}</a></li>)}</ul></Sheet> : null}
    </div>
  );
};
