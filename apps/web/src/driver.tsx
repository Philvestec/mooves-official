import { LONDON_GAZETTEER, serviceById, STATE_LABELS, VEHICLES, vehicleLabel, type DriverDocumentKind, type DriverJobView, type DriverProfile, type EvidenceKind, type JobState, type VehicleClass } from '@mooves/core';
import { useState } from 'react';
import { Button, CityMap, Empty, ErrorNote, Field, fmtDateTime, Money, StateBadge, Timeline, useAction, useClient, useData } from './ui';

const DOCS: { kind: DriverDocumentKind; label: string; required: boolean }[] = [
  { kind: 'driving_licence', label: 'Driving licence (photo)', required: true },
  { kind: 'right_to_work', label: 'Right to work', required: true },
  { kind: 'vehicle_insurance', label: 'Vehicle insurance', required: true },
  { kind: 'goods_in_transit_insurance', label: 'Goods-in-transit insurance', required: false },
  { kind: 'waste_carrier_licence', label: 'Waste carrier licence', required: false },
];

const Onboarding = ({ profile }: { profile: DriverProfile }) => {
  const client = useClient();
  const [licence, setLicence] = useState(profile.licenceNumber ?? '');
  const [files, setFiles] = useState<Partial<Record<DriverDocumentKind, string>>>({});
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>(profile.vehicle?.vehicleClass ?? 'small_van');
  const [reg, setReg] = useState(profile.vehicle?.registration ?? '');
  const [waste, setWaste] = useState(profile.wasteCarrierRegistration ?? '');
  const submit = useAction(() =>
    client.call('submitDriverOnboarding', {
      licenceNumber: licence,
      documents: Object.entries(files).filter(([, v]) => v).map(([kind, reference]) => ({ kind: kind as DriverDocumentKind, reference: reference! })),
      vehicle: { vehicleClass, registration: reg },
      wasteCarrierRegistration: waste || undefined,
    }),
  );
  if (profile.status === 'pending_review')
    return (
      <div className="panel">
        <h2>Documents submitted</h2>
        <p>Your licence, right to work, insurance and {vehicleLabel(profile.vehicle!.vehicleClass).toLowerCase()} ({profile.vehicle!.registration}) are waiting for a Mooves verification officer. You can go online as soon as they are approved.</p>
        <p className="note">In the preview, switch to <strong>Admin</strong> above and approve Dee under Drivers.</p>
      </div>
    );
  return (
    <form className="panel onboarding" onSubmit={(e) => { e.preventDefault(); submit.run(); }}>
      <h2>Get verified to drive with Mooves</h2>
      {profile.status === 'rejected' && profile.review ? <p className="error">Your last submission was not approved: {profile.review.note}. Update and resubmit.</p> : null}
      <div className="grid-2">
        <Field label="Driving licence number">{(id) => <input id={id} value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="e.g. MORGA753116SM9IJ" />}</Field>
        <Field label="Vehicle">
          {(id) => (
            <select id={id} value={vehicleClass} onChange={(e) => setVehicleClass(e.target.value as VehicleClass)}>
              {VEHICLES.map((v) => <option key={v.id} value={v.id}>{v.label}: up to {v.maxKg} kg / {v.maxM3} m³</option>)}
            </select>
          )}
        </Field>
        <Field label="Vehicle registration">{(id) => <input id={id} value={reg} onChange={(e) => setReg(e.target.value)} placeholder="AB12 CDE" />}</Field>
        <Field label="Waste carrier registration (optional)" hint="Needed for waste removal jobs">{(id) => <input id={id} value={waste} onChange={(e) => setWaste(e.target.value)} placeholder="CBDU123456" />}</Field>
      </div>
      <h3>Documents</h3>
      <div className="docs">
        {DOCS.map((d) => (
          <Field key={d.kind} label={`${d.label}${d.required ? '' : ' (optional)'}`} hint={files[d.kind] ? `Selected: ${files[d.kind]}` : undefined}>
            {(id) => <input id={id} type="file" accept="image/*,application/pdf" onChange={(e) => setFiles((f) => ({ ...f, [d.kind]: e.target.files?.[0]?.name }))} />}
          </Field>
        ))}
      </div>
      <p className="small muted">The preview records each file's name as its reference. Private document storage and automated ID checks connect through the verification provider adapter.</p>
      <ErrorNote error={submit.error} />
      <Button busy={submit.busy} type="submit">Submit for verification</Button>
    </form>
  );
};

