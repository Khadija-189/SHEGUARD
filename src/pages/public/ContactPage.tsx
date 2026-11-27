import { Alert, Card } from '../../components/ui';
import { PageBody, PageHero, StatusBadge } from '../../components/public';

/** Placeholder address; replace with the real support inbox before launch. */
export const CONTACT_EMAIL = 'hello@sheguard.app';

export default function ContactPage() {
  return (
    <>
      <PageHero title="Contact" intro="Questions, feedback or partnership ideas are welcome." />
      <PageBody>
        <Card title="Email us">
          <p className="text-sm">
            Write to{' '}
            <a className="font-semibold underline" href={`mailto:${CONTACT_EMAIL}?subject=SHEGUARD%20enquiry`}>
              {CONTACT_EMAIL}
            </a>
            . This opens your own email app.
          </p>
        </Card>
        <Card as="div">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">Contact form</h2>
            <StatusBadge status="awaiting" />
          </div>
          <p className="mt-2 text-sm">
            An in-page contact form is awaiting backend configuration, so no form is shown and no message can be sent from this page. Use the email link above.
          </p>
        </Card>
        <Alert variant="warning">This address is not monitored for emergencies. In danger, call your local emergency number.</Alert>
      </PageBody>
    </>
  );
}
