import { Alert, Card } from '../../components/ui';
import { PageBody, PageHero } from '../../components/public';
import NoGuaranteedDeliveryNotice from '../../components/common/NoGuaranteedDeliveryNotice';

export default function SafetyPage() {
  return (
    <>
      <PageHero title="Safety" intro="What SHEGUARD can and cannot do, stated plainly." />
      <PageBody>
        <Alert variant="warning">
          In immediate danger, call your local emergency number first. SHEGUARD does not replace emergency services or the police.
        </Alert>
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="What it can do">
            <ul className="list-disc space-y-1 ps-5 text-sm">
              <li>Prepare an SOS message with your location for you to send.</li>
              <li>Keep guidance and emergency numbers available offline.</li>
              <li>Remind you to check in during a journey while the app is open.</li>
            </ul>
          </Card>
          <Card title="What it cannot do">
            <ul className="list-disc space-y-1 ps-5 text-sm">
              <li>Guarantee a message reaches anyone.</li>
              <li>Send alerts automatically or run in the background (needs a native app).</li>
              <li>Contact emergency services on your behalf.</li>
            </ul>
          </Card>
        </div>
        <NoGuaranteedDeliveryNotice />
      </PageBody>
    </>
  );
}