const NEXT: Partial<Record<JobState, { to: 'DRIVER_EN_ROUTE' | 'ARRIVED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DESTINATION_ARRIVAL' | 'DELIVERED'; label: string }>> = {
  ASSIGNED: { to: 'DRIVER_EN_ROUTE', label: 'Start driving to pickup' },
  DRIVER_EN_ROUTE: { to: 'ARRIVED', label: "I've arrived at pickup" },
  ARRIVED: { to: 'PICKED_UP', label: 'Confirm collection' },
  PICKED_UP: { to: 'IN_TRANSIT', label: 'Start delivery' },
  IN_TRANSIT: { to: 'DESTINATION_ARRIVAL', label: "I've arrived at drop-off" },
  DESTINATION_ARRIVAL: { to: 'DELIVERED', label: 'Confirm delivery' },
};
const PICKUP_KINDS: EvidenceKind[] = ['pickup_photo', 'item_condition', 'seller_handover'];
const DELIVERY_KINDS: EvidenceKind[] = ['delivery_photo', 'waste_transfer_note'];

const ActiveJob = ({ job }: { job: DriverJobView }) => {
  const client = useClient();
  const service = serviceById(job.serviceId)!;
  const next = NEXT[job.state];
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState<Partial<Record<EvidenceKind, string>>>({});
  const [fileNames, setFileNames] = useState<Partial<Record<EvidenceKind, string>>>({});
  const [problem, setProblem] = useState('');
  const { data } = useData(() => client.call('getJob', { jobId: job.id }), [job.id, job.state]);
  const phaseKinds = next?.to === 'PICKED_UP' ? PICKUP_KINDS : next?.to === 'DELIVERED' ? DELIVERY_KINDS : [];
  const needed = service.requiredEvidence.filter((k) => phaseKinds.includes(k));
  const advance = useAction(async () => {
    const r = await client.call('advanceJob', {
      jobId: job.id, to: next!.to, code: code || undefined,
      evidence: needed.filter((k) => notes[k]).map((k) => ({ kind: k, note: notes[k]!, fileName: fileNames[k] })),
    });
    // The driver app reports position at each stop; continuous GPS needs the native app.
    const stop = next!.to === 'ARRIVED' || next!.to === 'PICKED_UP' ? job.pickup : next!.to === 'DESTINATION_ARRIVAL' || next!.to === 'DELIVERED' ? job.dropoff : undefined;
    if (stop) await client.call('recordLocation', { lat: stop.lat, lng: stop.lng });
    setCode('');
    setNotes({});
    setFileNames({});
    return r;
  });
  const report = useAction(() => client.call('reportFailure', { jobId: job.id, reason: problem }));
  return (
    <div className="panel active-job">
      <div className="job-detail-head">
        <div>
          <h2>{job.ref} · {service.name}</h2>
          <div className="muted">{job.pickup.label} → {job.dropoff.label} · {fmtDateTime(job.collectionAt)}</div>
        </div>
        <StateBadge state={job.state} />
      </div>
      <div className="grid-2 wide-left">
        <CityMap markers={[{ point: job.pickup, kind: 'pickup', label: 'Pickup' }, { point: job.dropoff, kind: 'dropoff', label: 'Drop-off' }]} route={[job.pickup, job.dropoff]} />
        <div className="stack">
          <div className="card">
            <div className="muted small">You earn</div>
            <div className="total"><Money pence={job.price.driverEarnings} /></div>
            <div className="small">{job.items.map((i) => `${i.quantity}× ${i.description}`).join(', ')} · {job.price.helpers} helper{job.price.helpers === 1 ? '' : 's'}</div>
          </div>
          {service.complianceNote ? <p className="note">{service.complianceNote}</p> : null}
          {next ? (
            <form className="card" onSubmit={(e) => { e.preventDefault(); advance.run(); }}>
              {next.to === 'PICKED_UP' || next.to === 'DELIVERED' ? (
                <Field label={next.to === 'PICKED_UP' ? (job.serviceId === 'marketplace_collection' ? 'Seller handover code' : 'Collection code from customer') : 'Delivery code from recipient'}>
                  {(id) => <input id={id} className="code-input" inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="0000" />}
                </Field>
              ) : null}
              {needed.map((k) => (
                <div key={k} className="evidence">
                  <Field label={`Evidence: ${k.replace(/_/g, ' ')}`}>{(id) => <input id={id} value={notes[k] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [k]: e.target.value }))} placeholder="What does it show?" />}</Field>
                  <input type="file" accept="image/*" aria-label={`Photo for ${k.replace(/_/g, ' ')}`} onChange={(e) => setFileNames((f) => ({ ...f, [k]: e.target.files?.[0]?.name }))} />
                </div>
              ))}
              <ErrorNote error={advance.error} />
              <Button busy={advance.busy} type="submit">{next.label}</Button>
            </form>
          ) : null}
          {['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'DESTINATION_ARRIVAL'].includes(job.state) ? (
            <details className="card">
              <summary>Report a problem</summary>
              <Field label="What happened?">{(id) => <input id={id} value={problem} onChange={(e) => setProblem(e.target.value)} placeholder={job.state === 'ARRIVED' ? 'Nobody at the address' : 'Vehicle breakdown'} />}</Field>
              <ErrorNote error={report.error} />
              <Button variant="danger" busy={report.busy} onClick={() => report.run()}>
                {job.state === 'ARRIVED' ? 'Report failed pickup' : job.state === 'DESTINATION_ARRIVAL' ? 'Report failed delivery' : 'Release this job'}
              </Button>
            </details>
          ) : null}
        </div>
      </div>
      {data ? <Timeline events={data.events} /> : null}
    </div>
  );
};

