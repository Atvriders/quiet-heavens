import { Rng, type MemoryItem, type MindRequest, type PersonContext } from '@qh/contracts';
import { loadCorpus } from './corpus.js';
import { relationshipOf } from './features.js';
import { profileGroup, profileOf } from './profiles.js';
import { expandGrammar, fillSlots } from './grammar.js';
import { matches, scoreFragment, select } from './select.js';
import { applyVoice, clipWords, stageLimit, voiceFor } from './voice.js';
import { tagsFor } from './tags.js';
import { ecoFallback } from '../providers/Eco.js';
import type { EcoCorpus, EcoFragment, EcoWorldView } from './types.js';

type FeatureRecord = Record<string, string | number | boolean>;

interface Chosen {
  fragment: EcoFragment;
  text: string;
}

const STANCE_BAND = (stance: number): string => (stance < -0.2 ? 'cold' : stance > 0.2 ? 'warm' : 'neutral');

function featuresOf(view: EcoWorldView, extra: Record<string, string> = {}): FeatureRecord {
  return {
    profile: view.profile,
    profileGroup: profileGroup(view.profile),
    faithBand: view.faithBand,
    need: view.need,
    mood: view.moodBand,
    weather: view.weather,
    season: view.season,
    timeOfDay: view.timeOfDay,
    stage: view.stage,
    role: view.role,
    era: view.era,
    eventClass: view.eventClass,
    intent: view.intent,
    contact: view.contact,
    stanceBand: STANCE_BAND(view.stance),
    awareness: view.awareness,
    ...extra,
  };
}

/**
 * The Eco engine (C-ECO): deterministic, no network. Every output is a
 * P-SCHEMAS-valid object for `req.kind`; kinds whose corpus arrives in later
 * phases fall back to the P-TEMPLATES stub.
 */
export class EcoEngine {
  constructor(private corpus: EcoCorpus = loadCorpus()) {}

  complete(req: MindRequest, memories: readonly MemoryItem[], view: EcoWorldView): unknown {
    const rng = Rng.fromSeed(view.worldSeed >>> 0, `eco-mind|${req.id}`);
    switch (req.kind) {
      case 'PLAN':
        return this.plan(req, view, rng);
      case 'REACT':
        return this.react(req, view, rng);
      case 'CONVERSE_SCENE':
        return this.scene(req, view, rng);
      case 'CONVERSE_TURN':
        return this.turn(req, view, rng);
      case 'REFLECT':
        return this.reflect(req, view, rng);
      case 'DECIDE':
        return this.decide(req, view, rng);
      case 'NAME':
        return this.name(view, rng);
      case 'RETELL':
        return this.retell(req, rng);
      default:
        return ecoFallback(req.kind);
    }
  }

  // ---- selection -------------------------------------------------------

  private choose(
    kind: MindRequest['kind'],
    part: EcoFragment['part'],
    view: EcoWorldView,
    rng: Rng,
    extra: Record<string, string> = {},
  ): Chosen | null {
    const feat = featuresOf(view, extra);
    const used = new Set(view.recentLines);
    const candidates = this.corpus.fragments.filter(
      (f) => f.kind === kind && f.part === part && matches(f.when, feat),
    );
    for (let attempt = 0; attempt < 32 && candidates.length > 0; attempt++) {
      const picked = select(
        candidates,
        (f) => scoreFragment(f, feat, view.recentFragments) ?? 0,
        rng,
      );
      if (!picked) return null;
      const text = this.render(picked, view, rng);
      if (text && !used.has(text)) return { fragment: picked, text };
    }
    return null;
  }

  private render(fragment: EcoFragment, view: EcoWorldView, rng: Rng): string | null {
    const expanded = expandGrammar(fragment.text, this.corpus.grammar, rng);
    const filled = fillSlots(expanded, view.slots);
    if (filled === null) return null;
    const voice = voiceFor(view.personId, view.profile, view.voiceName);
    const voiced = applyVoice(filled, voice, rng);
    return clipWords(voiced.trim(), stageLimit(view.stage));
  }

