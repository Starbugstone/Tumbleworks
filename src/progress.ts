import { saveKey } from './demo';
import type { Gold } from './rewards/gold';
const KEY = saveKey('tumbleworks.progress.v1');
/** `best` holds only what a completed level does not already say: two or three gold marbles, by level ID. */
interface Progress { completed: string[]; muted: boolean; current: string | null; best?: Record<string, Gold>; trim?: string; poured?: number; looked?: number }
let memory: Progress = { completed: [], muted: false, current: null };
let unsaved = false;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function read(): Progress {
  if (unsaved) return memory;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!isRecord(parsed)) return memory;
    const best = isRecord(parsed.best) ? Object.entries(parsed.best).filter((entry): entry is [string, Gold] => entry[1] === 1 || entry[1] === 2 || entry[1] === 3) : [];
    const { best: _, ...rest } = parsed;
    memory = {
      // Fields written by a newer version stay in the save.
      ...rest,
      ...(best.length && { best: Object.fromEntries(best) }),
      completed: Array.isArray(parsed.completed) ? parsed.completed.filter((id): id is string => typeof id === 'string').slice(0, 1000) : [],
      muted: parsed.muted === true,
      current: typeof parsed.current === 'string' ? parsed.current : null,
    };
  } catch { /* Keep this session playable when storage is unavailable. */ }
  return memory;
}
function write(progress: Progress): void {
  memory = progress;
  try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { unsaved = true; }
}
export const isCompleted = (id: string): boolean => read().completed.includes(id);
export const completedLevels = (): readonly string[] => [...read().completed];
/** Records a win and keeps the best result; a poorer replay changes nothing. */
export function markCompleted(id: string, gold: Gold = 1): void {
  const progress = read();
  const better = gold > (progress.best?.[id] ?? 1);
  if (progress.completed.includes(id) && !better) return;
  write({
    ...progress,
    completed: progress.completed.includes(id) ? progress.completed : [...progress.completed, id],
    ...(better && { best: { ...progress.best, [id]: gold } }),
  });
}
const goldIn = ({ completed, best }: Progress, id: string): Gold | 0 => completed.includes(id) ? best?.[id] ?? 1 : 0;
/** Gold marbles earned on a level: 0 until it is solved, and 1 for a win from before they were counted. */
export const goldFor = (id: string): Gold | 0 => goldIn(read(), id);
export function goldTotal(ids: readonly string[]): number {
  const progress = read();
  return ids.reduce((sum, id) => sum + goldIn(progress, id), 0);
}
export const currentLevel = (): string | null => read().current;
export const selectLevel = (id: string): void => write({ ...read(), current: id });
/** The machine trim picked at the marble jar, by ID. */
export const chosenTrim = (): string | null => { const { trim } = read(); return typeof trim === 'string' ? trim : null; };
export const chooseTrim = (trim: string): void => write({ ...read(), trim });
/** How many gold marbles the jar has already shown the player; a save from before the jar has shown none. */
export const pouredGold = (): number => { const { poured } = read(); return typeof poured === 'number' && poured >= 0 ? poured : 0; };
export const pourGold = (poured: number): void => { if (poured !== pouredGold()) write({ ...read(), poured }); };
/** The marbles in the jar when its finishes were last looked at: a finish opened since then makes it glow. */
export const lookedGold = (): number => { const { looked } = read(); return typeof looked === 'number' && looked >= 0 ? looked : 0; };
export const lookAtGold = (looked: number): void => { if (looked !== lookedGold()) write({ ...read(), looked }); };
export const isMuted = (): boolean => read().muted;
export const setMuted = (muted: boolean): void => write({ ...read(), muted });
