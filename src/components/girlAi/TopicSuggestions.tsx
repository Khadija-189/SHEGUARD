import { focusRing } from '../ui';

export const SUGGESTED_TOPICS = [
  'Period pain and cycle questions',
  'PCOS basics',
  'Reproductive health questions',
  'Feeling anxious or low',
  'Family and relationship stress',
  'Harassment or online threats',
] as const;
interface Props {
  onPick: (topic: string) => void;
  disabled?: boolean;
}
export default function TopicSuggestions({ onPick, disabled }: Props) {
  return (
    <section aria-label="Suggested topics">
      <h2 className="mb-2 font-bold text-brand-800">Suggested topics</h2>
      <ul className="flex flex-wrap gap-2">
        {SUGGESTED_TOPICS.map((topic) => (
          <li key={topic}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(topic)}
              className={`min-h-[44px] rounded-full border border-brand-700 bg-white px-3 py-1 text-sm text-brand-700 hover:bg-blush-100 disabled:opacity-60 ${focusRing}`}
            >
              {topic}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
