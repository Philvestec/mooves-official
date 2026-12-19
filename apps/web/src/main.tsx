import { SERVICES, type Role } from '@mooves/core';
import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminApp } from './admin';
import { createHttpClient, createSandboxClient, SANDBOX_PERSONAS, type MoovesClient } from './client';
import { CustomerApp } from './customer';
import { DriverApp } from './driver';
import { Button, ClientContext, ErrorNote, Field, Logo, useAction } from './ui';
import './styles.css';

const apiUrl = import.meta.env.VITE_MOOVES_API_URL as string | undefined;
type Sandbox = ReturnType<typeof createSandboxClient>;
type Http = ReturnType<typeof createHttpClient>;
const client: Sandbox | Http = apiUrl ? createHttpClient(apiUrl, SERVICES.map(({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence }) => ({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence }))) : createSandboxClient();

const ROLES: Role[] = ['customer', 'driver', 'admin'];
const ROLE_LABEL: Record<Role, string> = { customer: 'Customer', driver: 'Driver', admin: 'Operations' };

const roleFromHash = (): Role | undefined => {
  const h = location.hash.replace('#', '');
  return (ROLES as string[]).includes(h) ? (h as Role) : undefined;
};

const SignIn = ({ http }: { http: Http }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('customer');
  const act = useAction(() => (mode === 'login' ? http.login(email, password, role) : http.register({ email, name, password, role: role === 'admin' ? 'customer' : role })));
  return (
    <form className="panel signin" onSubmit={(e) => { e.preventDefault(); act.run(); }}>
      <h1>{mode === 'login' ? 'Sign in to Mooves' : 'Create your account'}</h1>
      <Field label="I am a">{(id) => <select id={id} value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="customer">Customer</option><option value="driver">Driver</option>{mode === 'login' ? <option value="admin">Operations</option> : null}</select>}</Field>
      {mode === 'register' ? <Field label="Full name">{(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}</Field> : null}
      <Field label="Email">{(id) => <input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />}</Field>
      <Field label="Password" hint={mode === 'register' ? 'At least 10 characters' : undefined}>{(id) => <input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}</Field>
      <ErrorNote error={act.error} />
      <Button busy={act.busy} type="submit">{mode === 'login' ? 'Sign in' : 'Create account'}</Button>
      <Button variant="ghost" type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'New to Mooves? Create an account' : 'Have an account? Sign in'}</Button>
    </form>
  );
};

const App = ({ c }: { c: Sandbox | Http }) => {
  const session = useSyncExternalStore((fn) => c.subscribe(fn), () => c.session());
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    const apply = () => {
      const r = roleFromHash();
      if (r && r !== c.session()?.role) c.switchRole(r);
    };
    apply();
    addEventListener('hashchange', apply);
    return () => removeEventListener('hashchange', apply);
  }, [c]);
  const role = session?.role;
  const roles: Role[] = c.mode === 'sandbox' ? ROLES : (session?.user.roles ?? []);
  return (
    <ClientContext.Provider value={c as MoovesClient}>
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="#customer" aria-label="Mooves home"><Logo /><span>MOOVES</span></a>
          {session ? (
            <nav className="roles" aria-label="Switch app">
              {roles.map((r) => (
                <a key={r} href={`#${r}`} className={r === role ? 'on' : ''} aria-current={r === role ? 'page' : undefined}>{ROLE_LABEL[r]}</a>
              ))}
            </nav>
          ) : null}
          <div className="who">
            {session ? <span className="small">{session.user.name}</span> : null}
            {c.mode === 'api' && session ? <Button variant="ghost" onClick={() => (c as Http).logout()}>Sign out</Button> : null}
          </div>
        </div>
      </header>
      {c.mode === 'sandbox' ? (
        <div className="sandbox-bar">
          <div className="top-inner">
            <span><strong>Preview sandbox.</strong> The real Mooves engines run in your browser with sandbox accounts ({SANDBOX_PERSONAS.map((p) => p.name.split(' ')[0]).join(', ')}). Payments never move money; data stays on this device.</span>
            {confirmReset ? (
              <span className="row">
                <span className="small">Erase all sandbox jobs and accounts?</span>
                <Button variant="danger" onClick={() => { (c as Sandbox).reset(); setConfirmReset(false); }}>Erase</Button>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>Keep</Button>
              </span>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmReset(true)}>Reset sandbox</Button>
            )}
          </div>
        </div>
      ) : null}
      <main className="page">
        {!session ? <SignIn http={c as Http} /> : role === 'customer' ? <CustomerApp key="c" /> : role === 'driver' ? <DriverApp key="d" /> : <AdminApp key="a" />}
      </main>
      <footer className="foot">
        <div className="top-inner small">
          <span>Mooves · move anything, verified, priced and tracked.</span>
          <span className="muted">London coverage · v0.1 vertical slice</span>
        </div>
      </footer>
    </ClientContext.Provider>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App c={client} />
  </StrictMode>,
);
