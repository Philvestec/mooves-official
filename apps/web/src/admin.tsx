import { LEDGER_ACCOUNTS, serviceById, vehicleLabel, type Job } from '@mooves/core';
import { useState } from 'react';
import { Button, Empty, ErrorNote, Field, fmtDateTime, Money, StateBadge, Timeline, useAction, useClient, useData } from './ui';

const Overview = () => {
  const client = useClient();
  const { data: o } = useData(() => client.call('adminOverview'), []);
  if (!o) return <div className="skeleton" style={{ height: 96 }} />;
  return (
    <div className="stats">
      <div><span>Live jobs</span><strong className="num">{o.live}</strong></div>
      <div><span>Awaiting a driver</span><strong className="num">{o.awaitingDriver}</strong></div>
      <div className={o.exceptions ? 'alert' : ''}><span>Exceptions</span><strong className="num">{o.exceptions}</strong></div>
      <div className={o.driversPendingReview ? 'alert' : ''}><span>Drivers to verify</span><strong className="num">{o.driversPendingReview}</strong></div>
      <div><span>Drivers online</span><strong className="num">{o.driversOnline}</strong></div>
      <div><span>Captured (gross)</span><strong><Money pence={o.grossCaptured} /></strong></div>
      <div><span>Commission revenue</span><strong><Money pence={o.platformRevenue} /></strong></div>
      <div className={o.ledgerBalanced ? '' : 'alert'}><span>Ledger</span><strong>{o.ledgerBalanced ? 'Balanced' : 'Unbalanced'}</strong></div>
    </div>
  );
};

