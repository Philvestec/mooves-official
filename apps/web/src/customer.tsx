import { FREE_CANCELLATION_STATES, ITEM_SIZES, SANDBOX_CARDS, serviceById, STATE_LABELS, vehicleLabel, type ItemSize, type Job, type Place, type Quote } from '@mooves/core';
import { useEffect, useMemo, useState } from 'react';
import { Button, CityMap, Empty, ErrorNote, Field, fmtDateTime, Money, newKey, StateBadge, Timeline, useAction, useClient, useData } from './ui';

type ItemRow = { description: string; size: ItemSize; quantity: number; fragile: boolean };

const localInputValue = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const PlacePicker = ({ label, value, onChange, exclude }: { label: string; value?: Place; onChange: (p: Place) => void; exclude?: string }) => {
  const client = useClient();
  const [q, setQ] = useState(value?.label ?? '');
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<Place[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => setQ(value?.label ?? ''), [value?.id]);
  useEffect(() => {
    let live = true;
    client.places(q === value?.label ? '' : q).then((r) => live && setOptions(r.filter((p) => p.id !== exclude)));
    return () => {
      live = false;
    };
  }, [q, exclude]);
  const pick = (p: Place) => {
    onChange(p);
    setQ(p.label);
    setOpen(false);
  };
  return (
    <Field label={label} hint="Search a London area or postcode district">
      {(id) => (
        <div className="combo">
          <input
            id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} autoComplete="off" value={q}
            placeholder="e.g. Camden or NW1"
            onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
            onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === 'Enter' && open && options[active]) { e.preventDefault(); pick(options[active]!); }
              if (e.key === 'Escape') setOpen(false);
            }}
          />
          {open && options.length > 0 ? (
            <ul id={`${id}-list`} role="listbox" className="combo-list">
              {options.map((p, i) => (
                <li key={p.id} role="option" aria-selected={i === active} className={i === active ? 'active' : ''} onMouseDown={() => pick(p)}>
                  {p.label} <span className="muted">{p.area}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {open && options.length === 0 ? <div className="combo-list combo-empty">No matching area yet. Coverage is London only in this release.</div> : null}
        </div>
      )}
    </Field>
  );
};

const BookingFlow = ({ onBooked }: { onBooked: (jobId: string) => void }) => {
  const client = useClient();
  const services = client.services();
  const [serviceId, setServiceId] = useState('bulky_item');
  const [pickup, setPickup] = useState<Place>();
  const [dropoff, setDropoff] = useState<Place>();
  const [when, setWhen] = useState(() => localInputValue(new Date(Date.now() + 2 * 3600_000)));
  const [urgency, setUrgency] = useState<'standard' | 'priority'>('standard');
  const [items, setItems] = useState<ItemRow[]>([{ description: 'Two-seat sofa', size: 'large', quantity: 1, fragile: false }]);
  const [stairs, setStairs] = useState(0);
  const [insurance, setInsurance] = useState(false);
  const [quote, setQuote] = useState<Quote>();
  const [jobId, setJobId] = useState<string>();
  const [card, setCard] = useState('');
  const [payError, setPayError] = useState<string>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const service = serviceById(serviceId)!;
  const getQuote = useAction(() =>
    client.call('createQuote', {
      serviceId, pickupPlaceId: pickup?.id ?? '', dropoffPlaceId: dropoff?.id ?? '', items, urgency, stairsFlights: stairs, insurance,
      collectionAt: new Date(when).toISOString(),
    }),
  );
  const confirm = useAction((q: Quote) => client.call('confirmBooking', { quoteId: q.id, idempotencyKey: `book-${q.id}` }));
  const pay = useAction((id: string, number: string) => client.call('authorisePayment', { jobId: id, cardNumber: number, idempotencyKey: newKey() }));

  const invalidate = () => { setQuote(undefined); setJobId(undefined); };
  const expired = quote ? new Date(quote.expiresAt).getTime() < now : false;
  const minutesLeft = quote ? Math.max(0, Math.round((new Date(quote.expiresAt).getTime() - now) / 60_000)) : 0;

  const updateItem = (i: number, patch: Partial<ItemRow>) => { setItems((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); invalidate(); };

  return (
    <div className="book">
      <section className="book-form" aria-label="Book a job">
        <h2>What are we moving?</h2>
        <div className="service-grid" role="radiogroup" aria-label="Service">
          {services.map((s) => (
            <button
              key={s.id} type="button" role="radio" aria-checked={serviceId === s.id} disabled={s.availability !== 'live'}
              className={`service ${serviceId === s.id ? 'selected' : ''}`}
              onClick={() => { setServiceId(s.id); invalidate(); }}
            >
              <strong>{s.name}</strong>
              <span>{s.availability === 'live' ? s.summary : 'Coming next'}</span>
            </button>
          ))}
        </div>
        {service.complianceNote ? <p className="note">{service.complianceNote}</p> : null}

        <div className="grid-2">
          <PlacePicker label="Pickup" value={pickup} exclude={dropoff?.id} onChange={(p) => { setPickup(p); invalidate(); }} />
          <PlacePicker label="Drop-off" value={dropoff} exclude={pickup?.id} onChange={(p) => { setDropoff(p); invalidate(); }} />
        </div>
        <div className="grid-2">
          <Field label="Collection time">{(id) => <input id={id} type="datetime-local" value={when} onChange={(e) => { setWhen(e.target.value); invalidate(); }} />}</Field>
          <Field label="Speed">
            {(id) => (
              <select id={id} value={urgency} onChange={(e) => { setUrgency(e.target.value as 'standard' | 'priority'); invalidate(); }}>
                <option value="standard">Standard</option>
                <option value="priority">Priority dispatch (+35%)</option>
              </select>
            )}
          </Field>
        </div>

        <h3>Items</h3>
        <div className="items">
          {items.map((item, i) => (
            <div className="item-row" key={i}>
              <Field label={`Item ${i + 1}`}>{(id) => <input id={id} value={item.description} maxLength={120} onChange={(e) => updateItem(i, { description: e.target.value })} />}</Field>
              <Field label="Size">
                {(id) => (
                  <select id={id} value={item.size} onChange={(e) => updateItem(i, { size: e.target.value as ItemSize })}>
                    {Object.entries(ITEM_SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}: {v.example}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Qty">{(id) => <input id={id} type="number" min={1} max={200} value={item.quantity} onChange={(e) => updateItem(i, { quantity: Math.max(1, Number(e.target.value) || 1) })} />}</Field>
              <label className="check"><input type="checkbox" checked={item.fragile} onChange={(e) => updateItem(i, { fragile: e.target.checked })} /> Fragile</label>
              <Button variant="ghost" type="button" aria-label={`Remove item ${i + 1}`} disabled={items.length === 1} onClick={() => { setItems((r) => r.filter((_, j) => j !== i)); invalidate(); }}>Remove</Button>
            </div>
          ))}
          <Button variant="secondary" type="button" onClick={() => { setItems((r) => [...r, { description: '', size: 'medium', quantity: 1, fragile: false }]); invalidate(); }}>Add item</Button>
        </div>
        <div className="grid-2">
          <Field label="Flights of stairs (total)">{(id) => <input id={id} type="number" min={0} max={20} value={stairs} onChange={(e) => { setStairs(Math.max(0, Number(e.target.value) || 0)); invalidate(); }} />}</Field>
          <label className="check check-tall"><input type="checkbox" checked={insurance} onChange={(e) => { setInsurance(e.target.checked); invalidate(); }} /> Add goods-in-transit cover (6%, min £2.50)</label>
        </div>
        <ErrorNote error={getQuote.error} />
        <Button busy={getQuote.busy} onClick={async () => { const q = await getQuote.run(); if (q) setQuote(q); }}>{quote ? 'Refresh price' : 'Get instant price'}</Button>
      </section>

      <aside className="book-side">
        <CityMap
          onPick={!pickup ? setPickup : !dropoff ? (p) => p.id !== pickup.id && setDropoff(p) : undefined}
          markers={[...(pickup ? [{ point: pickup, kind: 'pickup' as const, label: 'Pickup' }] : []), ...(dropoff ? [{ point: dropoff, kind: 'dropoff' as const, label: 'Drop-off' }] : [])]}
          route={pickup && dropoff ? [pickup, dropoff] : undefined}
          caption={!pickup ? 'Tap an area to set the pickup.' : !dropoff ? 'Now tap the drop-off.' : undefined}
        />
        {quote ? (
          <div className="quote" aria-live="polite">
            <div className="quote-head">
              <div>
                <div className="muted small">{service.name} · {vehicleLabel(quote.price.vehicle)} · {quote.route.distanceKm} km · about {quote.route.durationMin} min driving</div>
                <div className="total"><Money pence={quote.price.total} /></div>
                <div className="muted small">incl. VAT <Money pence={quote.price.vat} /> · {expired ? 'Price expired' : `price held for ${minutesLeft} min`}</div>
              </div>
            </div>
            <table className="lines">
              <tbody>
                {quote.price.lines.map((l) => <tr key={l.code}><td>{l.label}</td><td className="r"><Money pence={l.amount} /></td></tr>)}
                <tr><td>VAT 20%</td><td className="r"><Money pence={quote.price.vat} /></td></tr>
              </tbody>
            </table>
            <p className="small muted">Load estimate {quote.price.loadM3} m³ / {quote.price.loadKg} kg. Distance is a straight-line estimate × 1.35 road factor until live routing is connected.</p>
            {!jobId ? (
              <>
                <ErrorNote error={confirm.error} />
                <Button busy={confirm.busy} disabled={expired} onClick={async () => { const j = await confirm.run(quote); if (j) setJobId(j.id); }}>
                  Confirm booking
                </Button>
              </>
            ) : (
              <form className="pay" onSubmit={async (e) => {
                e.preventDefault();
                setPayError(undefined);
                const r = await pay.run(jobId, card);
                if (r && r.payment.state === 'failed') setPayError(r.payment.failureReason);
                else if (r) onBooked(jobId);
              }}>
                <Field label="Card number" hint={`Sandbox payments: ${SANDBOX_CARDS.success} succeeds, ${SANDBOX_CARDS.declined} is declined. No money moves.`}>
                  {(id) => <input id={id} inputMode="numeric" autoComplete="off" value={card} onChange={(e) => setCard(e.target.value)} placeholder="4242 4242 4242 4242" />}
                </Field>
                {payError ? <p className="error" role="alert">{payError}</p> : null}
                <ErrorNote error={pay.error} />
                <Button busy={pay.busy} type="submit">Authorise <Money pence={quote.price.total} /></Button>
                <p className="small muted">Your card is authorised now and charged only when delivery is confirmed.</p>
              </form>
            )}
          </div>
        ) : null}
      </aside>
    </div>
  );
};

const CustomerJob = ({ jobId }: { jobId: string }) => {
  const client = useClient();
  const { data, error } = useData(() => client.call('getJob', { jobId }), [jobId]);
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const cancel = useAction(() => client.call('cancelJob', { jobId, reason: reason || 'Customer cancelled' }));
  const review = useAction(() => client.call('reviewJob', { jobId, rating, comment }));
  if (error && !data) return <ErrorNote error={error} />;
  if (!data) return <div className="skeleton" style={{ height: 320 }} />;
  const view = data as { job: Job; events: Parameters<typeof Timeline>[0]['events']; payment?: { state: string; amount: number; processorMode: string; refunded: number }; driver?: { name: string; vehicle?: { vehicleClass: string; registration: string }; location?: { lat: number; lng: number }; rating: number | null } };
  const { job } = view;
  const canCancel = FREE_CANCELLATION_STATES.includes(job.state) || job.state === 'ASSIGNED';
  return (
    <div className="job-detail">
      <div className="job-detail-head">
        <div>
          <h2>{job.ref} · {serviceById(job.serviceId)?.name}</h2>
          <div className="muted">{job.pickup.label} → {job.dropoff.label} · {fmtDateTime(job.collectionAt)}</div>
        </div>
        <StateBadge state={job.state} />
      </div>
      <div className="grid-2 wide-left">
        <CityMap
          markers={[
            { point: job.pickup, kind: 'pickup', label: 'Pickup' },
            { point: job.dropoff, kind: 'dropoff', label: 'Drop-off' },
            ...(view.driver?.location ? [{ point: view.driver.location, kind: 'driver' as const, label: view.driver.name.split(' ')[0] }] : []),
          ]}
          route={[job.pickup, job.dropoff]}
        />
        <div className="stack">
          {['CLOSED', 'CANCELLED', 'REFUNDED'].includes(job.state) ? null : (
            <div className="codes">
              <div><span className="muted small">Collection code</span><strong className="code">{job.pickupCode}</strong><span className="small">{job.serviceId === 'marketplace_collection' ? 'Give this to the seller to read to the driver.' : 'Read this to the driver at pickup.'}</span></div>
              <div><span className="muted small">Delivery code</span><strong className="code">{job.deliveryCode}</strong><span className="small">Share with whoever receives the item.</span></div>
            </div>
          )}
          {view.driver ? (
            <div className="card">
              <div className="muted small">Your driver</div>
              <strong>{view.driver.name}</strong>
              <div className="small">{view.driver.vehicle ? `${vehicleLabel(view.driver.vehicle.vehicleClass)} · ${view.driver.vehicle.registration}` : ''} · {view.driver.rating ? `${view.driver.rating.toFixed(1)} ★` : 'New driver'} · ID and documents verified</div>
            </div>
          ) : job.state === 'SEARCHING' ? (
            <p className="note">No verified driver with the right vehicle is online near the pickup yet. We will offer the job as soon as one comes online.</p>
          ) : null}
          <div className="card">
            <div className="muted small">Payment</div>
            <strong><Money pence={job.price.total} /></strong>
            <div className="small">{view.payment ? `${view.payment.state}${view.payment.refunded ? ` · refunded ${(view.payment.refunded / 100).toFixed(2)}` : ''} · ${view.payment.processorMode}` : 'Not yet authorised'}</div>
          </div>
          {canCancel ? (
            <details className="card">
              <summary>Cancel this booking</summary>
              <Field label="Reason">{(id) => <input id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Plans changed" />}</Field>
              <ErrorNote error={cancel.error} />
              <Button variant="danger" busy={cancel.busy} onClick={() => cancel.run()}>Cancel and release payment hold</Button>
            </details>
          ) : null}
          {job.state === 'CLOSED' && !job.review ? (
            <div className="card">
              <strong>Rate this job</strong>
              <div className="stars" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>★</button>)}
              </div>
              <Field label="Comment (optional)">{(id) => <textarea id={id} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
              <ErrorNote error={review.error} />
              <Button busy={review.busy} onClick={() => review.run()}>Submit review</Button>
            </div>
          ) : job.review ? <div className="card small">You rated this job {job.review.rating} ★{job.review.comment ? `: "${job.review.comment}"` : ''}</div> : null}
        </div>
      </div>
      <div className="grid-2">
        <section><h3>Progress</h3><Timeline events={view.events} /></section>
        <section>
          <h3>Receipt</h3>
          <table className="lines"><tbody>
            {job.price.lines.map((l) => <tr key={l.code}><td>{l.label}</td><td className="r"><Money pence={l.amount} /></td></tr>)}
            <tr><td>VAT</td><td className="r"><Money pence={job.price.vat} /></td></tr>
            <tr className="strong"><td>Total</td><td className="r"><Money pence={job.price.total} /></td></tr>
          </tbody></table>
          {job.evidence.length ? (
            <>
              <h3>Evidence on file</h3>
              <ul className="plain">{job.evidence.map((e) => <li key={e.id}><strong>{e.kind.replace(/_/g, ' ')}</strong>: {e.note}{e.fileName ? ` (${e.fileName})` : ''}</li>)}</ul>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
};

export const CustomerApp = () => {
  const client = useClient();
  const [tab, setTab] = useState<'book' | 'jobs'>('book');
  const [selected, setSelected] = useState<string>();
  const { data: jobs } = useData(() => client.call('listMyJobs'), []);
  const list = (jobs ?? []) as Job[];
  const active = useMemo(() => list.filter((j) => !['CLOSED', 'CANCELLED', 'REFUNDED'].includes(j.state)).length, [list]);
  const current = selected ?? list[0]?.id;
  return (
    <div>
      <nav className="subnav" aria-label="Customer">
        <button className={tab === 'book' ? 'on' : ''} onClick={() => setTab('book')}>Book</button>
        <button className={tab === 'jobs' ? 'on' : ''} onClick={() => setTab('jobs')}>My Mooves{active ? ` (${active} active)` : ''}</button>
      </nav>
      {tab === 'book' ? (
        <BookingFlow onBooked={(id) => { setSelected(id); setTab('jobs'); }} />
      ) : list.length === 0 ? (
        <Empty title="No bookings yet">Get an instant price on the Book tab. It takes under a minute.</Empty>
      ) : (
        <div className="split">
          <ul className="job-list" aria-label="Your jobs">
            {list.map((j) => (
              <li key={j.id}>
                <button className={j.id === current ? 'on' : ''} onClick={() => setSelected(j.id)}>
                  <strong>{j.ref}</strong> <StateBadge state={j.state} />
                  <span className="small muted">{serviceById(j.serviceId)?.name} · {j.pickup.label.split(',')[0]} → {j.dropoff.label.split(',')[0]}</span>
                </button>
              </li>
            ))}
          </ul>
          {current ? <CustomerJob jobId={current} /> : null}
        </div>
      )}
    </div>
  );
};

export { STATE_LABELS };
