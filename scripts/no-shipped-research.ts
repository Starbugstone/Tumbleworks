import type { Plugin } from 'vite';

/** Force models and native certificates of the village machines. Films ship with authored motion instead. */
const RESEARCH = /\/src\/(?:view\/(?:village-research-kit|village-axle-rig|gravity-rocker-native|harbour-static-seal|static-(?:proof|support-graph|support-proof)[\w.-]*|axle-[\w-]+)|world\/(?:axle-(?!pose)[\w-]+|pendulum-[\w-]+|gravity-hinge-support|village-(?:axle|pendulum|prefix|program|retained|rolling)))\.ts$/;
export const isVillageResearch = (id: string): boolean => RESEARCH.test(id.replaceAll('\\', '/').split('?')[0]!);

/** Fails the build when the game bundle contains village research: about 120 KB gzipped that no player can run. */
export function noShippedResearch(): Plugin {
  return {
    name: 'no-shipped-village-research',
    apply: 'build',
    generateBundle(_options, bundle) {
      const shipped = Object.values(bundle).flatMap(file => file.type === 'chunk'
        ? Object.entries(file.modules).filter(([id, module]) => module.renderedLength > 0 && isVillageResearch(id)).map(([id]) => id) : []);
      if (shipped.length) this.error(`Village research must stay out of the game; import it through village-research-kit only:\n${shipped.join('\n')}`);
    },
  };
}
