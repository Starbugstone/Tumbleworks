/**
 * Where the pretend ad break may run (docs/breaks.md): only the exact preprod host or a development server, and only when
 * the address asks. This file is all that players receive; the rest is a chunk of its own. Names say "break" because ad
 * blockers hide what says "ad".
 */
export const previewAsked = (at: Pick<Location, 'hostname' | 'search'>, development: boolean): boolean =>
  (development || at.hostname === 'preprod.tumbleworks.starbugstone.com') && new URLSearchParams(at.search).get('ads') === 'preview';
