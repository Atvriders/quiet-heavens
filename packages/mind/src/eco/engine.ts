import { Rng, type MemoryItem, type MindRequest, type PersonContext } from '@qh/contracts';
import { loadCorpus } from './corpus.js';
import { relationshipOf } from './features.js';
import { profileGroup, profileOf } from './profiles.js';
import { expandGrammar, fillSlots } from './grammar.js';
import { matches, scoreFragment, select } from './select.js';
import { applyVoice, clipWords, stageLimit, voiceFor } from './voice.js';
import { faithStanceOf, tagsFor } from './tags.js';
import { richLine } from './variety.js';
import { ecoFallback } from '../providers/Eco.js';
import type { ChronicleTemplatePayload } from '../templates/chronicle.js';
import type { BiographyTemplatePayload } from '../templates/biography.js';
import { ecoChronicle, ecoBiography } from './chronicle.js';
import { compileCommandment } from './compile.js';
import { retellText, type RetellSwap } from './retell.js';
import { ecoMurmurChat, ecoMurmurPlan, type EcoMurmurPlanInput, type EcoMurmurChatOut } from '../templates/murmur.js';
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
  private swaps: RetellSwap[] | undefined;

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
        return this.name(req, view, rng);
      case 'RETELL':
        return this.retell(req, rng);
      case 'REPLY':
        return this.reply(req, view, rng);
      case 'COMPILE': {
        const payload = req.payload as { text?: string; landmarks?: Array<{ id: string; name: string }> };
        return compileCommandment(payload.text ?? '', payload.landmarks ?? []);
      }
      case 'MURMUR_PLAN':
        return ecoMurmurPlan(req.payload as Partial<EcoMurmurPlanInput>, rng, this.corpus.fragments);
      case 'MURMUR_CHAT':
        return ecoMurmurChat(req.payload as { creatorMessage?: string; mood?: string }, rng, this.corpus.fragments) as EcoMurmurChatOut;
      case 'CHRONICLE':
        return ecoChronicle(req.payload as ChronicleTemplatePayload, rng, this.corpus.fragments);
      case 'BIOGRAPHY':
        return ecoBiography(req.payload as BiographyTemplatePayload, rng, this.corpus.fragments);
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

  /** Pick a fragment for conditions/tags only; rich lines supply fresh text. */
  private chooseFragment(
    kind: MindRequest['kind'],
    part: EcoFragment['part'],
    view: EcoWorldView,
    rng: Rng,
    extra: Record<string, string> = {},
  ): EcoFragment | null {
    const feat = featuresOf(view, extra);
    const candidates = this.corpus.fragments.filter(
      (f) => f.kind === kind && f.part === part && matches(f.when, feat),
    );
    if (candidates.length === 0) return null;
    return select(candidates, (f) => scoreFragment(f, feat, view.recentFragments) ?? 0, rng) ?? null;
  }

  private render(fragment: EcoFragment, view: EcoWorldView, rng: Rng): string | null {
    const expanded = expandGrammar(fragment.text, this.corpus.grammar, rng);
    const filled = fillSlots(expanded, view.slots);
    if (filled === null) return null;
    const voice = voiceFor(view.personId, view.profile, view.voiceName);
    const voiced = applyVoice(filled, voice, rng);
    return clipWords(voiced.trim(), stageLimit(view.stage)).slice(0, 160);
  }

  /** P8.6: fresh live-slot-grounded line for a scene/turn, never repeated by
   * the speakers' recent lines. The chosen corpus fragment still supplies tags. */
  private renderRich(
    part: 'opener' | 'beat' | 'response' | 'closer' | 'turn',
    view: EcoWorldView,
    rng: Rng,
    topic?: string,
  ): string {
    const voice = voiceFor(view.personId, view.profile, view.voiceName);
    const used = new Set(view.recentLines);
    let last = '';
    for (let attempt = 0; attempt < 8; attempt++) {
      const raw = richLine(part, view, rng, { topic, terse: voice.terse });
      const voiced = applyVoice(raw, voice, rng);
      const text = clipWords(voiced.trim(), stageLimit(view.stage)).slice(0, 160);
      last = text;
      if (text && !used.has(text)) return text;
    }
    return last || `${view.slots.other ?? view.personName}: ${view.season}.`;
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
    const participantBeliefs = Array.isArray(req.payload.participantBeliefs)
      ? (req.payload.participantBeliefs as Array<{
          name?: string;
          faith?: number;
          heardVoice?: boolean;
          stance?: number;
        }>)
      : [];
    const push = (speaker: PersonContext, part: EcoFragment['part'], extra: Record<string, string>) => {
      const speakerView = this.viewFor(view, speaker);
      const otherPerson = people.find((p) => p.id !== speaker.id);
      speakerView.slots = {
        ...speakerView.slots,
        name: speaker.name,
        ...(otherPerson ? { other: otherPerson.name } : {}),
      };
      const belief = participantBeliefs.find((b) => b.name === speaker.name);
      if (belief) {
        const faith = typeof belief.faith === 'number' ? belief.faith : 0;
        speakerView.faith = faith;
        speakerView.faithBand = !belief.heardVoice
          ? 'unknowing'
          : faith < 20
            ? 'doubting'
            : faith < 45
              ? 'low'
              : faith < 70
                ? 'mid'
                : 'high';
        if (typeof belief.stance === 'number') speakerView.stance = belief.stance;
      }
      const chosen = this.chooseFragment('CONVERSE_SCENE', part, speakerView, rng, extra);
      const richPart: 'opener' | 'beat' | 'response' | 'closer' =
        part === 'opener' || part === 'beat' || part === 'response' || part === 'closer' ? part : 'beat';
      const text = this.renderRich(richPart, speakerView, rng, part === 'opener' ? view.hotTopics[0] : undefined);
      if (chosen) fragments.push(chosen);
      const stance = chosen ? tagsFor([chosen], speakerView, rng).stanceToCreator : 0;
      lines.push({
        speaker: speaker.name,
        text,
        gesture: rng.next() < 0.2 ? 'nods' : null,
        mentionsCreator: chosen?.tags.mentionsCreator === true,
        stance,
      });
    };
    push(a, 'opener', { relationship, mood: view.moodBand });
    const topics = topicsAvailable(view, rng);
    const beats = topics.slice(0, rng.next() < 0.5 ? 1 : 2);
    for (const topic of beats) {
      push(rng.next() < 0.5 ? a : b, 'beat', { topic, stanceBand: band });
      push(rng.next() < 0.5 ? b : a, 'response', { stanceBand: band, topic });
    }
    push(a, 'closer', {});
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
    const beat = this.chooseFragment('CONVERSE_SCENE', 'beat', view, rng, {
      topic: topicsAvailable(view, rng)[0] ?? 'weather',
      stanceBand: STANCE_BAND(view.stance),
    });
    const fragments = beat ? [beat] : [];
    return {
      says: beat ? this.renderRich('turn', view, rng) : 'I hear you.',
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
    else if (decision === 'follow_leader') choice = rng.next() < Number(req.payload.ecoFollowChance ?? 0.5) ? 'follow' : 'stay';
    else if (decision === 'defend_mob') choice = rng.next() < Number(req.payload.joinChance ?? 0.5) ? 'join' : 'refuse';
    else if (decision === 'follow_messenger') choice = rng.next() < Number(req.payload.joinChance ?? 0.5) ? 'follow' : 'refuse';
    else choice = rng.pick(options).id;
    const reason = this.textOr('DECIDE', 'reason', view, rng, 'It is the safer road.');
    // P5.9: incitement names the real target, defence names the real defender.
    let says: string | null = null;
    let lineFragment: EcoFragment | null = null;
    if (decision === 'join_mob' || decision === 'defend_mob') {
      const line = this.choose('DECIDE', 'line', view, rng, { decision });
      if (line) {
        says = line.text;
        lineFragment = line.fragment;
      }
    }
    const fragments = [reason.fragment, lineFragment].filter((f): f is EcoFragment => f !== null);
    return {
      choice,
      reason: reason.text,
      says,
      tags: tagsFor(fragments, view, rng),
    };
  }

  private name(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const chunks: string[] = [];
    for (const word of view.exampleWords.slice(0, 8)) {
      for (let i = 0; i < word.length; i += 2) chunks.push(word.slice(i, i + 2));
    }
    const pool = chunks.length >= 3 ? chunks : ['ka', 'ro', 'mi', 'the', 'lu', 'sa', 'ne', 'vo'];
    const syllables = rng.int(1, 2);
    let out = '';
    for (let i = 0; i < syllables; i++) out += rng.pick(pool);
    const name = out.charAt(0).toUpperCase() + out.slice(1);
    const payload = req.payload ?? {};
    const nameKind =
      typeof payload.artifactId === 'number'
        ? 'idol'
        : typeof payload.peopleId === 'number'
          ? 'people'
          : typeof payload.settlementId === 'number'
            ? 'settlement'
            : 'child';
    const gloss = this.choose('NAME', 'line', view, rng, { nameKind })?.text ?? 'a name';
    if (typeof payload.artifactId === 'number') {
      // C-RELIGION: an idol's god is a river god by the water, else the sim draws sun/stone/sky.
      const domain = payload.nearRiver === true ? 'river' : null;
      return { name, gloss, domain };
    }
    return { name, gloss, domain: null };
  }

  /**
   * P-REPLY: the voice has just spoken, and this is what the person sends back.
   * P4.9 adds intent, entity echo and contact state; the corpus already splits
   * by stance band and by whether the voice is new.
   */
  private reply(_req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const opener = this.textOr('REPLY', 'opener', view, rng, '', {});
    const core = this.textOr('REPLY', 'core', view, rng, 'I hear you.', {});
    const follow = this.textOr('REPLY', 'followup', view, rng, '', {});
    const thought = this.textOr('REPLY', 'thought', view, rng, 'It spoke.', {});
    const memory = this.textOr('REPLY', 'memory', view, rng, 'The voice answered me.', {});
    const conception = this.textOr('REPLY', 'insight', view, rng, '', {});
    const warm = view.stance > 0.2;
    const cold = view.stance < -0.2;
    const emotions = cold ? ['doubt'] : warm ? ['awe'] : ['hope'];
    // C-ECO echo: every named person, place, or thing in the Creator's message
    // is named back; unrelated known names are never substituted for it.
    const entities = view.creatorEntities;
    let base = [opener.text, core.text].filter(Boolean).join(' ');
    const missing = entities.filter((e) => !base.toLowerCase().includes(e.toLowerCase()));
    const echo = missing.length
      ? ` You speak of ${missing.slice(0, 3).join(' and ')}, and I have heard ${missing.length === 1 ? 'that name' : 'those names'}.`
      : '';
    // C-ECO grounding: a REPLY always touches a live slot (a name, place,
    // event, need or Creator-message noun).
    const slots = view.slots;
    const groundOrder: Array<[string, string]> = [
      ['other', ' I remember {v}.'],
      ['name', ' I remember {v}.'],
      ['place', ' I stand by {v}.'],
      ['creator_noun', ' I think of the {v}.'],
      ['landmark', ' I remember {v}.'],
      ['need', ' I feel {v}.'],
      ['child', ' I think of {v}.'],
      ['partner', ' I think of {v}.'],
      ['event', ' I remember {v}.'],
    ];
    const groundValues = groundOrder
      .map(([key]) => slots[key])
      .filter((v): v is string => typeof v === 'string' && v.trim().length >= 2);
    const coreWithEcho = `${base}${echo}`;
    let groundClause = '';
    if (!groundValues.some((v) => coreWithEcho.toLowerCase().includes(v.toLowerCase()))) {
      const entry = groundOrder.find(([key]) => {
        const v = slots[key];
        return typeof v === 'string' && v.trim().length >= 2;
      });
      if (entry) groundClause = entry[1].replace('{v}', slots[entry[0]]!);
    }
    const reserved = echo.length + groundClause.length;
    const maxBase = Math.max(0, 300 - reserved);
    if (base.length > maxBase) base = base.slice(0, maxBase).trimEnd();
    let text = `${base}${echo}${groundClause}`.slice(0, 300);
    if (follow.text) {
      const room = 300 - text.length - 1;
      if (room > 0) text += ` ${follow.text.slice(0, room)}`;
    }
    // C-ECO repetition: never send the Creator the same reply twice. Add a
    // fresh live-slot clause if the corpus produced a duplicate line.
    const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();
    const recent = new Set(view.recentLines.map(normalize));
    if (recent.has(normalize(text))) {
      const extras: string[] = [];
      const v = (key: string): string => (typeof slots[key] === 'string' ? String(slots[key]).trim() : '');
      if (v('need')) extras.push(` I feel ${v('need')}.`);
      if (v('place')) extras.push(` I stand near ${v('place')}.`, ` I remember ${v('place')}.`);
      if (v('landmark')) extras.push(` I think of ${v('landmark')}.`);
      if (v('creator_noun')) extras.push(` I think of the ${v('creator_noun')}.`);
      if (v('event')) extras.push(` I remember ${v('event')}.`);
      if (v('other')) extras.push(` I remember ${v('other')}.`);
      if (v('name')) extras.push(` I am ${v('name')}.`);
      if (extras.length > 0) {
        const extra = rng.pick(extras);
        text = `${text.slice(0, Math.max(0, 300 - extra.length)).trimEnd()}${extra}`.slice(0, 300);
      }
    }
    return {
      reply: text.slice(0, 300),
      thought: thought.text.slice(0, 240),
      memory: { text: memory.text.slice(0, 280), importance: 7 },
      conception: conception.text.slice(0, 200),
      willDo: null,
      tellOthers: warm ? true : rng.next() < 0.5,
      coin: [],
      tags: {
        mentionsCreator: true,
        stanceToCreator: Math.max(
          -1,
          Math.min(
            1,
            faithStanceOf(view) * 0.92 +
              view.stance * 0.05 +
              (warm ? 0.02 : 0) +
              (rng.next() - 0.5) * 0.04,
          ),
        ),
        thinksOfCreator: true,
        signature: 'none',
        emotions,
      },
    };
  }

  private retellSwaps(): RetellSwap[] {
    if (this.swaps === undefined) {
      this.swaps = this.corpus.fragments
        .filter((f) => f.kind === 'RETELL' && f.part === 'line' && typeof f.when.from === 'string' && typeof f.when.to === 'string')
        .map((f) => ({ from: String(f.when.from), to: String(f.when.to) }));
    }
    return this.swaps;
  }

  private retell(req: MindRequest, rng: Rng): unknown {
    const told = typeof req.payload.tellerVersion === 'string' ? req.payload.tellerVersion : 'So it was told.';
    const budget = typeof req.payload.budgetWords === 'number' ? req.payload.budgetWords : 120;
    // C-STORY: deterministic truncation (remove the word at floor(len * 0.618)
    // until len = budget) plus a light paraphrase over function words only, so
    // fidelity falls only through truncation (P5.9).
    return { text: retellText(told, budget, this.retellSwaps(), rng) };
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
  // P5.9 relevant topics: what happened to this person today gets talked about.
  for (const t of view.hotTopics) if (!out.includes(t)) out.push(t);
  const shuffled = rng.shuffle(out);
  if (view.hotTopics.length > 0 && rng.next() < 0.7) {
    const hot = shuffled.find((t) => view.hotTopics.includes(t));
    if (hot) {
      shuffled.splice(shuffled.indexOf(hot), 1);
      shuffled.unshift(hot);
    }
  }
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