const JobDetail = ({ jobId }: { jobId: string }) => {
  const client = useClient();
  const { data } = useData(() => client.call('getJob', { jobId }), [jobId]);
  const { data: diag } = useData(() => client.call('dispatchDiagnostics', { jobId }), [jobId]);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const refund = useAction(() => client.call('refundJob', { jobId, amount: Math.round(Number(amount) * 100), reason }));
  const cancel = useAction(() => client.call('cancelJob', { jobId, reason: reason || 'Cancelled by operations' }));
  if (!data) return <div className="skeleton" style={{ height: 240 }} />;
  const job = data.job as Job;
  const payment = (data as { payment?: { state: string; amount: number; refunded: number; processorRef?: string } }).payment;
  return (
    <div className="panel">
      <div className="job-detail-head">
        <div>
          <h3>{job.ref} · {serviceById(job.serviceId)?.name}</h3>
          <div className="small muted">{job.pickup.label} → {job.dropoff.label} · {vehicleLabel(job.price.vehicle)} · {job.route.distanceKm} km</div>
        </div>
        <StateBadge state={job.state} />
      </div>
      <div className="grid-2">
        <section>
          <h4>Lifecycle</h4>
          <Timeline events={data.events} />
        </section>
        <section className="stack">
          <h4>Money</h4>
          <table className="lines"><tbody>
            <tr><td>Customer total</td><td className="r"><Money pence={job.price.total} /></td></tr>
            <tr><td>Driver earnings</td><td className="r"><Money pence={job.price.driverEarnings} /></td></tr>
            <tr><td>Platform fee</td><td className="r"><Money pence={job.price.platformFee} /></td></tr>
            <tr><td>Payment</td><td className="r">{payment ? `${payment.state}${payment.refunded ? `, refunded ${(payment.refunded / 100).toFixed(2)}` : ''}` : 'none'}</td></tr>
          </tbody></table>
          <h4>Dispatch eligibility</h4>
          {!diag?.length ? <p className="small muted">No drivers registered.</p> : (
            <ul className="plain small">
              {diag.map((d) => <li key={d.driverId}><strong>{d.name}</strong>: {d.eligible ? `eligible, ${d.distanceKm} km away` : d.reasons.join(', ').replace(/_/g, ' ')}</li>)}
            </ul>
          )}
          {job.evidence.length ? (<><h4>Evidence</h4><ul className="plain small">{job.evidence.map((e) => <li key={e.id}>{e.kind.replace(/_/g, ' ')}: {e.note}{e.fileName ? ` (${e.fileName})` : ''}</li>)}</ul></>) : null}
          <h4>Actions</h4>
          <Field label="Reason (recorded in the audit log)">{(id) => <input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          {payment && (payment.state === 'captured' || payment.state === 'partially_refunded') ? (
            <div className="row">
              <Field label="Refund £">{(id) => <input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={((payment.amount - payment.refunded) / 100).toFixed(2)} />}</Field>
              <Button variant="secondary" busy={refund.busy} onClick={() => refund.run()}>Issue refund</Button>
            </div>
          ) : null}
          {!['CLOSED', 'CANCELLED', 'REFUNDED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'DELIVERED', 'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION'].includes(job.state) ? (
            <Button variant="danger" busy={cancel.busy} onClick={() => cancel.run()}>Cancel job and void payment hold</Button>
          ) : null}
          <ErrorNote error={refund.error ?? cancel.error} />
        </section>
      </div>
    </div>
  );
};

const Jobs = () => {
  const client = useClient();
  const { data: jobs } = useData(() => client.call('adminListJobs'), []);
  const [sel, setSel] = useState<string>();
  if (!jobs) return <div className="skeleton" style={{ height: 200 }} />;
  if (!jobs.length) return <Empty title="No jobs yet">Switch to Customer and book one.</Empty>;
  return (
    <div className="stack">
      <div className="scroll">
        <table className="table stack-table">
          <thead><tr><th>Job</th><th>Service</th><th>Route</th><th>Status</th><th>Total</th><th>Created</th></tr></thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className={sel === j.id ? 'on' : ''}>
                <td><button className="link" onClick={() => setSel(j.id)}>{j.ref}</button></td>
                <td>{serviceById(j.serviceId)?.name}</td>
                <td>{j.pickup.label.split(',')[0]} → {j.dropoff.label.split(',')[0]}</td>
                <td><StateBadge state={j.state} /></td>
                <td><Money pence={j.price.total} /></td>
                <td>{fmtDateTime(j.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sel ? <JobDetail jobId={sel} /> : <p className="small muted">Select a job to see its lifecycle, dispatch reasoning and money.</p>}
    </div>
  );
};

const Drivers = () => {
  const client = useClient();
  const { data } = useData(() => client.call('adminListDrivers'), []);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const review = useAction((driverId: string, decision: 'approved' | 'rejected') => client.call('reviewDriver', { driverId, decision, note: notes[driverId] || (decision === 'approved' ? 'Documents checked against originals' : '') }));
  if (!data) return <div className="skeleton" style={{ height: 200 }} />;
  if (!data.length) return <Empty title="No drivers registered" />;
  const order = { pending_review: 0, onboarding: 1, approved: 2, rejected: 3, suspended: 4 } as const;
  return (
    <div className="stack">
      <ErrorNote error={review.error} />
      {[...data].sort((a, b) => order[a.profile.status] - order[b.profile.status]).map(({ profile: d, user }) => (
        <article key={d.id} className="panel driver-row">
          <div>
            <strong>{user.name}</strong> <span className={`badge badge-${d.status === 'approved' ? 'ok' : d.status === 'pending_review' ? 'warn' : d.status === 'rejected' ? 'bad' : 'muted'}`}>{d.status.replace('_', ' ')}</span>
            <div className="small muted">{user.email}{d.vehicle ? ` · ${vehicleLabel(d.vehicle.vehicleClass)} ${d.vehicle.registration}` : ''}{d.licenceNumber ? ` · licence ${d.licenceNumber}` : ''}{d.online ? ' · online' : ''}</div>
            {d.documents.length ? <div className="small">Documents: {d.documents.map((x) => `${x.kind.replace(/_/g, ' ')} (${x.reference})`).join(', ')}</div> : <div className="small muted">No documents submitted yet.</div>}
            {d.review ? <div className="small muted">Reviewed {fmtDateTime(d.review.at)}: {d.review.note}</div> : null}
          </div>
          {d.status === 'pending_review' ? (
            <div className="review-actions">
              <Field label="Review note">{(id) => <input id={id} value={notes[d.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [d.id]: e.target.value }))} placeholder="Documents checked against originals" />}</Field>
              <div className="row">
                <Button busy={review.busy} onClick={() => review.run(d.id, 'approved')}>Approve</Button>
                <Button variant="danger" busy={review.busy} onClick={() => review.run(d.id, 'rejected')}>Reject</Button>
              </div>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
};

const Ledger = () => {
  const client = useClient();
  const { data } = useData(() => client.call('ledger'), []);
  const payouts = useAction(() => client.call('runPayouts'));
  const [result, setResult] = useState<string>();
  if (!data) return <div className="skeleton" style={{ height: 200 }} />;
  const tb = data.trialBalance;
  return (
    <div className="stack">
      <div className="row between">
        <h3>Trial balance · {tb.balanced ? 'balanced' : 'UNBALANCED'}</h3>
        <Button variant="secondary" busy={payouts.busy} onClick={async () => { const r = await payouts.run(); if (r) setResult(r.length ? `Paid ${r.length} driver${r.length > 1 ? 's' : ''} (sandbox).` : 'Nothing owed to drivers.'); }}>Run driver payouts</Button>
      </div>
      {result ? <p className="note">{result}</p> : null}
      <ErrorNote error={payouts.error} />
      <div className="scroll">
        <table className="table">
          <thead><tr><th>Account</th><th className="r">Debits</th><th className="r">Credits</th><th className="r">Balance</th></tr></thead>
          <tbody>
            {tb.rows.map((r) => <tr key={r.account}><td>{r.name} <span className="muted small">{LEDGER_ACCOUNTS[r.account].type}</span></td><td className="r"><Money pence={r.debit} /></td><td className="r"><Money pence={r.credit} /></td><td className="r"><Money pence={r.balance} /></td></tr>)}
            <tr className="strong"><td>Totals</td><td className="r"><Money pence={tb.totalDebit} /></td><td className="r"><Money pence={tb.totalCredit} /></td><td /></tr>
          </tbody>
        </table>
      </div>
      <h3>Journal</h3>
      {!data.entries.length ? <Empty title="No journal entries yet">Entries post when a delivery is confirmed and payment is captured. Authorisations are not cash.</Empty> : (
        <div className="journal">
          {data.entries.map((e) => (
            <div key={e.id} className="entry">
              <div className="small"><strong>{e.memo}</strong> <span className="muted">· {e.source} · {fmtDateTime(e.createdAt)}</span></div>
              <table className="lines"><tbody>
                {e.lines.map((l, i) => <tr key={i}><td>{LEDGER_ACCOUNTS[l.account].name}</td><td className="r">{l.debit ? <Money pence={l.debit} /> : ''}</td><td className="r">{l.credit ? <Money pence={l.credit} /> : ''}</td></tr>)}
              </tbody></table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const Audit = () => {
  const client = useClient();
  const { data } = useData(() => client.call('auditLog'), []);
  if (!data) return <div className="skeleton" style={{ height: 200 }} />;
  return (
    <div className="scroll">
      <table className="table">
        <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>
          {data.map((a) => <tr key={a.id}><td>{fmtDateTime(a.at)}</td><td>{a.actorRole}</td><td>{a.action}</td><td className="small">{a.target}</td><td className="small">{a.details ? JSON.stringify(a.details) : ''}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
};

export const AdminApp = () => {
  const [tab, setTab] = useState<'jobs' | 'drivers' | 'ledger' | 'audit'>('jobs');
  return (
    <div className="stack">
      <Overview />
      <nav className="subnav" aria-label="Admin">
        {(['jobs', 'drivers', 'ledger', 'audit'] as const).map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ jobs: 'Jobs & dispatch', drivers: 'Driver verification', ledger: 'Ledger & payouts', audit: 'Audit log' }[t]}</button>
        ))}
      </nav>
      {tab === 'jobs' ? <Jobs /> : tab === 'drivers' ? <Drivers /> : tab === 'ledger' ? <Ledger /> : <Audit />}
    </div>
  );
};
