import { Card } from '../../components/ui';
import { PageBody, PageHero } from '../../components/public';
import AiDisclosure from '../../components/girlAi/AiDisclosure';
import { FAQ } from './content';

export default function FaqPage() {
  return (
    <>
      <PageHero title="FAQ" intro="Short, honest answers." />
      <PageBody>
        <div className="space-y-3">
          {FAQ.map((item) => (
            <Card as="article" key={item.q}>
              <h2 className="font-display text-lg font-bold">{item.q}</h2>
              <p className="mt-1 text-sm">{item.a}</p>
            </Card>
          ))}
          <Card as="article">
            <h2 className="font-display text-lg font-bold">Are my Girl AI messages sent anywhere?</h2>
            <AiDisclosure variant="faq" className="mt-1 text-sm" />
          </Card>
        </div>
      </PageBody>
    </>
  );
}
