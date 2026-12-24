import { SERVICES, type Role } from '@mooves/core';
import { Component, StrictMode, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './art/art.css';
import { BusinessSection } from './business';
import { createHttpClient, createSandboxClient, type HttpClient, type SandboxClient } from './client';
import { Activity, Profile, Wallet } from './customer/account';
import { Book } from './customer/book';
import { CustomerHome } from './customer/home';
import { JobPage, RequestPage } from './customer/job';
import { DriverEarnings, DriverFind, DriverHome, DriverJob, DriverJobs, DriverProfilePage } from './driver';
import { HelpPage } from './help';
import { OpsSection } from './ops';
import { Auth, isPublic, Website } from './public';
import { go, href, useRoute, type Route } from './route';
import { PreviewBar, Shell } from './shell';
import './styles.css';
import { Button, ClientContext, ToastProvider } from './ui';

const apiUrl = import.meta.env.VITE_MOOVES_API_URL as string | undefined;
const client: SandboxClient | HttpClient = apiUrl ? createHttpClient(apiUrl, SERVICES.map(({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence }) => ({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence }))) : createSandboxClient();

const Screen = ({ role, route }: { role: Role; route: Route }) => {
  const { screen, arg } = route;
  const signOut = () => { if (client.mode === 'api') void (client as HttpClient).logout(); go('#welcome'); };
  if (screen === 'help' && role !== 'admin') return <HelpPage key={arg} refId={arg} />;
  if (screen === 'book' && (role === 'customer' || role === 'business')) return <Book />;
  if (role === 'customer') {
    if (screen === 'job' && arg) return <JobPage key={arg} refId={arg} listHref={href('customer', 'activity')} />;
    if (screen === 'request' && arg) return <RequestPage key={arg} refId={arg} />;
    if (screen === 'activity') return <Activity />;
    if (screen === 'wallet') return <Wallet />;
    if (screen === 'profile') return <Profile onSignOut={signOut} />;
    return <CustomerHome />;
  }
  if (role === 'driver') {
    if (screen === 'job' && arg) return <DriverJob key={arg} refId={arg} />;
    if (screen === 'jobs') return <DriverJobs />;
    if (screen === 'find') return <DriverFind />;
    if (screen === 'earnings') return <DriverEarnings />;
    if (screen === 'profile') return <DriverProfilePage onSignOut={signOut} />;
    return <DriverHome />;
  }
  if (role === 'business') return screen === 'job' && arg ? <JobPage key={arg} refId={arg} listHref={href('business', 'jobs')} /> : <BusinessSection key={`${screen}${arg ?? ''}`} screen={screen} arg={arg} onSignOut={signOut} />;
  return <OpsSection screen={screen} arg={arg} />;
};

class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    return this.state.failed ? <main className="page narrow"><h1>This screen stopped working</h1><p>Your jobs and payments are safe. Reload to carry on.</p><Button onClick={() => location.reload()}>Reload</Button></main> : this.props.children;
  }
}

/** Drivers work in the cab at night, so their app starts dark. Anyone can change it in their profile. */
const useLook = (role?: Role) => {
  const [look, setLook] = useState(() => { try { return localStorage.getItem('mooves.look') ?? 'standard'; } catch { return 'standard'; } });
  useEffect(() => {
    const on = (e: Event) => setLook((e as CustomEvent<string>).detail);
    window.addEventListener('mooves-look', on);
    return () => window.removeEventListener('mooves-look', on);
  }, []);
  useEffect(() => {
    const device = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { const dark = look === 'dark' || (look === 'auto' && device.matches) || (look === 'standard' && role === 'driver'); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; };
    apply();
    device.addEventListener('change', apply);
    return () => device.removeEventListener('change', apply);
  }, [look, role]);
};

const App = () => {
  const session = useSyncExternalStore((fn) => client.subscribe(fn), () => client.session());
  const route = useRoute();
  const sandbox = client.mode === 'sandbox';
  const role = route.role;
  useEffect(() => { if (role && session && role !== session.role) client.switchRole(role); }, [role, session]);
  useLook(role);
  const join = /^join-(customer|driver|business)$/.exec(route.screen)?.[1] as 'customer' | 'driver' | 'business' | undefined;
  const ready = role && session?.role === role;
  return (
    <ClientContext.Provider value={client}>
      <ToastProvider>
        {sandbox ? <PreviewBar role={role} join={join} /> : null}
        <Catch key={`${role}-${route.screen}`}>
          {!role && (isPublic(route.screen) || sandbox) ? <Website screen={join === 'driver' ? 'drivers' : join === 'business' ? 'companies' : route.screen} />
            : ready ? <Shell key={`${role}-${session.user.id}`} role={role} route={route}><Screen role={role} route={route} /></Shell>
              : sandbox ? null : <Auth http={client as HttpClient} join={join} route={route} />}
        </Catch>
      </ToastProvider>
    </ClientContext.Provider>
  );
};

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
