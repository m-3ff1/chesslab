import { db } from '@/data/db';
import { applyEffects, put, del, type Effect } from '@/data/effects';
import type { RepertoireChapterRecord, RepertoireRecord } from '@/data/models';
import { syncRepertoireItems } from '@/domain/repertoire/repertoire';
import { createTree, type MoveTree } from '@/domain/tree/moveTree';
import { newId } from '@/domain/hash';
import { parsePgn } from '@/domain/pgn/parse';
import { writePgn } from '@/domain/pgn/write';

export async function syncItems(repertoireId: string): Promise<number> {
  const rep = await db.repertoires.get(repertoireId);
  if (!rep) return 0;
  const chapters = await db.chapters.where('repertoireId').equals(repertoireId).toArray();
  const existing = await db.trainingItems.where('kind').equals('repertoire').toArray();
  const mine = existing.filter((i) => i.label.startsWith(`${rep.name} — `) || chapters.some((c) => c.id === i.refId));
  const items = syncRepertoireItems(rep, chapters, mine, Date.now());
  const r = await applyEffects([put('trainingItems', ...items)]);
  return r.ok ? items.filter((i) => !i.suspended).length : 0;
}

export async function createRepertoire(name: string, color: 'w' | 'b'): Promise<string> {
  const now = Date.now();
  const rep: RepertoireRecord = { id: newId('rep'), name, color, createdAt: now, updatedAt: now };
  const ch: RepertoireChapterRecord = { id: newId('ch'), repertoireId: rep.id, name: 'Main lines', order: 0, tree: createTree(), updatedAt: now };
  await applyEffects([put('repertoires', rep), put('chapters', ch)]);
  return rep.id;
}

export async function saveChapterTree(ch: RepertoireChapterRecord, tree: MoveTree) {
  const now = Date.now();
  await applyEffects([put('chapters', { ...ch, tree, updatedAt: now }), { kind: 'update', table: 'repertoires', key: ch.repertoireId, changes: { updatedAt: now } }]);
  await syncItems(ch.repertoireId);
}

/** Each game in the PGN becomes a chapter; variations are kept. */
export async function importRepertoirePgn(repertoireId: string, text: string): Promise<{ chapters: number; errors: number }> {
  const { games, errors } = parsePgn(text);
  const existing = await db.chapters.where('repertoireId').equals(repertoireId).count();
  const now = Date.now();
  const chapters: RepertoireChapterRecord[] = games.map((g, i) => ({
    id: newId('ch'),
    repertoireId,
    name: g.headers.Event && g.headers.Event !== '?' ? g.headers.Event : g.headers.Opening ?? `Imported chapter ${existing + i + 1}`,
    order: existing + i,
    tree: g.tree,
    updatedAt: now,
  }));
  await applyEffects([put('chapters', ...chapters)]);
  await syncItems(repertoireId);
  return { chapters: chapters.length, errors: errors.length };
}

export async function exportRepertoirePgn(repertoireId: string): Promise<string> {
  const rep = await db.repertoires.get(repertoireId);
  const chapters = (await db.chapters.where('repertoireId').equals(repertoireId).toArray()).sort((a, b) => a.order - b.order);
  return chapters.map((c) => writePgn({ Event: c.name, Site: 'ChessLab repertoire', White: rep?.color === 'w' ? rep.name : '?', Black: rep?.color === 'b' ? rep.name : '?' }, c.tree, '*')).join('\n');
}

export async function deleteRepertoire(id: string) {
  const chapters = await db.chapters.where('repertoireId').equals(id).primaryKeys();
  const items = (await db.trainingItems.where('kind').equals('repertoire').toArray()).filter((i) => chapters.includes(i.refId)).map((i) => i.id);
  const effects: Effect[] = [del('repertoires', id), del('chapters', ...chapters), del('trainingItems', ...items)];
  await applyEffects(effects);
}
