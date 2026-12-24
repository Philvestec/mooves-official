import {
  formatGBP, haversineKm, ITEM_SIZES, LONDON_BOUNDS, LONDON_GAZETTEER, ROAD_FACTOR, STATE_LABELS, URBAN_SPEED_KMH, VEHICLES,
  type ItemSize, type Job, type JobEvent, type JobState, type LatLng, type Place, type QuoteItem, type ServiceId, type VehicleClass,
} from '@mooves/core';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ServiceArt, SizeArt } from './art/services';
import { ClientError, type MoovesClient } from './client';
import { Icon, type IconName } from './icons';

export const ClientContext = createContext<MoovesClient | null>(null);
export const useClient = () => {
  const c = useContext(ClientContext);
  if (!c) throw new Error('ClientContext missing');
  return c;
};

// ---------- data ----------
/** Loads data and reloads whenever the platform reports a change. */
export function useData<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const client = useClient();
  const [state, setState] = useState<{ data?: T; error?: ClientError; loading: boolean }>({ loading: true });
  const loadRef = useRef(load);
  loadRef.current = load;
  const run = useCallback(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    loadRef.current()
      .then((data) => live && setState({ data, loading: false }))
      .catch((error: ClientError) => live && setState((s) => ({ data: s.data, error, loading: false })));
    return () => {
      live = false;
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(run, deps);
  useEffect(() => client.subscribe(run), [client, run]);
  return { ...state, reload: run };
}

/** Wraps a mutating call with busy and error state. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  const run = async (...args: A): Promise<R | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn(...args);
    } catch (e) {
      setError(e instanceof ClientError ? e : new ClientError('UNKNOWN', String((e as Error).message ?? e)));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error, clearError: () => setError(null) };
}

export const useNow = (everyMs = 1000) => {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
};

const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toast, setToast] = useState<{ id: number; text: string }>();
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  const say = useCallback((text: string) => setToast({ id: Date.now(), text }), []);
  // A message about one person's screen makes no sense after switching to another side of Mooves.
  useEffect(() => {
    let side = window.location.hash.slice(0, 3);
    const on = () => { const now = window.location.hash.slice(0, 3); if (now !== side) setToast(undefined); side = now; };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <ToastContext.Provider value={say}>
      {children}
      <div className="toast-area" role="status" aria-live="polite">
        {toast ? <div className="toast" key={toast.id}>{toast.text}</div> : null}
      </div>
    </ToastContext.Provider>
  );
};

// ---------- formatting ----------
export const Money = ({ pence }: { pence: number }) => <span className="num">{formatGBP(pence)}</span>;
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const fmtDay = (iso: string) => {
  const d = new Date(iso);
  const days = Math.round((new Date(d.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};
export const fmtWhen = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso)}`;
export const fmtDate = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const short = (p: Place) => p.label.split(',')[0]!;
export const newKey = () => `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
export const vehicleOf = (id: VehicleClass) => VEHICLES.find((v) => v.id === id)!;
export const itemsText = (items: QuoteItem[]) => {
  const first = items.slice(0, 2).map((i) => (i.quantity > 1 ? `${i.quantity} × ${i.description}` : i.description)).join(', ');
  return items.length > 2 ? `${first} and ${items.length - 2} more` : first;
};

// ---------- trip maths ----------
export const minutesBetween = (a: LatLng, b: LatLng) => Math.max(2, Math.round(((haversineKm(a, b) * ROAD_FACTOR) / URBAN_SPEED_KMH) * 60));
type Trip = Pick<Job, 'state' | 'pickup' | 'dropoff'>;
export const tripProgress = (job: Trip, at?: LatLng): number => {
  if (['DESTINATION_ARRIVAL', 'DELIVERED', 'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION', 'CLOSED', 'DISPUTED', 'REFUNDED', 'FAILED_DELIVERY'].includes(job.state)) return 1;
  if (job.state !== 'IN_TRANSIT' || !at) return 0;
  const total = haversineKm(job.pickup, job.dropoff);
  return total ? Math.min(0.96, Math.max(0.04, 1 - haversineKm(at, job.dropoff) / total)) : 0;
};

// ---------- brand ----------
export const Mark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size * 0.92} viewBox="312 220 962 868" role="img" aria-label="Mooves">
    <path fill="currentColor" d="M497 223C472 268 458 350 487 405L799 646 1126 395C1145 340 1140 275 1111 223C1180 265 1217 330 1217 420C1217 470 1203 505 1175 536C1230 555 1269 590 1269 614C1266 645 1205 643 1155 630V1083H1028V631L799 806 571 631V1083H444V627C380 645 318 645 316 614C318 580 370 545 428 530C405 505 392 470 392 410C392 320 440 262 497 223Z" />
  </svg>
);
export const Wordmark = ({ height = 16 }: { height?: number }) => (
  <svg height={height} width={height * 6.36} viewBox="520 1127 560 90" role="img" aria-label="Mooves" fill="none" stroke="currentColor" strokeWidth={16}>
    <path d="M529 1216V1144L565 1172 601 1144V1216" /><circle cx={662} cy={1172} r={36} /><circle cx={756} cy={1172} r={36} />
    <path d="M813 1128 850 1200 887 1128M984 1136H916Q904 1136 904 1148V1196Q904 1208 916 1208H984M904 1168H968M1071 1152Q1071 1136 1055 1136H1020Q1004 1136 1004 1154 1004 1172 1020 1172H1055Q1071 1172 1071 1190 1071 1208 1055 1208H1020Q1004 1208 1004 1188" />
  </svg>
);

// ---------- controls ----------
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'dark' | 'hot' | 'plain' | 'quiet' | 'danger'; busy?: boolean; icon?: IconName; wide?: boolean; small?: boolean };
export const Button = ({ kind = 'dark', busy, icon, wide, small, children, className, ...rest }: ButtonProps) => (
  <button type="button" {...rest} className={`btn btn-${kind}${wide ? ' wide' : ''}${small ? ' small' : ''} ${className ?? ''}`} disabled={rest.disabled || busy} aria-busy={busy || undefined}>
    {busy ? <span className="spinner" aria-hidden /> : icon ? <Icon name={icon} size={small ? 18 : 20} /> : null}
    {children}
  </button>
);
export const LinkButton = ({ kind = 'dark', icon, wide, small, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & Pick<ButtonProps, 'kind' | 'icon' | 'wide' | 'small'>) => (
  <a {...rest} className={`btn btn-${kind}${wide ? ' wide' : ''}${small ? ' small' : ''}`}>
    {icon ? <Icon name={icon} size={small ? 18 : 20} /> : null}
    {children}
  </a>
);
export const IconButton = ({ icon, label, dot, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; dot?: boolean }) => (
  <button type="button" {...rest} className={`icon-btn ${rest.className ?? ''}`} aria-label={label} title={label}>
    <Icon name={icon} />
    {dot ? <span className="dot" aria-hidden /> : null}
  </button>
);
export const ErrorNote = ({ error }: { error?: ClientError | null }) => (error ? <p className="note bad" role="alert"><Icon name="alert" size={18} /><span>{error.message}</span></p> : null);
export const Note = ({ tone = 'info', icon, children }: { tone?: 'info' | 'ok' | 'bad' | 'hot'; icon?: IconName; children: ReactNode }) => (
  <div className={`note ${tone}`}>{icon ? <Icon name={icon} size={18} /> : null}<div>{children}</div></div>
);
export const Field = ({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (id: string) => ReactNode }) => {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <small className="bad-text">{error}</small> : hint ? <small>{hint}</small> : null}
    </div>
  );
};
export const TextField = ({ label, hint, error, value, onChange, ...rest }: { label: string; hint?: string; error?: string; value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => (
  <Field label={label} hint={hint} error={error}>{(id) => <input id={id} {...rest} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>
);
export const TextArea = ({ label, hint, value, onChange, ...rest }: { label: string; hint?: string; value: string; onChange: (v: string) => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) => (
  <Field label={label} hint={hint}>{(id) => <textarea id={id} rows={3} {...rest} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>
);
export const Select = <T extends string>({ label, value, options, onChange, hint }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; hint?: string }) => (
  <Field label={label} hint={hint}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>}</Field>
);
export const Switch = ({ label, hint, on, onChange, extra }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; extra?: ReactNode }) => (
  <label className="switch-row">
    <span><strong>{label}</strong>{hint ? <small>{hint}</small> : null}</span>
    {extra}
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
  </label>
);
export const Stepper = ({ label, value, min = 0, max = 99, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (v: number) => void }) => (
  <div className="stepper" role="group" aria-label={label}>
    <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" size={16} /></button>
    <output className="num">{value}</output>
    <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={16} /></button>
  </div>
);
export const Choice = <T extends string | number>({ label, value, options, onChange, hideLabel }: { label: string; value: T | undefined; options: { id: T; label: string; sub?: string }[]; onChange: (v: T) => void; hideLabel?: boolean }) => {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLabel ? 'sr' : undefined}>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.id} className={value === o.id ? 'on' : ''}>
            <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
            <span>{o.label}</span>
            {o.sub ? <small>{o.sub}</small> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

/** Drag across to confirm steps that change the job. Enter, Space and screen reader activation work too. */
export const SlideToConfirm = ({ label, onConfirm, busy, disabled }: { label: string; onConfirm: () => void; busy?: boolean; disabled?: boolean }) => {
  const track = useRef<HTMLButtonElement>(null);
  const [x, setX] = useState(0);
  const start = useRef<number | null>(null);
  const span = () => (track.current ? track.current.clientWidth - 64 : 1);
  const move = (clientX: number) => start.current !== null && setX(Math.min(1, Math.max(0, (clientX - start.current) / span())));
  const end = () => {
    if (start.current === null) return;
    start.current = null;
    if (x > 0.82) {
      setX(1);
      onConfirm();
    }
    setX(0);
  };
  return (
    <button
      ref={track} type="button" className="slide" disabled={disabled || busy} aria-label={label} style={{ '--x': x } as CSSProperties} data-moving={start.current !== null || undefined}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = e.clientX; }}
      onPointerMove={(e) => move(e.clientX)} onPointerUp={end} onPointerCancel={() => { start.current = null; setX(0); }}
      onClick={(e) => { if (e.detail === 0) onConfirm(); }}
    >
      <span className="slide-fill" aria-hidden />
      <span className="slide-label">{busy ? 'One moment' : label}</span>
      <span className="slide-knob" aria-hidden>{busy ? <span className="spinner" /> : <><Icon name="next" size={20} /><Icon name="next" size={20} /></>}</span>
    </button>
  );
};

