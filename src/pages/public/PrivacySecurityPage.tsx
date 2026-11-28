import { Card } from '../../components/ui';
import { PageBody, PageHero, StatusBadge } from '../../components/public';

export default function PrivacySecurityPage() {
  return (
    <>
      <PageHero title="Privacy & security" intro="What is stored, where, and what is not built yet." />
      <PageBody>
        <div className="grid gap-4 md:grid-cols-2">
          <Card as="article">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Data stays on your device</h2>
              <StatusBadge status="completed" />
            </div>
            <p className="mt-2 text-sm">Contacts, journeys, incident notes and settings are kept in your browser storage in this version. You can clear them from Settings.</p>
          </Card>
          <Card as="article">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Location is shared only when you act</h2>
              <StatusBadge status="completed" />
            </div>
            <p className="mt-2 text-sm">Your location is read when you use SOS or location features and your browser permission allows it. It is not tracked in the background.</p>
          </Card>
          <Card as="article">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Girl AI conversations</h2>
              <StatusBadge status="awaiting" />
            </div>
            <p className="mt-2 text-sm">When a server and language-model key are configured, your messages are sent to that server to produce a reply. Do not share information you are not comfortable sending.</p>
          </Card>
          <Card as="article">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Accounts, encryption and audit logs</h2>
              <StatusBadge status="awaiting" />
            </div>
            <p className="mt-2 text-sm">Server-side accounts and secure storage are planned for Phase B. Until then there is no account data to protect on a server.</p>
          </Card>
          <Card as="article" data-testid="analytics-disclosure">
            <h2 className="text-lg font-bold">Usage analytics (optional, off by default)</h2>
            <p className="mt-2 text-sm">Only if you are signed in and turn on the Analytics consent in Settings, SHEGUARD records which page names (no query strings) and which features (SOS test run, journey started, Girl AI message sent, cycle record added) you use. Each event stores just the event name, the day and your account id. It never includes message text, location, contacts, or cycle details. Nothing is sent if your browser signals Do Not Track or Global Privacy Control. Administrators see only aggregate counts, and groups smaller than 5 are shown as &quot;&lt;5&quot;. SHEGUARD uses no third-party analytics or advertising trackers. You can revoke consent at any time.</p>
          </Card>
        </div>
      </PageBody>
    </>
  );
}
