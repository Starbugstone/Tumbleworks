// Importing this module makes physical village research available. Never import it from the game.
import { VillageProgram } from '../world/village-program';
import { VillageAxleRig } from './village-axle-rig';
import { certifyRockerBindings, certifyRockerScene } from './gravity-rocker-native';
import { sealHarbourStatic } from './harbour-static-seal';
import { defaultStaticProofBackend, StaticProofOwner } from './static-proof-owner';
import { assertStaticSupportCertificate } from './static-support-graph';
import { provideVillageResearch } from './village-research';

export const VILLAGE_RESEARCH = {
  VillageProgram, VillageAxleRig, StaticProofOwner, defaultStaticProofBackend, assertStaticSupportCertificate,
  certifyRockerScene, certifyRockerBindings, sealHarbourStatic,
};
provideVillageResearch(VILLAGE_RESEARCH);