/** Bottom sheet on phones, centred dialog on larger screens. Focus and Escape come from <dialog>. */
export const Sheet = ({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={`sheet${wide ? ' wide' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-in">
        <header><h2>{title}</h2><IconButton icon="close" label="Close" onClick={onClose} /></header>
        {children}
      </div>
    </dialog>
  );
};

// ---------- display ----------
const TONE: Partial<Record<JobState, string>> = {
  CLOSED: 'ok', DELIVERED: 'ok', EVIDENCE_COMPLETE: 'ok', FINANCIAL_RECONCILIATION: 'ok', CANCELLED: 'muted', REFUNDED: 'muted', DRAFT: 'muted', QUOTED: 'muted',
  FAILED_PICKUP: 'bad', FAILED_DELIVERY: 'bad', DISPUTED: 'bad', PAYMENT_FAILED: 'bad', REASSIGNMENT_REQUIRED: 'warn', SEARCHING: 'warn', OFFERED: 'warn', CUSTOMER_CONFIRMED: 'warn',
};
/** Customers see plain progress; the internal name for “offered” would mean nothing to them. */
const FRIENDLY: Partial<Record<JobState, string>> = { OFFERED: 'Finding a driver', CUSTOMER_CONFIRMED: 'Payment needed', PAYMENT_FAILED: 'Payment failed' };
export const stateText = (s: JobState) => FRIENDLY[s] ?? STATE_LABELS[s];
export const Status = ({ state, exact }: { state: JobState; exact?: boolean }) => <span className={`status ${TONE[state] ?? 'live'}`}>{exact ? STATE_LABELS[state] : stateText(state)}</span>;
export const Tag = ({ tone = 'muted', children }: { tone?: 'ok' | 'bad' | 'warn' | 'live' | 'muted'; children: ReactNode }) => <span className={`status ${tone}`}>{children}</span>;

export const Rows = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="rows">{rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
);
export const Empty = ({ art, title, children }: { art?: ReactNode; title: string; children?: ReactNode }) => (
  <div className="empty">{art ? <div className="empty-art">{art}</div> : null}<h3>{title}</h3>{children ? <div>{children}</div> : null}</div>
);
export const Loading = () => <div className="loading" role="status"><span className="spinner" aria-hidden /><span className="sr">Loading</span></div>;
export const Avatar = ({ name }: { name: string }) => <span className="avatar" aria-hidden>{name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>;
export const Rating = ({ value }: { value: number | null | undefined }) => (value ? <span className="rating"><Icon name="star" size={14} fill /> <span className="num">{value.toFixed(1)}</span></span> : <span className="muted">New to Mooves</span>);

export const CopyText = ({ text, label }: { text: string; label: string }) => {
  const say = useToast();
  return (
    <button type="button" className="copy" onClick={() => void navigator.clipboard?.writeText(text).then(() => say(`${label} copied`), () => say(`Copy did not work. It is ${text}`))} aria-label={`Copy ${label.toLowerCase()} ${text}`}>
      <span>{text}</span><Icon name="copy" size={16} />
    </button>
  );
};

/** From, to, and how far along, on one line. */
export const RouteLine = ({ from, to, fromSub, toSub, progress }: { from: string; to: string; fromSub?: string; toSub?: string; progress: number }) => (
  <div className="routeline" style={{ '--p': progress } as CSSProperties}>
    <div className="ends"><span><strong>{from}</strong>{fromSub ? <small>{fromSub}</small> : null}</span><span><strong>{to}</strong>{toSub ? <small>{toSub}</small> : null}</span></div>
    <div className="track" role="progressbar" aria-label="Trip progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><i /><b /></div>
  </div>
);

export const Stages = ({ steps, at }: { steps: string[]; at: number }) => (
  <ol className="stages">{steps.map((s, i) => <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span>{s}</span></li>)}</ol>
);

/** A log reads as things that happened, not as states. */
const HAPPENED: Partial<Record<JobState, string>> = { CUSTOMER_CONFIRMED: 'Booked', PAYMENT_FAILED: 'Card declined', SEARCHING: 'Paid, looking for a driver', ASSIGNED: 'Driver booked', DRIVER_EN_ROUTE: 'Driver set off', ARRIVED: 'Driver arrived at pickup', PICKED_UP: 'Collected', IN_TRANSIT: 'On the move', DESTINATION_ARRIVAL: 'Driver arrived', DELIVERED: 'Delivered', CLOSED: 'Payment taken' };
export const Timeline = ({ events, exact }: { events: JobEvent[]; exact?: boolean }) => {
  const skip: JobState[] = exact ? [] : ['DRAFT', 'QUOTED', 'PAYMENT_AUTHORISED', 'OFFERED', 'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION'];
  return (
    <ol className="timeline">
      {events.filter((e) => !skip.includes(e.to)).map((e) => (
        <li key={e.id}><time>{fmtTime(e.at)}</time><div><strong>{exact ? STATE_LABELS[e.to] : HAPPENED[e.to] ?? stateText(e.to)}</strong>{exact ? <small>{e.actorRole}{e.reason ? `: ${e.reason}` : ''}</small> : null}</div></li>
      ))}
    </ol>
  );
};

// ---------- booking controls ----------
export const PlacePicker = ({ label, value, onChange, exclude, extra }: { label: string; value?: Place; onChange: (p: Place) => void; exclude?: string; extra?: { label: string; place: Place }[] }) => {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Place[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void client.places(q).then((r) => live && setHits(r));
    return () => {
      live = false;
    };
  }, [q, open, client]);
  const pick = (p: Place) => {
    onChange(p);
    setOpen(false);
    setQ('');
  };
  return (
    <>
      <button type="button" className={`place-btn${value ? '' : ' unset'}`} onClick={() => setOpen(true)}>
        <small>{label}</small>
        <strong>{value ? value.label : 'Choose a place'}</strong>
        {value ? <span className="muted">{value.area}</span> : null}
        <Icon name="search" size={18} />
      </button>
      {open ? (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <TextField label="Area or postcode district" value={q} onChange={setQ} placeholder="Camden, E8, SW11" autoFocus autoComplete="off" />
          {!q && extra?.length ? <ul className="pick-list">{extra.map((x) => <li key={x.label}><button type="button" onClick={() => pick(x.place)}><Icon name="home" size={18} /><span><strong>{x.label}</strong><small>{x.place.label}</small></span></button></li>)}</ul> : null}
          <ul className="pick-list">
            {hits.filter((p) => p.id !== exclude).map((p) => <li key={p.id}><button type="button" onClick={() => pick(p)}><Icon name="pin" size={18} /><span><strong>{p.label}</strong><small>{p.area}</small></span></button></li>)}
          </ul>
          {q && hits.length === 0 ? <p className="muted">No match. This preview covers 36 London areas until a live address service is connected.</p> : null}
        </Sheet>
      ) : null}
    </>
  );
};

export const SIZES: ItemSize[] = ['envelope', 'small', 'medium', 'large', 'xl'];
export const ItemsEditor = ({ items, onChange, suggestions = [] }: { items: QuoteItem[]; onChange: (items: QuoteItem[]) => void; suggestions?: { description: string; size: ItemSize }[] }) => {
  const [name, setName] = useState('');
  const [size, setSize] = useState<ItemSize>('medium');
  const add = (description: string, s: ItemSize) => {
    const i = items.findIndex((x) => x.description.toLowerCase() === description.toLowerCase() && x.size === s);
    onChange(i >= 0 ? items.map((x, k) => (k === i ? { ...x, quantity: x.quantity + 1 } : x)) : [...items, { description, size: s, quantity: 1 }]);
  };
  const set = (i: number, patch: Partial<QuoteItem>) => onChange(items.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  return (
    <div className="items">
      {items.length ? (
        <ul className="item-list">
          {items.map((it, i) => (
            <li key={`${it.description}-${it.size}`}>
              <span className="thumb">{/sofa|couch|settee/i.test(it.description) ? <ServiceArt id="bulky_item" /> : <SizeArt size={it.size} />}</span>
              <span className="grow"><strong>{it.description}</strong><small>{ITEM_SIZES[it.size].label}, about {ITEM_SIZES[it.size].kg} kg each</small>
                <button type="button" className={`fragile${it.fragile ? ' on' : ''}`} aria-pressed={!!it.fragile} onClick={() => set(i, { fragile: !it.fragile })}>Fragile</button>
              </span>
              <Stepper label={it.description} value={it.quantity} max={200} onChange={(q) => (q === 0 ? onChange(items.filter((_, k) => k !== i)) : set(i, { quantity: q }))} />
            </li>
          ))}
        </ul>
      ) : null}
      {suggestions.length ? <div className="chips" aria-label="Common items">{suggestions.map((s) => <button key={s.description} type="button" onClick={() => add(s.description, s.size)}><Icon name="plus" size={14} />{s.description}</button>)}</div> : null}
      <form className="add-item" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { add(name.trim(), size); setName(''); } }}>
        <TextField label="Something else" value={name} onChange={setName} placeholder="What is it?" maxLength={120} />
        <fieldset className="sizes"><legend className="sr">Size</legend>
          {SIZES.map((s) => (
            <label key={s} className={size === s ? 'on' : ''}><input type="radio" name="size" checked={size === s} onChange={() => setSize(s)} /><span className="size-art"><SizeArt size={s} /></span><strong>{{ envelope: 'Flat', small: 'S', medium: 'M', large: 'L', xl: 'XL' }[s]}</strong><small>{{ envelope: 'Papers', small: 'Shoebox', medium: 'Suitcase', large: 'Sofa', xl: 'Pallet' }[s]}</small></label>
          ))}
        </fieldset>
        <Button type="submit" kind="plain" icon="plus" disabled={!name.trim()} wide>Add item</Button>
      </form>
    </div>
  );
};

/** How full the recommended vehicle will be, as slots along the load bay. */
export const LoadMeter = ({ vehicle, m3, kg }: { vehicle: VehicleClass; m3: number; kg: number }) => {
  const v = vehicleOf(vehicle);
  const fill = Math.max(m3 / v.maxM3, kg / v.maxKg);
  const slots = 18;
  const used = Math.max(1, Math.round(fill * slots));
  return (
    <div className="load">
      <div className="load-bay" role="img" aria-label={`${Math.round(fill * 100)}% of a ${v.label.toLowerCase()}`}>{Array.from({ length: slots }, (_, i) => <i key={i} className={i < used ? 'used' : ''} />)}</div>
      <p><strong>{v.label}</strong><span>About {Math.max(1, Math.round(fill * 100))}% full, {kg < 10 ? kg : Math.round(kg)} kg</span></p>
    </div>
  );
};

/** Resizes on the device before anything is stored, so photos stay small and location data is dropped. */
const shrink = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 720 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.7;
      let out = c.toDataURL('image/jpeg', q);
      while (out.length > 115_000 && q > 0.2) out = c.toDataURL('image/jpeg', (q -= 0.15));
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image')); };
    img.src = url;
  });
export const PhotoInput = ({ label, photos, onChange, max = 4 }: { label: string; photos: string[]; onChange: (p: string[]) => void; max?: number }) => {
  const id = useId();
  const [error, setError] = useState('');
  return (
    <div className="photos">
      {photos.map((p, i) => <figure key={i}><img src={p} alt={`${label} ${i + 1}`} /><IconButton icon="close" label={`Remove photo ${i + 1}`} onClick={() => onChange(photos.filter((_, k) => k !== i))} /></figure>)}
      {photos.length < max ? (
        <label htmlFor={id} className="photo-add"><Icon name="camera" /><span>{label}</span>
          <input id={id} type="file" accept="image/*" className="sr" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) shrink(file).then((p) => { setError(''); onChange([...photos, p]); }, () => setError('That file could not be read as a photo. Try a JPEG or PNG.'));
          }} />
        </label>
      ) : null}
      {error ? <small className="bad-text">{error}</small> : null}
    </div>
  );
};

export const PriceLines = ({ price }: { price: Job['price'] }) => (
  <table className="price"><tbody>
    {price.lines.map((l, i) => <tr key={`${l.code}${i}`}><td>{l.label}</td><td><Money pence={l.amount} /></td></tr>)}
    <tr><td>VAT</td><td><Money pence={price.vat} /></td></tr>
  </tbody><tfoot><tr><th scope="row">Total</th><td><Money pence={price.total} /></td></tr></tfoot></table>
);

// ---------- real-position map ----------
const THAMES: [number, number][] = [
  [-0.32, 51.457], [-0.3, 51.466], [-0.28, 51.481], [-0.262, 51.488], [-0.245, 51.49], [-0.228, 51.487], [-0.222, 51.474], [-0.214, 51.466], [-0.196, 51.466], [-0.18, 51.47], [-0.167, 51.479],
  [-0.15, 51.484], [-0.128, 51.487], [-0.122, 51.5], [-0.113, 51.508], [-0.096, 51.509], [-0.076, 51.506], [-0.058, 51.504], [-0.037, 51.505], [-0.03, 51.494], [-0.022, 51.486], [-0.008, 51.485], [-0.002, 51.494], [0.003, 51.503], [0.01, 51.506],
];
const W = 640;
const H = 420;
const project = (p: LatLng) => ({ x: ((p.lng - LONDON_BOUNDS.minLng) / (LONDON_BOUNDS.maxLng - LONDON_BOUNDS.minLng)) * W, y: (1 - (p.lat - LONDON_BOUNDS.minLat) / (LONDON_BOUNDS.maxLat - LONDON_BOUNDS.minLat)) * H });
const LABELLED = new Set(['kings-cross', 'stratford', 'canary-wharf', 'brixton', 'wimbledon', 'ealing', 'hampstead', 'walthamstow', 'croydon', 'richmond', 'westminster', 'lewisham', 'hammersmith']);
export type MapPin = { id: string; at: LatLng; kind: 'pickup' | 'dropoff' | 'driver' | 'site'; label: string; to?: LatLng; muted?: boolean };
/** Positions here are true coordinates. Roads and tiles arrive with a maps provider. */
export const LondonMap = ({ pins, selected, onSelect, label }: { pins: MapPin[]; selected?: string; onSelect?: (id: string) => void; label: string }) => (
  <svg className="london" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}>
    <rect width={W} height={H} className="lm-bg" />
    <polyline points={THAMES.map(([lng, lat]) => project({ lat, lng })).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} className="lm-river" />
    {LONDON_GAZETTEER.map((p) => { const q = project(p); return <g key={p.id} className="lm-place"><circle cx={q.x} cy={q.y} r={2} />{LABELLED.has(p.id) ? <text x={q.x + (q.x > 530 ? -6 : 6)} y={q.y + 4} textAnchor={q.x > 530 ? 'end' : 'start'}>{short(p)}</text> : null}</g>; })}
    {pins.filter((p) => p.to).map((p) => { const [a, b] = [project(p.at), project(p.to!)]; return <line key={`l${p.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`lm-line${selected === p.id ? ' on' : ''}`} />; })}
    {pins.map((p) => {
      const q = project(p.at);
      const pick = onSelect ? { role: 'button', tabIndex: 0, onClick: () => onSelect(p.id), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p.id); } } } : {};
      return (
        <g key={p.id} transform={`translate(${q.x} ${q.y})`} className={`lm-pin ${p.kind}${selected === p.id ? ' on' : ''}${p.muted ? ' muted' : ''}`} aria-label={p.label} {...pick}>
          <circle r={13} className="hit" />
          {p.kind === 'driver' ? <rect x={-7} y={-5} width={14} height={10} rx={2.5} /> : p.kind === 'site' ? <rect x={-5} y={-5} width={10} height={10} /> : <circle r={5.5} />}
          <title>{p.label}</title>
        </g>
      );
    })}
  </svg>
);
export const isService = (id: string, ...ids: ServiceId[]) => (ids as string[]).includes(id);
