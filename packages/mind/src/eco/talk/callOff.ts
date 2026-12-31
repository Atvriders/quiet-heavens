import type { ActionKind, Facet, TalkFacts } from '@qh/contracts';
import { wordsOf } from '../nlu/intent.js';
import { NAMESPACE } from './read.js';
import type { Knowing } from './think/index.js';
import { base, tokensOf } from './tokens.js';
import { askedWonder, doText } from './words.js';

/**
 * C-ERRAND §6: "Stop", "Never mind", "You don't have to go fishing any more". The voice takes back what it asked for, and
 * whoever says "I'll leave it" really does.
 */
export interface TakenBack {
  /** what is over; null when it is too late for that: they have done their part of the deal */
  off: 'errand' | 'deal' | null;
  /** what the answer is about */
  matter: string;
  facet: Facet;
}

const IT = '(?:it|that|this|them)';
const LEAD = /^(?:(?:no|oh|ok|okay|well|wait|actually|sorry|hey|and|but|so|then|now|please|listen|just|hold on|i (?:want|told|need|would like) you to|(?:can|could|will|would) you) )+(?=.)/;
/** "Can you stop fishing, please?" asks for it, "When do you stop?" does not. */
const ASKED = /^(?:(?:please|and|so|now|then) )*(?:can|could|will|would) you\b/;
const TAIL = '(?: (?:any more|anymore|any longer|now|then|please|instead|after all|at all|for now|for me|right now|today|again|yet|actually|sorry|ok|okay))*';
const whole = (...forms: string[]): RegExp => new RegExp(`^(?:${forms.join('|')})${TAIL}$`);

/** This can only be about what somebody is busy with. */
const STOP = whole(
  `(?:stop|quit)(?: (?:${IT}|everything|working|the work|what you are doing|what i asked(?: you)?(?: (?:for|to do))?))?`,
  `you (?:can|may|should) (?:stop|come back)(?: ${IT}| home)?`, `you (?:do not (?:have|need) to|need not)(?: (?:do (?:${IT}|anything)|go|bother|continue|finish(?: ${IT})?))?`,
  `(?:call|put) ${IT} off`, `cancel (?:${IT}|everything)`, '(?:come|go) (?:back|home)(?: here| home)?', `leave ${IT}(?: be| alone)?`, 'let it (?:be|go)', `drop ${IT}`,
  `(?:there is )?no need(?: to(?: (?:go|bother|do ${IT}))?| for ${IT})?`, `${IT} (?:is|are) (?:not|no longer) (?:needed|necessary|important)`, `${IT} will not be (?:needed|necessary)`,
);
/** This can mean anything, so it counts only while the request is what they talk about. */
const NEVER_MIND = whole(
  `never ?mind(?: (?:about )?${IT}| what i (?:said|asked)(?: you)?(?: (?:for|to do))?)?`, `forget (?:(?:about )?${IT}|what i (?:said|asked|told you|wanted)(?: you)?(?: (?:for|to do))?)`,
  'i (?:have )?changed my mind', `i (?:do not|no longer) (?:want|need) (?:${IT}|you to)`, `do not(?: (?:do ${IT}|worry about ${IT}|bother|go|start|move|leave))?`, 'stay(?: (?:here|home|there|where you are|with (?:me|us)))?',
);
/** The same with a thing: whether it is this one shows in the words after it. */
const ABOUT = /^(?:(?:you (?:can|may|should) )?(?:stop|quit|cease|leave|drop|cancel)|do not|never ?mind|forget(?: about)?|no more|you (?:do not (?:have|need) to|need not|should not|must not)|(?:there is )?no need (?:to|for)|i (?:do not|no longer) (?:need|want)(?: you to)?) (?!you\b)(.+)$/;
/** "Don't go and get any wood": the wood tells which work it is. "Don't eat the fish" is about eating. */
const SAYS_LITTLE = new Set('go get gather fetch bring collect do make keep start begin bother continue carry look work try take finish wait and any all the a an some my your our this that those these more about on with for of to at me us it them him her up worry'.split(' '));

