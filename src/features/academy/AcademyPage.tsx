import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { LESSONS } from '@/content/lessons';
import { useDocumentTitle } from '@/app/hooks';
import { PageHeader, Section } from '@/ui/primitives';

export function AcademyPage() {
  useDocumentTitle('Academy');
  const progress = useLiveQuery(async () => Object.fromEntries((await db.lessons.toArray()).map((p) => [p.lessonId, p])), []);
  const levels = ['Beginner', 'Intermediate', 'Advanced'] as const;
  return (
    <div>
      <PageHeader title="Academy" subtitle="Short lessons with positions to try. Reading a lesson and passing its checks are tracked separately." />
      <div className="px-4 md:px-6">
        {levels.map((lv) => (
          <Section key={lv} title={lv}>
            <ol className="divide-y divide-rule border-y border-rule">
              {LESSONS.filter((l) => l.level === lv).map((l) => {
                const p = progress?.[l.id];
                const checks = l.steps.filter((s) => s.type === 'move' || s.type === 'quiz').length;
                return (
                  <li key={l.id} className="flex items-baseline justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <Link to={`/academy/${l.id}`} className="font-medium hover:underline">{l.title}</Link>
                      <p className="text-sm text-ink-2">{l.summary}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs tabular">
                      <div className={p?.completedAt ? 'text-ink' : 'text-ink-3'}>{p ? `read ${Math.min(p.viewedSteps, l.steps.length)}/${l.steps.length}` : `${l.steps.length} steps`}</div>
                      <div className={p?.demonstratedAt ? 'text-good' : 'text-ink-3'}>{p ? `checks ${p.checksPassed}/${checks}` : `${checks} checks`}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Section>
        ))}
      </div>
    </div>
  );
}