  private textOr(kind: MindRequest['kind'], part: EcoFragment['part'], view: EcoWorldView, rng: Rng, fallback: string, extra: Record<string, string> = {}): { text: string; fragment: EcoFragment | null } {
    const chosen = this.choose(kind, part, view, rng, extra);
    return chosen ? { text: chosen.text, fragment: chosen.fragment } : { text: fallback, fragment: null };
  }

  // ---- kinds -----------------------------------------------------------

  private plan(_req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const thought = this.textOr('PLAN', 'thought', view, rng, 'The day is mine to use.', {});
    const fragments = thought.fragment ? [thought.fragment] : [];
    const prayerChosen = this.choose('PLAN', 'prayer', view, rng);
    if (prayerChosen) fragments.push(prayerChosen.fragment);
    const tags = tagsFor(fragments, view, rng);
    return {
      thought: thought.text,
      intentions: intentionsFor(view, rng),
      prayer: prayerChosen?.text ?? null,
      prayerTo: prayerChosen ? view.voiceName : null,
      idea: null,
      coin: [],
      tags,
    };
  }

  private react(_req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const memory = this.textOr('REACT', 'memory', view, rng, 'Something happened today worth keeping.', {
      eventClass: view.eventClass,
    });
    const saysChosen = this.choose('REACT', 'line', view, rng, { eventClass: view.eventClass });
    const thought = this.textOr('PLAN', 'thought', view, rng, 'This will be remembered.');
    const fragments = [memory.fragment, saysChosen?.fragment, thought.fragment].filter(
      (f): f is EcoFragment => f !== null && f !== undefined,
    );
    const emotions = emotionsForEvent(view.eventClass);
    return {
      thought: thought.text,
      says: saysChosen ? [{ to: null, text: saysChosen.text }] : [],
      memory: { text: memory.text, importance: view.eventClass === 'death' ? 9 : view.eventClass === 'birth' ? 8 : 6 },
      prayer: null,
      prayerTo: null,
      decision: null,
      beliefUpdate: { conception: null, doubt: null },
      relationshipChanges: [],
      idea: null,
      coin: [],
      tags: tagsFor(fragments, view, rng, emotions),
    };
  }

  private scene(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const people = req.persons.length >= 2 ? req.persons.slice(0, 4) : req.persons;
    if (people.length < 2) return ecoFallback('CONVERSE_SCENE');
    const a = people[0]!;
    const b = people[1]!;
    const relationship = relationshipOf(a, b.name);
    const band = STANCE_BAND(view.stance);
    const lines: Array<{
      speaker: string;
      text: string;
      gesture: string | null;
      mentionsCreator: boolean;
      stance: number;
    }> = [];
    const fragments: EcoFragment[] = [];
    const push = (speaker: PersonContext, part: EcoFragment['part'], extra: Record<string, string>, fallback: string) => {
      const chosen = this.choose('CONVERSE_SCENE', part, this.viewFor(view, speaker), rng, extra);
      const text = chosen?.text ?? fallback;
      if (chosen) fragments.push(chosen.fragment);
      const stanceRange = chosen?.fragment.tags.stance;
      lines.push({
        speaker: speaker.name,
        text,
        gesture: rng.next() < 0.2 ? 'nods' : null,
        mentionsCreator: chosen?.fragment.tags.mentionsCreator === true,
        stance: stanceRange ? (stanceRange[0] + stanceRange[1]) / 2 : 0,
      });
    };
    push(a, 'opener', { relationship, mood: view.moodBand }, `${a.name}.`);
    const topics = topicsAvailable(view, rng);
    const beats = topics.slice(0, rng.next() < 0.5 ? 1 : 2);
    for (const topic of beats) {
      push(rng.next() < 0.5 ? a : b, 'beat', { topic, stanceBand: band }, 'The river is high today.');
      push(rng.next() < 0.5 ? b : a, 'response', { stanceBand: band, topic }, 'It is.');
    }
    push(a, 'closer', {}, 'We should go.');
    const outcomes = people.map((p) => {
      const mem = this.choose('CONVERSE_SCENE', 'memory', this.viewFor(view, p), rng, { topic: beats[0] ?? 'weather' });
      return {
        name: p.name,
        memory: { text: mem?.text ?? `Talked with the others.`, importance: 3 },
        relationshipChanges: people
          .filter((o) => o.id !== p.id)
          .slice(0, 2)
          .map((o) => ({ name: o.name, affinity: 2, trust: 1, respect: 0 })),
        taught: null,
        storyTold: false,
        tags: tagsFor(mem?.fragment ? [mem.fragment] : [], this.viewFor(view, p), rng),
      };
    });
    return { lines: lines.slice(0, 8), coined: [], outcomes };
  }