const Offers = ({ profile }: { profile: DriverProfile }) => {
  const client = useClient();
  const [placeId, setPlaceId] = useState(profile.location?.placeId ?? 'kings-cross');
  const { data: offers } = useData(() => client.call('listOffers'), []);
  const avail = useAction((online: boolean) => client.call('setAvailability', { online, placeId }));
  const accept = useAction((jobId: string) => client.call('acceptOffer', { jobId }));
  const decline = useAction((jobId: string) => client.call('declineOffer', { jobId }));
  return (
    <div className="stack">
      <div className="panel availability">
        <div>
          <h2>{profile.online ? "You're online" : "You're offline"}</h2>
          <p className="muted">{vehicleLabel(profile.vehicle!.vehicleClass)} · {profile.vehicle!.registration}{profile.wasteCarrierRegistration ? ' · waste carrier' : ''}</p>
        </div>
        <Field label="Current location">
          {(id) => <select id={id} value={placeId} onChange={(e) => setPlaceId(e.target.value)}>{LONDON_GAZETTEER.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
        </Field>
        <Button busy={avail.busy} variant={profile.online ? 'secondary' : 'primary'} onClick={() => avail.run(!profile.online)}>{profile.online ? 'Go offline' : 'Go online'}</Button>
        {profile.online ? <Button variant="ghost" busy={avail.busy} onClick={() => avail.run(true)}>Update location</Button> : null}
        <ErrorNote error={avail.error} />
      </div>
      <h2>Offers near you</h2>
      <ErrorNote error={accept.error ?? decline.error} />
      {!offers || offers.length === 0 ? (
        <Empty title={profile.online ? 'No offers right now' : 'Go online to receive offers'}>
          {profile.online ? 'Jobs that match your vehicle and are within 15 km of you appear here instantly.' : 'You only receive jobs your vehicle and documents qualify for.'}
        </Empty>
      ) : (
        <div className="offers">
          {offers.map(({ job, eligibility }) => (
            <article key={job.id} className="offer">
              <div className="offer-earn"><Money pence={job.price.driverEarnings} /><span className="small muted">your earnings</span></div>
              <div>
                <strong>{serviceById(job.serviceId)?.name}</strong>
                <div className="small">{job.pickup.label} → {job.dropoff.label}</div>
                <div className="small muted">{eligibility.distanceKm} km to pickup · {job.route.distanceKm} km job · {vehicleLabel(job.price.vehicle)} · {fmtDateTime(job.collectionAt)}</div>
                <div className="small muted">{job.items.map((i) => `${i.quantity}× ${i.description}`).join(', ')}</div>
              </div>
              <div className="offer-actions">
                <Button busy={accept.busy} onClick={() => accept.run(job.id)}>Accept</Button>
                <Button variant="ghost" busy={decline.busy} onClick={() => decline.run(job.id)}>Decline</Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

const Earnings = () => {
  const client = useClient();
  const { data } = useData(() => client.call('driverEarnings'), []);
  const { data: jobs } = useData(() => client.call('listMyJobs'), []);
  if (!data) return <div className="skeleton" style={{ height: 200 }} />;
  return (
    <div className="stack">
      <div className="stats">
        <div><span>Available for payout</span><strong><Money pence={data.payableBalance} /></strong></div>
        <div><span>Lifetime earnings</span><strong><Money pence={data.lifetimeEarned} /></strong></div>
        <div><span>Completed jobs</span><strong className="num">{data.completedJobs}</strong></div>
      </div>
      <p className="small muted">Balances come from the double-entry ledger. Payouts run from the admin console; real bank transfers need the payments provider connected.</p>
      <h3>Payouts</h3>
      {data.payouts.length === 0 ? <Empty title="No payouts yet" /> : (
        <table className="table"><thead><tr><th>Date</th><th>Amount</th><th>Status</th></tr></thead><tbody>
          {data.payouts.map((p) => <tr key={p.id}><td>{fmtDateTime(p.createdAt)}</td><td><Money pence={p.amount} /></td><td>{p.state === 'paid_sandbox' ? 'Paid (sandbox)' : 'Pending'}</td></tr>)}
        </tbody></table>
      )}
      <h3>Job history</h3>
      {!jobs?.length ? <Empty title="No jobs yet" /> : (
        <table className="table"><thead><tr><th>Job</th><th>Route</th><th>Status</th><th>Earnings</th></tr></thead><tbody>
          {(jobs as DriverJobView[]).map((j) => <tr key={j.id}><td>{j.ref}</td><td>{j.pickup.label.split(',')[0]} → {j.dropoff.label.split(',')[0]}</td><td>{STATE_LABELS[j.state]}</td><td><Money pence={j.price.driverEarnings} /></td></tr>)}
        </tbody></table>
      )}
    </div>
  );
};

export const DriverApp = () => {
  const client = useClient();
  const [tab, setTab] = useState<'work' | 'earnings'>('work');
  const { data: me } = useData(() => client.call('me'), []);
  const { data: jobs } = useData(() => client.call('listMyJobs'), []);
  const profile = me?.driver;
  if (!profile) return <div className="skeleton" style={{ height: 300 }} />;
  if (profile.status !== 'approved') return <Onboarding profile={profile} />;
  const active = (jobs as DriverJobView[] | undefined)?.find((j) => ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL'].includes(j.state));
  return (
    <div>
      <nav className="subnav" aria-label="Driver">
        <button className={tab === 'work' ? 'on' : ''} onClick={() => setTab('work')}>{active ? 'Active job' : 'Jobs'}</button>
        <button className={tab === 'earnings' ? 'on' : ''} onClick={() => setTab('earnings')}>Earnings</button>
      </nav>
      {tab === 'earnings' ? <Earnings /> : active ? <ActiveJob job={active} /> : <Offers profile={profile} />}
    </div>
  );
};