const THE_DEAL = '(?:(?:the|our|this|that|your|my|any) )?(?:whole )?(?:deal|bargain|agreement)';
const DEAL_OFF = whole(
  `(?:i )?(?:forget|cancel|end|drop|break|stop|call off|never ?mind|take back|do not want|no longer want) (?:about )?${THE_DEAL}`, `${THE_DEAL} is (?:off|over|dead|cancell?ed|finished)`,
  'no (?:more )?deal', `(?:there is|we have) no (?:more )?(?:deal|bargain|agreement)`, `call ${THE_DEAL} off`,
);
/** "I won't send the rain after all" */
const NOT_MINE = /^(?:i|we) (?:will not|shall not|can not|am not going to|are not going to|do not want to) \w+ (.+)$/;

/** Does this speak of that work, by its name or by what it is for? */
function about(rest: string, act: ActionKind, thing: string | null, who: string | null, k: Knowing): boolean {
  const first = rest.replace(/\bmake (?:up|peace)\b/, 'reconcile').split(' ').find((w) => !SAYS_LITTLE.has(w) && !SAYS_LITTLE.has(base(w)));
  if (!first) return false;
  const words = [doText(act), ...(thing ? [thing] : [...k.data.matters.values()].filter((m) => m.act?.kind === act).flatMap((m) => m.words)), ...(who ? [who.toLowerCase()] : [])];
  const named = new Set(words.flatMap((w) => w.replaceAll('_', ' ').split(' ')).filter((w) => !SAYS_LITTLE.has(w)).flatMap((w) => [w, ...tokensOf(w, k.data.same)]));
  return named.has(first) || tokensOf(first, k.data.same).some((t) => named.has(t));
}

const BUILDS = new Set(['ask.temple', 'ask.boat']);
/** Is what was asked for still what they talk about? */
function stillAbout(k: Knowing, errand: TalkFacts['errand'], deal: TalkFacts['deal']): boolean {
  const matter = k.talk.state?.matter;
  if (!matter) return false;
  if (NAMESPACE(matter) === 'deal') return deal !== null;
  const act = BUILDS.has(matter) ? 'BUILD' : k.data.matters.get(matter)?.act?.kind;
  return act !== undefined && (act === errand?.act || act === deal?.act);
}

export function takenBack(sentence: string, k: Knowing): TakenBack | null {
  const { errand, deal } = k.talk;
  if ((!errand && !deal) || (/\?\s*$/.test(sentence) && !ASKED.test(wordsOf(sentence).words.join(' ')))) return null;
  const doing = k.facts?.doing?.act;
  const left: Pick<TakenBack, 'matter' | 'facet'> = errand && (doing === errand.act || doing === errand.step) ? { matter: 'ask.stop', facet: 'what' } : { matter: 'ask.any', facet: 'is' };
  const dealOver: TakenBack = deal?.done ? { off: null, matter: 'deal', facet: 'next' } : { off: 'deal', ...left };
  // "Should I share my food?" "No, don't." is about that.
  const advised = k.talk.state?.waits?.turn.startsWith('turn.advice') === true;
  const just = stillAbout(k, errand, deal);
  for (const piece of sentence.split(/[,;:.!\u2013\u2014]+|\s-+\s/)) {
    const said = wordsOf(piece).words.join(' ');
    const line = said.replace(LEAD, '');
    if (!line) continue;
    if (deal) {
      const wonder = NOT_MINE.exec(line)?.[1]?.split(' ');
      if (DEAL_OFF.test(said) || DEAL_OFF.test(line) || (wonder && askedWonder(deal.wonder).split(' ').some((w) => w !== 'the' && w !== 'your' && wonder.includes(w)))) return dealOver;
    }
    const rest = ABOUT.exec(said)?.[1] ?? ABOUT.exec(line)?.[1];
    const anything = !advised && (STOP.test(said) || STOP.test(line) || (just && (NEVER_MIND.test(said) || NEVER_MIND.test(line))));
    if (errand && (anything || (rest && about(rest, errand.act, errand.thing, errand.who, k)))) return { off: 'errand', ...left };
    if (!errand && deal && ((anything && just) || (rest && about(rest, deal.act, null, deal.who, k)))) return dealOver;
  }
  return null;
}
