import type { VILLAGE_RESEARCH } from './village-research-kit';

/**
 * Physical village research: force models, native certificates and the static-support proof. The game
 * ships authored films (`VillageCinematic`) and never loads it, so nothing the game imports may import
 * the kit. A test or script that builds a 'physical' village imports `village-research-kit` first.
 */
export type VillageResearch = typeof VILLAGE_RESEARCH;
let kit: VillageResearch | undefined;
export function provideVillageResearch(research: VillageResearch): void { kit = research; }
export function villageResearch(): VillageResearch {
  if (!kit) throw new Error('Physical village research is not loaded: import src/view/village-research-kit');
  return kit;
}