  private turn(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const transcript = Array.isArray(req.payload.transcript) ? (req.payload.transcript as unknown[]) : [];
    const beat = this.choose('CONVERSE_SCENE', 'beat', view, rng, {
      topic: topicsAvailable(view, rng)[0] ?? 'weather',
      stanceBand: STANCE_BAND(view.stance),
    });
    const fragments = beat ? [beat.fragment] : [];
    return {
      says: beat?.text ?? 'I hear you.',
      gesture: null,
      thought: this.textOr('PLAN', 'thought', view, rng, 'They mean well.').text,
      endConversation: transcript.length >= 3,
      memory: null,
      relationshipChanges: [],
      coin: [],
      tags: tagsFor(fragments, view, rng),
    };
  }

  private reflect(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const picks: Chosen[] = [];
    const count = rng.next() < 0.4 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const chosen = this.choose('REFLECT', 'insight', view, rng, { era: view.era });
      if (chosen) picks.push(chosen);
    }
    const previous = req.persons[0]?.lifeSummary ?? '';
    const today = typeof req.payload.todayAction === 'string' ? (req.payload.todayAction as string) : '';
    const clause = today ? ` Today I mostly ${today.toLowerCase()}.` : '';
    const lifeSummary = `${previous}${clause}`.slice(-400);
    const fragments = picks.map((p) => p.fragment);
    const tags = tagsFor(fragments, view, rng, view.faithBand === 'doubting' ? ['doubt'] : []);
    return {
      insights: (picks.length ? picks : [{ text: 'The day is done.', fragment: null }]).map((p) => ({
        text: p.text,
        importance: 4,
      })),
      lifeSummary,
      conception: conceptionFor(view),
      doubts: view.faithBand === 'doubting' || view.faithBand === 'low' ? ['It has not answered.'] : [],
      devotionShift: [],
      summary: null,
      traitShift: null,
      tags,
    };
  }

  private decide(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const options = Array.isArray(req.payload.options)
      ? (req.payload.options as Array<{ id: string; label: string }>)
      : [{ id: 'yes', label: 'yes' }, { id: 'no', label: 'no' }];
    const decision = String(req.payload.decision ?? '');
    let choice = options[0]!.id;
    if (decision === 'bond') choice = rng.next() < 0.65 ? 'yes' : 'not_yet';
    else if (decision === 'keep_rule') choice = rng.next() < (view.faithBand === 'high' ? 0.8 : 0.5) ? 'keep' : 'break';
    else choice = rng.pick(options).id;
    const reason = this.textOr('DECIDE', 'reason', view, rng, 'It is the safer road.');
    return {
      choice,
      reason: reason.text,
      says: null,
      tags: tagsFor(reason.fragment ? [reason.fragment] : [], view, rng),
    };
  }

  private name(view: EcoWorldView, rng: Rng): unknown {
    const chunks: string[] = [];
    for (const word of view.exampleWords.slice(0, 8)) {
      for (let i = 0; i < word.length; i += 2) chunks.push(word.slice(i, i + 2));
    }
    const pool = chunks.length >= 3 ? chunks : ['ka', 'ro', 'mi', 'the', 'lu', 'sa', 'ne', 'vo'];
    const syllables = rng.int(1, 2);
    let out = '';
    for (let i = 0; i < syllables; i++) out += rng.pick(pool);
    const name = out.charAt(0).toUpperCase() + out.slice(1);
    return { name, gloss: 'a name', domain: null };
  }

  private retell(req: MindRequest, rng: Rng): unknown {
    const told = typeof req.payload.tellerVersion === 'string' ? req.payload.tellerVersion : 'So it was told.';
    const budget = typeof req.payload.budgetWords === 'number' ? req.payload.budgetWords : 120;
    const swapped = told
      .replace(/\bsaid\b/, 'spoke')
      .replace(/\bwent\b/, 'walked')
      .replace(/\bbig\b/, 'great');
    void rng;
    return { text: clipWords(swapped, budget) };
  }

  private viewFor(view: EcoWorldView, person: PersonContext): EcoWorldView {
    return {
      ...view,
      personId: person.id,
      personName: person.name,
      profile: profileOf(person),
      stage: person.stage,
      moodBand: view.moodBand,
      slots: { ...view.slots },
    };
  }
}

