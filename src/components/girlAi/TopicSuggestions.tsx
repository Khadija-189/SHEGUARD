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
      <h2 className="mb-2 font-semibold">Suggested topics</h2>
      <ul className="flex flex-wrap gap-2">
        {SUGGESTED_TOPICS.map((topic) => (
          <li key={topic}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(topic)}
              className="rounded-full border border-plum-700 bg-white px-3 py-1 text-sm"
            >
              {topic}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
