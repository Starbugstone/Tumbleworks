import { CAMPAIGN } from '../../src/campaign';
import { worldProgress, type WorldChapter } from '../../src/world/progression';

/** Every stop of one village built. A village authored before its rounds are registered borrows stand-in levels. */
export function builtChapter(chapter: number, stops = 10): WorldChapter {
  const levels = [...CAMPAIGN.map(({ id, kind }) => ({ id, kind }))];
  for (let i = levels.length; i < (chapter + 1) * 30; i++) levels.push({ id: `stand-in-${i}`, kind: (['conveyor', 'loop', 'tube'] as const)[i % 3]! });
  return worldProgress(levels, new Set(levels.slice(0, chapter * 30 + stops * 3).map(level => level.id))).chapters[chapter]!;
}
