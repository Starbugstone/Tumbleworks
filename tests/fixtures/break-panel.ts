import { ScriptedBreaks } from 'playgama-consent/pretend';
import { BreakChoice } from '../../src/breaks/choice';
import { pretendBreaks } from '../../src/breaks/index';
import { Pace } from '../../src/breaks/pace';
import { StopBreak } from '../../src/breaks/stop-break';

export { CONSENT_KEY } from '../../src/breaks/index';
export { pretendBreaks };

/** The bar alone in a real document, over an ad host that answers when the test says so. */
export function breakPanel() {
  const breaks = new ScriptedBreaks(), covers: boolean[] = [];
  const choice = new BreakChoice(localStorage, breaks);
  return { breaks, choice, covers, stop: new StopBreak(breaks, choice, new Pace(localStorage, true), on => covers.push(on), document.body) };
}
