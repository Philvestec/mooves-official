import { formatGBP, LONDON_BOUNDS, LONDON_GAZETTEER, STATE_LABELS, type JobEvent, type JobState, type LatLng, type Place } from '@mooves/core';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ClientError, type MoovesClient } from './client';

export const ClientContext = createContext<MoovesClient | null>(null);
export const useClient = () => {
  const c = useContext(ClientContext);
  if (!c) throw new Error('ClientContext missing');
  return c;
};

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

export const Money = ({ pence }: { pence: number }) => <span className="num">{formatGBP(pence)}</span>;

export const Logo = ({ size = 34 }: { size?: number }) => (
  <svg width={size} height={size * 0.8} viewBox="0 0 160 128" role="img" aria-label="Mooves">
    <path fill="currentColor" d="M50 46 C26 40 24 14 44 2 C38 16 40 30 58 40 Z" />
    <path fill="currentColor" d="M110 46 C134 40 136 14 116 2 C122 16 120 30 102 40 Z" />
    <ellipse fill="currentColor" cx="30" cy="56" rx="16" ry="7" transform="rotate(-14 30 56)" />
    <ellipse fill="currentColor" cx="130" cy="56" rx="16" ry="7" transform="rotate(14 130 56)" />
    <path fill="currentColor" d="M44 122 V38 L80 66 L116 38 V122 H100 V64 L80 80 L60 64 V122 Z" />
  </svg>
);

export const Button = ({ variant = 'primary', busy, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; busy?: boolean }) => (
  <button {...rest} className={`btn btn-${variant} ${rest.className ?? ''}`} disabled={rest.disabled || busy} aria-busy={busy || undefined}>
    {busy ? <span className="spinner" aria-hidden /> : null}
    {children}
  </button>
);

export const ErrorNote = ({ error }: { error?: ClientError | null }) =>
  error ? (
    <p className="error" role="alert">
      {error.message}
    </p>
  ) : null;

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) => {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint ? <small>{hint}</small> : null}
    </div>
  );
};

const TONE: Partial<Record<JobState, string>> = {
  CLOSED: 'ok', DELIVERED: 'ok', EVIDENCE_COMPLETE: 'ok', CANCELLED: 'muted', REFUNDED: 'muted',
  FAILED_PICKUP: 'bad', FAILED_DELIVERY: 'bad', DISPUTED: 'bad', PAYMENT_FAILED: 'bad', REASSIGNMENT_REQUIRED: 'warn',
  SEARCHING: 'warn', OFFERED: 'warn',
};
export const StateBadge = ({ state }: { state: JobState }) => <span className={`badge badge-${TONE[state] ?? 'live'}`}>{STATE_LABELS[state]}</span>;

export const Timeline = ({ events }: { events: JobEvent[] }) => (
  <ol className="timeline">
    {events.map((e) => (
      <li key={e.id}>
        <span className="dot" aria-hidden />
        <div>
          <strong>{STATE_LABELS[e.to]}</strong>
          <span className="muted">
            {' '}· {new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · {e.actorRole}
          </span>
          {e.reason ? <div className="small muted">{e.reason}</div> : null}
        </div>
      </li>
    ))}
  </ol>
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <strong>{title}</strong>
    {children ? <div>{children}</div> : null}
  </div>
);

// ---------- Schematic map ----------
const THAMES: [number, number][] = [
  [-0.32, 51.457], [-0.3, 51.466], [-0.28, 51.481], [-0.262, 51.488], [-0.245, 51.49], [-0.228, 51.487], [-0.222, 51.474],
  [-0.214, 51.466], [-0.196, 51.466], [-0.18, 51.47], [-0.167, 51.479], [-0.15, 51.484], [-0.128, 51.487], [-0.122, 51.5],
  [-0.113, 51.508], [-0.096, 51.509], [-0.076, 51.506], [-0.058, 51.504], [-0.037, 51.505], [-0.03, 51.494], [-0.022, 51.486],
  [-0.008, 51.485], [-0.002, 51.494], [0.003, 51.503], [0.01, 51.506],
];
const W = 640;
const H = 420;
const project = (p: LatLng) => ({
  x: ((p.lng - LONDON_BOUNDS.minLng) / (LONDON_BOUNDS.maxLng - LONDON_BOUNDS.minLng)) * W,
  y: (1 - (p.lat - LONDON_BOUNDS.minLat) / (LONDON_BOUNDS.maxLat - LONDON_BOUNDS.minLat)) * H,
});

export type MapMarker = { point: LatLng; kind: 'pickup' | 'dropoff' | 'driver' | 'job'; label?: string };

export const CityMap = ({ markers = [], route, caption, onPick }: { markers?: MapMarker[]; route?: [LatLng, LatLng]; caption?: string; onPick?: (p: Place) => void }) => {
  const river = THAMES.map(([lng, lat]) => project({ lat, lng })).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const r = route?.map(project);
  return (
    <figure className="map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={caption ?? 'Map of London'}>
        <rect width={W} height={H} className="map-bg" />
        {Array.from({ length: 9 }, (_, i) => <line key={`v${i}`} x1={(i + 1) * (W / 10)} y1={0} x2={(i + 1) * (W / 10)} y2={H} className="map-grid" />)}
        {Array.from({ length: 6 }, (_, i) => <line key={`h${i}`} x1={0} y1={(i + 1) * (H / 7)} x2={W} y2={(i + 1) * (H / 7)} className="map-grid" />)}
        <polyline points={river} className="map-river" />
        {LONDON_GAZETTEER.map((p) => {
          const q = project(p);
          return (
            <g key={p.id} className={onPick ? 'map-place pickable' : 'map-place'} onClick={onPick ? () => onPick(p) : undefined}>
              <circle cx={q.x} cy={q.y} r={onPick ? 5 : 2.5} />
              <text x={q.x + 6} y={q.y + 3}>{p.label.split(',')[0]}</text>
            </g>
          );
        })}
        {r ? <line x1={r[0]!.x} y1={r[0]!.y} x2={r[1]!.x} y2={r[1]!.y} className="map-route" /> : null}
        {markers.map((m, i) => {
          const q = project(m.point);
          return (
            <g key={i} className={`marker marker-${m.kind}`} transform={`translate(${q.x} ${q.y})`}>
              {m.kind === 'driver' ? <rect x={-9} y={-7} width={18} height={14} rx={3} /> : <circle r={m.kind === 'job' ? 6 : 9} />}
              {m.label ? <text y={m.kind === 'driver' ? 24 : -14} textAnchor="middle">{m.label}</text> : null}
            </g>
          );
        })}
      </svg>
      <figcaption>{caption ?? 'Schematic London map. Road routing and live map tiles plug in through the maps provider adapter.'}</figcaption>
    </figure>
  );
};

export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const newKey = () => `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
