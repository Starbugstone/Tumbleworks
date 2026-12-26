/** Where work in progress may be tried: a development server or the exact preprod host, never where players are. */
export const testing = (at: Pick<Location, 'hostname'>, development: boolean): boolean => development || at.hostname === 'preprod.tumbleworks.starbugstone.com';

/**
 * Where the pretend ad break may run (docs/breaks.md): only the exact preprod host or a development server, and only when
 * the address asks. This file is all that players receive; the rest is a chunk of its own. Names say "break" because ad
 * blockers hide what says "ad".
 */
export const previewAsked = (at: Pick<Location, 'hostname' | 'search'>, development: boolean): boolean =>
  testing(at, development) && new URLSearchParams(at.search).get('ads') === 'preview';