function emotionsForEvent(eventClass: string): string[] {
  switch (eventClass) {
    case 'death':
      return ['grief'];
    case 'birth':
      return ['joy'];
    case 'fight':
    case 'mob':
      return ['fear', 'anger'];
    case 'discovery':
      return ['awe', 'joy'];
    case 'voice':
    case 'sighting':
      return ['awe', 'doubt'];
    default:
      return [];
  }
}

function conceptionFor(view: EcoWorldView): string {
  switch (view.faithBand) {
    case 'unknowing':
      return 'I have not heard it.';
    case 'doubting':
      return 'I am not sure anyone is there.';
    case 'low':
      return 'Something may be there, above the sky.';
    case 'mid':
      return 'The voice is real, and it watches us.';
    default:
      return 'The voice made the river and the sky, and it is with us.';
  }
}

export function topicsAvailable(view: EcoWorldView, rng: Rng): string[] {
  const out: string[] = [];
  const has = (k: string) => view.slots[k] !== undefined && view.slots[k] !== '';
  if (has('need') && view.need !== 'content') out.push('shared_need');
  out.push('food', 'weather', 'season', 'place', 'work');
  if (has('event')) out.push('recent_event');
  if (view.faithBand !== 'unknowing') out.push('voice');
  if (has('child')) out.push('child');
  if (view.era === 'writing') out.push('story');
  if (has('landmark') && view.awareness >= 1) out.push('idol');
  if (view.eventClass === 'death') out.push('grief');
  if (view.eventClass === 'stranger') out.push('gossip');
  const shuffled = rng.shuffle(out);
  return shuffled;
}

/** PLAN intentions from Layer-1 utility, habits, role, weather and era. */
export function intentionsFor(view: EcoWorldView, rng: Rng): Array<{ action: string; target: null; when: string; why: string }> {
  const out: Array<{ action: string; target: null; when: string; why: string }> = [];
  const when = ['morning', 'midday', 'afternoon', 'evening', 'night'];
  const add = (action: string, why: string) => {
    if (out.length < 5) out.push({ action, target: null, when: when[out.length] ?? 'any', why });
  };
  switch (view.need) {
    case 'hungry':
      add('FORAGE', 'food comes first');
      add('EAT', 'fill the belly');
      break;
    case 'thirsty':
      add('DRINK', 'the river is close');
      break;
    case 'tired':
      add('REST', 'the body asks for rest');
      add('SLEEP', 'sleep comes early');
      break;
    case 'cold':
      add('GATHER_WOOD', 'the fire must not die');
      add('WARM', 'warmth before work');
      break;
    case 'lonely':
      add('TALK', 'a word with someone');
      break;
    case 'afraid':
      add('WARM', 'stay near the fire');
      break;
    default:
      // With every need met, the island itself is the day's work.
      add('EXPLORE', 'the island is not yet known');
  }
  if (out.length === 0) add('WANDER', 'see what the day brings');
  if (rng.next() < 0.3) add('TALK', 'words are cheap and good');
  return out;
}
