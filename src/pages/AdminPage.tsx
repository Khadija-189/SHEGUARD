import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, EmptyState, ErrorState, FormField, LoadingState, Modal, PageHeader, controlClass, focusRing } from '../components/ui';
import { useAuth } from '../store/AuthContext';
import type { ApiClientResult, ApiError } from '../services/apiClient';
import * as admin from '../services/adminService';
import type { AdminUser, Role, TicketStatus } from '../services/adminService';

type Section = 'overview' | 'users' | 'resources' | 'flags' | 'plans' | 'analytics' | 'tickets';
const SECTIONS: { id: Section; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'resources', label: 'Resources' },
  { id: 'flags', label: 'Feature flags' },
  { id: 'plans', label: 'Plans' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'tickets', label: 'Support tickets' },
];

type Load<T> = { state: 'loading' } | { state: 'error'; error: ApiError } | { state: 'ready'; data: T };

function useLoad<T>(fn: () => Promise<ApiClientResult<T>>, deps: unknown[]): [Load<T>, () => void] {
  const [s, setS] = useState<Load<T>>({ state: 'loading' });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setS({ state: 'loading' });
    void fn().then((r) => {
      if (live) setS(r.ok ? { state: 'ready', data: r.data } : { state: 'error', error: r.error });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [s, () => setN((x) => x + 1)];
}

function Async<T>({ load, retry, children }: { load: Load<T>; retry: () => void; children: (d: T) => React.ReactNode }) {
  if (load.state === 'loading') return <LoadingState />;
  if (load.state === 'error')
    return (
      <ErrorState
        title="Could not load this section"
        description={admin.adminErrorMessage(load.error)}
        action={<Button variant="secondary" onClick={retry}>Try again</Button>}
      />
    );
  return <>{children(load.data)}</>;
}

function ServiceBadge({ state }: { state?: string }) {
  if (state === 'configured') return <Badge variant="success">configured</Badge>;
  if (state === 'unreachable') return <Badge variant="error">unreachable</Badge>;
  return <Badge variant="warning">not_configured</Badge>;
}

function Overview() {
  const [load, retry] = useLoad(() => admin.getAdminHealth(), []);
  return (
    <Async load={load} retry={retry}>
      {(h) => (
        <Card title="System health" className="space-y-3">
          <ul className="space-y-1" data-testid="health-services">
            {Object.entries(h.services).map(([name, state]) => (
              <li key={name} className="flex items-center justify-between gap-2">
                <span>{name}</span>
                <ServiceBadge state={state} />
              </li>
            ))}
            <li className="flex items-center justify-between gap-2">
              <span>scheduler</span>
              <ServiceBadge state={h.scheduler} />
            </li>
          </ul>
          <p>
            Database reachability:{' '}
            <Badge variant={h.databaseReachability === 'reachable' ? 'success' : 'error'}>{h.databaseReachability}</Badge>
          </p>
          <p data-testid="last-cron">
            Last check-in job run:{' '}
            {h.lastCheckInRun ? `${h.lastCheckInRun.at} (${h.lastCheckInRun.outcome})` : 'never run'}
          </p>
          {h.version && <p className="text-sm">Version {h.version}</p>}
        </Card>
      )}
    </Async>
  );
}

const PAGE_SIZE = 20;
type Pending = { user: AdminUser; action: 'suspend' | 'reactivate' } | { user: AdminUser; action: 'role'; role: Role };

function Users() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [load, retry] = useLoad(() => admin.listUsers(query, PAGE_SIZE, offset), [query, offset]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [roleDraft, setRoleDraft] = useState<Record<string, Role>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    const { user } = pending;
    const res =
      pending.action === 'role'
        ? await admin.changeUserRole(user.id, pending.role)
        : pending.action === 'suspend'
          ? await admin.suspendUser(user.id)
          : await admin.reactivateUser(user.id);
    setBusy(false);
    setPending(null);
    if (res.ok) {
      setNotice(`Updated ${user.email}.`);
      retry();
    } else {
      setNotice(null);
      setError(admin.adminErrorMessage(res.error));
    }
  };

  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          setQuery(q);
        }}
        role="search"
      >
        <FormField label="Search by email prefix">
          <input className={controlClass} value={q} onChange={(e) => setQ(e.target.value)} />
        </FormField>
        <Button type="submit">Search</Button>
      </form>
      {error && <div data-testid="users-error"><Alert variant="error">{error}</Alert></div>}
      {notice && <Alert variant="success">{notice}</Alert>}
      <Async load={load} retry={retry}>
        {(page) =>
          page.users.length === 0 ? (
            <EmptyState title="No users found" />
          ) : (
            <Card className="space-y-2">
              <p className="text-sm">
                Showing {page.offset + 1}-{page.offset + page.users.length} of {page.total}
              </p>
              <ul className="space-y-2">
                {page.users.map((u) => {
                  const draft = roleDraft[u.id] ?? u.role;
                  return (
                    <li key={u.id} className="rounded-lg border border-brand-700 bg-white p-3" data-testid={`user-${u.id}`}>
                      <p className="break-words font-semibold">{u.email}</p>
                      <p className="text-sm">
                        Role: {u.role} · Status: {u.status} · Email {u.emailVerified ? 'verified' : 'not verified'} · Joined {u.createdAt.slice(0, 10)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {u.status === 'suspended' ? (
                          <Button variant="secondary" onClick={() => setPending({ user: u, action: 'reactivate' })}>Reactivate</Button>
                        ) : (
                          <Button variant="danger" onClick={() => setPending({ user: u, action: 'suspend' })}>Suspend</Button>
                        )}
                        <select
                          aria-label={`Role for ${u.email}`}
                          className={controlClass}
                          value={draft}
                          onChange={(e) => setRoleDraft({ ...roleDraft, [u.id]: e.target.value as Role })}
                        >
                          {admin.ROLES.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                        <Button
                          variant="secondary"
                          disabled={draft === u.role}
                          onClick={() => setPending({ user: u, action: 'role', role: draft })}
                        >
                          Change role
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={page.offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
                <Button variant="secondary" disabled={page.offset + page.users.length >= page.total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button>
              </div>
            </Card>
          )
        }
      </Async>
      <Modal
        open={pending !== null}
        title="Confirm change"
        onClose={() => setPending(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void confirm()}>Confirm</Button>
          </>
        }
      >
        {pending && (
          <p>
            {pending.action === 'suspend' && `Suspend ${pending.user.email}? Their sessions will be ended.`}
            {pending.action === 'reactivate' && `Reactivate ${pending.user.email}?`}
            {pending.action === 'role' && `Change ${pending.user.email} to role "${pending.role}"? Their sessions will be ended.`}
          </p>
        )}
      </Modal>
    </div>
  );
}

function Resources() {
  const [load, retry] = useLoad(() => admin.getResourcesSummary(), []);
  return (
    <Async load={load} retry={retry}>
      {(r) => (
        <Card title="Resource directory (server)" className="space-y-2">
          <p data-testid="resource-counts">
            Total {r.counts.total} · Verified {r.counts.verified} · Unverified {r.counts.unverified}
          </p>
          {r.counts.total === 0 && <p className="text-sm">The server directory is empty until it is seeded or entries are added.</p>}
          <p>
            <Link to="/resources-admin" className={`font-semibold text-brand-700 underline ${focusRing}`}>
              Manage resources
            </Link>
          </p>
        </Card>
      )}
    </Async>
  );
}

const FLAG_KEY = /^[a-z0-9_.-]{1,64}$/;
function Flags() {
  const [load, retry] = useLoad(() => admin.listFlags(), []);
  const [key, setKey] = useState('');
  const [desc, setDesc] = useState('');
  const [error, setError] = useState<string | null>(null);
  const run = async (p: Promise<ApiClientResult<unknown>>) => {
    const res = await p;
    if (res.ok) {
      setError(null);
      retry();
    } else setError(admin.adminErrorMessage(res.error));
  };
  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!FLAG_KEY.test(key)) {
            setError('Flag key must be 1-64 characters: a-z, 0-9, dot, dash or underscore.');
            return;
          }
          void run(admin.putFlag(key, false, desc.trim() || undefined)).then(() => {
            setKey('');
            setDesc('');
          });
        }}
      >
        <FormField label="New flag key">
          <input className={controlClass} value={key} onChange={(e) => setKey(e.target.value)} />
        </FormField>
        <FormField label="Description (optional)">
          <input className={controlClass} value={desc} onChange={(e) => setDesc(e.target.value)} />
        </FormField>
        <Button type="submit">Create flag (off)</Button>
      </form>
      <Async load={load} retry={retry}>
        {({ flags }) =>
          flags.length === 0 ? (
            <EmptyState title="No feature flags yet" />
          ) : (
            <ul className="space-y-2">
              {flags.map((f) => (
                <li key={f.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-700 bg-white p-3">
                  <div>
                    <p className="font-semibold">{f.key}</p>
                    {f.description && <p className="text-sm">{f.description}</p>}
                    <Badge variant={f.enabled ? 'success' : 'neutral'}>{f.enabled ? 'on' : 'off'}</Badge>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => void run(admin.putFlag(f.key, !f.enabled, f.description ?? undefined))}>
                      {f.enabled ? 'Turn off' : 'Turn on'} {f.key}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        if (window.confirm(`Delete flag "${f.key}"?`)) void run(admin.deleteFlag(f.key));
                      }}
                    >
                      Delete {f.key}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Async>
    </div>
  );
}

function PlanCard({ plan, onSaved }: { plan: admin.PlanRow; onSaved: () => void }) {
  const [ai, setAi] = useState(String(plan.girlAiDailyLimit));
  const [contacts, setContacts] = useState(String(plan.maxContacts));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    const a = Number(ai);
    const c = Number(contacts);
    if (!Number.isInteger(a) || !Number.isInteger(c) || a < 0 || c < 0) {
      setMsg({ ok: false, text: 'Limits must be whole numbers, 0 or more.' });
      return;
    }
    const res = await admin.updatePlanLimits(plan.name, { girlAiDailyLimit: a, maxContacts: c });
    if (res.ok) {
      setMsg({ ok: true, text: 'Limits saved.' });
      onSaved();
    } else setMsg({ ok: false, text: admin.adminErrorMessage(res.error) });
  };
  return (
    <Card title={plan.name} className="space-y-2" data-testid={`admin-plan-${plan.name}`}>
      <p>Billing: not configured – no payments are taken</p>
      <FormField label={`Girl AI daily limit (${plan.name})`}>
        <input className={controlClass} inputMode="numeric" value={ai} onChange={(e) => setAi(e.target.value)} />
      </FormField>
      <FormField label={`Max trusted contacts (${plan.name})`}>
        <input className={controlClass} inputMode="numeric" value={contacts} onChange={(e) => setContacts(e.target.value)} />
      </FormField>
      <Button onClick={() => void save()}>Save limits for {plan.name}</Button>
      {msg && <Alert variant={msg.ok ? 'success' : 'error'}>{msg.text}</Alert>}
    </Card>
  );
}

function Plans() {
  const [load, retry] = useLoad(() => admin.listPlans(), []);
  return (
    <Async load={load} retry={retry}>
      {({ plans }) =>
        plans.length === 0 ? (
          <EmptyState title="No plans returned" />
        ) : (
          <div className="space-y-3">
            {plans.map((p) => (
              <PlanCard key={`${p.name}:${p.girlAiDailyLimit}:${p.maxContacts}`} plan={p} onSaved={retry} />
            ))}
          </div>
        )
      }
    </Async>
  );
}

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-2 text-sm">
          <span className="w-24 shrink-0">{r.label}</span>
          <span className="h-3 rounded bg-brand-600" style={{ width: `${(r.value / max) * 60}%`, minWidth: r.value > 0 ? 4 : 0 }} aria-hidden="true" />
          <span>{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Analytics() {
  const [days, setDays] = useState(30);
  const [load, retry] = useLoad(() => admin.getAnalytics(days), [days]);
  return (
    <div className="space-y-3">
      <FormField label="Window">
        <select className={controlClass} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>Last {d} days</option>
          ))}
        </select>
      </FormField>
      <Async load={load} retry={retry}>
        {(a) => (
          <div className="space-y-3" data-testid="analytics">
            <Card title="Accounts" className="space-y-1">
              <p>Total users: {a.users.total}</p>
              <p>Email verified: {a.users.emailVerified}</p>
              <p>Suspended: {a.users.suspended}</p>
              <p>Active sessions: {a.activeSessions}</p>
            </Card>
            <Card title={`Signups per day (last ${a.windowDays} days)`}>
              {a.signupsPerDay.length === 0 ? (
                <p className="text-sm">No signups in this window.</p>
              ) : (
                <Bars rows={a.signupsPerDay.map((s) => ({ label: s.day, value: s.count }))} />
              )}
            </Card>
            <Card title="Behaviour (consented users only)" className="space-y-2">
              <p className="text-sm">Counts include only users who granted analytics consent ({a.behaviour.consentedUsers} users). No per-user data is shown.</p>
              <Bars
                rows={[
                  { label: 'SOS real', value: a.behaviour.sosEventsByMode.real ?? 0 },
                  { label: 'SOS test', value: a.behaviour.sosEventsByMode.test ?? 0 },
                ]}
              />
              <p>Journeys total: {a.behaviour.journeysTotal}</p>
              {Object.keys(a.behaviour.journeysByStatus).length > 0 && (
                <Bars rows={Object.entries(a.behaviour.journeysByStatus).map(([label, value]) => ({ label, value }))} />
              )}
            </Card>
          </div>
        )}
      </Async>
    </div>
  );
}

function Tickets() {
  const [status, setStatus] = useState<TicketStatus | ''>('');
  const [load, retry] = useLoad(() => admin.listTickets(status), [status]);
  const [error, setError] = useState<string | null>(null);
  const change = async (id: string, next: TicketStatus) => {
    const res = await admin.updateTicketStatus(id, next);
    if (res.ok) {
      setError(null);
      retry();
    } else setError(admin.adminErrorMessage(res.error));
  };
  return (
    <div className="space-y-3">
      <FormField label="Filter by status">
        <select className={controlClass} value={status} onChange={(e) => setStatus(e.target.value as TicketStatus | '')}>
          <option value="">All</option>
          {admin.TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </FormField>
      {error && <Alert variant="error">{error}</Alert>}
      <Async load={load} retry={retry}>
        {({ tickets }) =>
          tickets.length === 0 ? (
            <EmptyState title="No tickets" />
          ) : (
            <ul className="space-y-2">
              {tickets.map((t) => (
                <li key={t.id} className="rounded-lg border border-brand-700 bg-white p-3">
                  <p className="break-words font-semibold">{t.subject}</p>
                  <p className="whitespace-pre-wrap break-words text-sm">{t.body}</p>
                  <p className="text-sm">{t.createdAt.slice(0, 10)}</p>
                  <select
                    aria-label={`Status for ${t.subject}`}
                    className={controlClass}
                    value={t.status}
                    onChange={(e) => void change(t.id, e.target.value as TicketStatus)}
                  >
                    {admin.TICKET_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          )
        }
      </Async>
    </div>
  );
}

export default function AdminPage() {
  const { status, user } = useAuth();
  const { section } = useParams();
  const role = user?.role;

  if (status === 'loading') return <main><LoadingState /></main>;
  if (status !== 'signedIn' || !admin.canSeeAdmin(role)) {
    return (
      <main data-testid="admin-denied">
        <Alert variant="error">You do not have access</Alert>
      </main>
    );
  }
  const isAdmin = role === 'admin';
  const visible = isAdmin ? SECTIONS : SECTIONS.filter((s) => s.id === 'tickets');
  const current: Section = visible.find((s) => s.id === section)?.id ?? visible[0]!.id;

  return (
    <main className="space-y-4" data-testid="admin-page">
      <PageHeader title="Admin" />
      <p className="text-sm">The server checks your role on every request; this page only hides what you cannot use.</p>
      <nav aria-label="Admin sections" className="flex flex-wrap gap-2">
        {visible.map((s) => (
          <Link
            key={s.id}
            to={`/admin/${s.id}`}
            aria-current={s.id === current ? 'page' : undefined}
            className={`rounded-full border border-brand-700 px-3 py-1 text-sm ${s.id === current ? 'bg-brand-700 text-white' : 'bg-white'} ${focusRing}`}
          >
            {s.label}
          </Link>
        ))}
      </nav>
      {current === 'overview' && <Overview />}
      {current === 'users' && <Users />}
      {current === 'resources' && <Resources />}
      {current === 'flags' && <Flags />}
      {current === 'plans' && <Plans />}
      {current === 'analytics' && <Analytics />}
      {current === 'tickets' && <Tickets />}
    </main>
  );
}
