import { useEffect, useState } from 'react';
import { db } from '@/data/db';
import type { TrainingItemRecord } from '@/data/models';
import { PositionDrill } from '@/features/training/PositionDrill';
import { gradeItem } from '@/services/training';
import { Button, Loading } from '@/ui/primitives';

/**
 * Queue order: due cards first (most lapses first), then cards that were
 * missed recently, then new cards; "drill all" adds everything else.
 */
export function RepertoireTrainer({ repertoireId, mode, onExit }: { repertoireId: string | null; mode: 'due' | 'all'; onExit: () => void }) {
  const [queue, setQueue] = useState<TrainingItemRecord[] | null>(null);
  const [i, setI] = useState(0);
  const [score, setScore] = useState({ done: 0, correct: 0 });
  useEffect(() => {
    void (async () => {
      const chapters = repertoireId ? new Set(await db.chapters.where('repertoireId').equals(repertoireId).primaryKeys()) : null;
      const now = Date.now();
      const items = (await db.trainingItems.where('kind').equals('repertoire').toArray()).filter((x) => !x.suspended && (!chapters || chapters.has(x.refId)));
      const due = items.filter((x) => x.due <= now && x.srs.reviews > 0).sort((a, b) => b.srs.lapses - a.srs.lapses || a.due - b.due);
      const fresh = items.filter((x) => x.srs.reviews === 0).sort((a, b) => a.context.length - b.context.length);
      const rest = items.filter((x) => x.due > now && x.srs.reviews > 0).sort((a, b) => a.srs.interval - b.srs.interval);
      setQueue(mode === 'due' ? [...due, ...fresh.slice(0, 20)] : [...due, ...fresh, ...rest]);
    })();
  }, [repertoireId, mode]);
  if (!queue) return <div className="p-4"><Loading /></div>;
  const item = queue[i];
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-rule px-4 py-2 text-sm">
        <span>Repertoire practice · {Math.min(i + 1, queue.length)} of {queue.length}</span>
        <span className="flex items-center gap-3"><span className="text-xs text-ink-3 tabular">{score.correct}/{score.done} correct</span><Button size="sm" variant="ghost" onClick={onExit}>Finish</Button></span>
      </div>
      <div className="min-h-0 flex-1">
        {item ? (
          <PositionDrill
            item={item}
            onDone={async (grade, correct, ms) => {
              await gradeItem(item, grade, correct, ms);
              setScore((s) => ({ done: s.done + 1, correct: s.correct + (correct ? 1 : 0) }));
              if (!correct) setQueue((q) => (q ? [...q, { ...item }] : q)); // missed cards come back at the end of this session
              setI((x) => x + 1);
            }}
          />
        ) : (
          <div className="p-6">
            <p className="font-medium">Session complete: {score.correct} of {score.done} correct.</p>
            <Button className="mt-3" onClick={onExit}>Back to repertoires</Button>
          </div>
        )}
      </div>
    </div>
  );
}
