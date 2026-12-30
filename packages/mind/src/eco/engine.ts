import { CRUEL, Rng, fitsAsName, type MemoryItem, type MindRequest, type NewsKnown, type PersonContext, type Role } from '@qh/contracts';
import { loadCorpus } from './corpus.js';
import { eraOf, faithBandOf, moodBandOf, needOf, ownSlots, relationshipOf } from './features.js';
import { canSpeakOf, knownTo, needsOf } from './known.js';
import { intentionsFor } from './plans.js';
import { profileGroup, profileOf } from './profiles.js';
import { capitalizeSentences, expandGrammar, fillSlots, fixDoubledArticles, slotsIn } from './grammar.js';
import { matches, scoreFragment, select } from './select.js';
import { applyVoice, speechWeight, stageLimit, voiceFor } from './voice.js';
import { faithStanceOf, tagsFor } from './tags.js';
import { ecoFallback } from '../providers/Eco.js';
import type { ChronicleTemplatePayload } from '../templates/chronicle.js';
import type { BiographyTemplatePayload } from '../templates/biography.js';
import { ecoChronicle, ecoBiography } from './chronicle.js';
import { compileCommandment } from './compile.js';
import { retellText, type RetellSwap } from './retell.js';
import { ecoMurmurChat, ecoMurmurPlan, type EcoMurmurPlanInput, type EcoMurmurChatOut } from '../templates/murmur.js';
import type { EcoCorpus, EcoFragment, EcoPart, EcoPartRecord, EcoWorldView } from './types.js';
import { loadTalk } from './talk/data.js';
import { prepare, talkTo } from './talk/talk.js';
import { gossipEnd, gossipKnowing, gossipMore, gossipReact, gossipTell } from './talk/gossip.js';
import type { TalkData } from './talk/types.js';

type FeatureRecord = Record<string, string | number | boolean>;

/** `n` of a longer list, evenly spread over all of it from a chance start. A list that is short enough stays as it is. */
function draw<T>(list: readonly T[], n: number, rng: Rng): readonly T[] {
  if (list.length <= n) return list;
  const start = rng.next();
  return Array.from({ length: n }, (_, i) => list[Math.floor(((i + start) * list.length) / n)]!);
}

interface Chosen {
  fragment: EcoFragment;
  text: string;
  parts: EcoPartRecord[];
}

/** C-ECO-R4 §2: what people say aloud. Thoughts, memories and insights are not speech and have no word limit. */
const SPOKEN = new Set([
  'CONVERSE_SCENE/opener', 'CONVERSE_SCENE/beat', 'CONVERSE_SCENE/response', 'CONVERSE_SCENE/closer', 'CONVERSE_TURN/line',
  'REACT/line', 'DECIDE/line', 'PLAN/prayer',
  'REPLY/opener', 'REPLY/surprise', 'REPLY/answer', 'REPLY/aside', 'REPLY/core', 'REPLY/followup', 'REPLY/echo', 'REPLY/situation',
]);
/** C-ECO-R4 §5: parts that are left out when this speaker used every fitting line in the last 30 days. */
const OPTIONAL = new Set([
  'CONVERSE_SCENE/opener', 'CONVERSE_SCENE/closer', 'REACT/line', 'DECIDE/line',
  'REPLY/opener', 'REPLY/surprise', 'REPLY/aside', 'REPLY/followup', 'REPLY/echo', 'REPLY/situation',
]);
/** C-ECO-R4 §1: the longest single line. A longer one is not chosen; nothing is cut. */
const MAX_LINE = 160;
/** r5: how many moments the engine remembers the fitting lines of, and r7: how many lines in all of them together */
const MOMENTS_KEPT = 4000;
const LINES_KEPT = 2_000_000;
/**
 * r7: a choice looks at so many of the lines that fit, drawn anew each time. In 2.1.1 at most 250 fitted any moment; with
 * many times the text there are thousands, and choosing must not take longer for that.
 */
const ENOUGH = 500;
const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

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
    side: view.eventSide ?? '',
    intent: view.intent,
    contact: view.contact,
    stanceBand: STANCE_BAND(view.stance),
    awareness: view.awareness,
    // C-ECO-R3 §5: a fragment with when.situation matches only that situation.
    situation: view.situation ?? '',
    water: view.water ?? '',
    about: view.about ?? '',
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
  /** the corpus by "KIND/part", so a choice looks only at the lines that could be said there */
  private readonly byPart = new Map<string, EcoFragment[]>();
  /** r5: the names of the conditions that the lines of a part use, and the lines that fitted each moment so far */
  private readonly conditions = new Map<string, string[]>();
  /** r7: each different set of conditions in a part once, and which of them each line has: they are few, however many lines there are */
  private readonly moments = new Map<string, { sets: ReadonlyArray<EcoFragment['when']>; of: Uint32Array }>();
  private readonly shapes = new Map<EcoFragment, { slots: readonly string[]; afterArticle: readonly string[]; words: number }>();
  private readonly fitting = new Map<string, readonly EcoFragment[]>();
  private kept = 0;
  /** r5: the answers written for one line of a talk, by the id of that line */
  private readonly answers = new Map<string, EcoFragment[]>();
  /** r5: what the corpus has something to say about */
  private readonly topics = new Set<string>();
  /** C-ECO-R4 §7: the discoveries a line depends on; only lines that depend on any are here */
  private readonly needs = new Map<EcoFragment, ReturnType<typeof needsOf>>();

  /** r7 C-MATTERS: what people can talk about, read when somebody first speaks to them */
  private talkData: TalkData | null = null;

  constructor(private corpus: EcoCorpus = loadCorpus(), private readonly loadTalkData: () => TalkData = loadTalk) {
    for (const f of corpus.fragments) {
      const own = f.part === 'response' && f.when.to !== undefined;
      const [lines, key] = own ? [this.answers, String(f.when.to)] : [this.byPart, `${f.kind}/${f.part}`];
      const list = lines.get(key);
      if (list) list.push(f);
      else lines.set(key, [f]);
      if (f.part === 'beat') this.topics.add(String(f.when.topic));
      const needs = needsOf(f.text);
      if (needs.length > 0) this.needs.set(f, needs);
    }
    for (const [key, lines] of this.byPart) {
      const sets: Array<EcoFragment['when']> = [];
      const known = new Map<string, number>();
      const of = Uint32Array.from(lines, (f) => {
        const id = JSON.stringify(f.when);
        const at = known.get(id) ?? sets.push(f.when) - 1;
        known.set(id, at);
        return at;
      });
      this.moments.set(key, { sets, of });
      this.conditions.set(key, [...new Set(sets.flatMap((when) => Object.keys(when)))]);
    }
  }

  /** r7: gets ready for the first message in small steps, so that nobody has to wait: not for that answer, and not for the world now */
  *warmUp(): Generator<void> {
    this.talkData ??= this.loadTalkData();
    yield;
    yield* prepare(this.talkData);
  }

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
        return ecoMurmurPlan(req.payload as Partial<EcoMurmurPlanInput>, rng, this.byPart.get('MURMUR_PLAN/whisper') ?? []);
      case 'MURMUR_CHAT':
        return ecoMurmurChat(
          req.payload as { creatorMessage?: string; mood?: string; heraldKnown?: boolean; recentReplies?: string[] },
          rng,
          this.byPart.get('MURMUR_CHAT/line') ?? [],
        ) as EcoMurmurChatOut;
      case 'CHRONICLE':
        return ecoChronicle(req.payload as ChronicleTemplatePayload, rng, this.byPart.get('CHRONICLE/sentence') ?? []);
      case 'BIOGRAPHY':
        return ecoBiography(req.payload as BiographyTemplatePayload, rng, ['opener', 'line', 'memory', 'conception'].flatMap((part) => this.byPart.get(`BIOGRAPHY/${part}`) ?? []));
      default:
        return ecoFallback(req.kind);
    }
  }

  // ---- selection -------------------------------------------------------

  /** The lines of a part whose conditions fit the moment. The same moment is looked up once. */
  private linesFor(key: string, feat: FeatureRecord): readonly EcoFragment[] {
    const moment = [key, ...(this.conditions.get(key) ?? []).map((name) => String(feat[name]))].join('|');
    let lines = this.fitting.get(moment);
    if (!lines) {
      const { sets, of } = this.moments.get(key) ?? { sets: [], of: [] };
      const fits = sets.map((when) => matches(when, feat));
      lines = (this.byPart.get(key) ?? []).filter((_, i) => fits[of[i]!]);
      if (this.fitting.size >= MOMENTS_KEPT || this.kept > LINES_KEPT) {
        this.fitting.clear();
        this.kept = 0;
      }
      this.kept += lines.length;
      this.fitting.set(moment, lines);
    }
    return lines;
  }

  /** r7: enough of the lines to choose among. Each kind that would go before the others is drawn from the whole list, too, so that none gets lost. */
  private enough(lines: readonly EcoFragment[], first: ReadonlyArray<(f: EcoFragment) => boolean>, rng: Rng): readonly EcoFragment[] {
    if (lines.length <= ENOUGH) return lines;
    const theirs = first.map((goes) => lines.filter(goes)).filter((l) => l.length > 0);
    const each = Math.floor(ENOUGH / (theirs.length + 1));
    return [...new Set([...theirs, lines].flatMap((l) => draw(l, each, rng)))];
  }

  /**
   * C-ECO-R4: a whole written line that fits the moment, is short enough for the speaker's age, and that this speaker
   * has not used in the last 30 days. When every fitting line was used: null for an optional part, else the one used
   * longest ago. r5, `how`: `preferred` lines go first; `own` are the answers to choose among instead, or null; `optional`
   * says which of the two it is here.
   */
  private choose(
    kind: MindRequest['kind'],
    part: EcoFragment['part'],
    view: EcoWorldView,
    rng: Rng,
    extra: Record<string, string> = {},
    how: { preferred?: (f: EcoFragment) => boolean; own?: readonly EcoFragment[]; optional?: boolean } = {},
  ): Chosen | null {
    const { preferred, own } = how;
    const feat = featuresOf(view, extra);
    const key = `${kind}/${part}`;
    const young = view.stage === 'infant' || view.stage === 'child';
    const ofTheirAge = (f: EcoFragment): boolean => f.when.stage === view.stage;
    const ofTheDecision = (f: EcoFragment): boolean => String(f.when.decision ?? '') === extra.decision;
    const fitting = own?.filter((f) => matches(f.when, feat)) ?? this.linesFor(key, feat);
    let pool = this.enough(fitting, [...(extra.decision ? [ofTheDecision] : []), ...(young ? [ofTheirAge] : []), ...(preferred ? [preferred] : [])], rng)
      .filter((f) => this.slotsFit(f, view));
    const optional = how.optional ?? (own !== undefined || OPTIONAL.has(key));
    // C-ECO-R4 §7: nobody talks about a thing that their people have not worked out yet.
    const { known } = view;
    if (known) {
      const sayable = pool.filter((f) => canSpeakOf(this.needs.get(f) ?? [], known));
      if (sayable.length > 0 || optional) pool = sayable;
    }
    // Round-2 decisions have decision-specific reasons; prefer them when present.
    if (extra.decision) {
      const specific = pool.filter(ofTheDecision);
      if (specific.length > 0) pool = specific;
    }
    // C-ECO-R4 §2: babies and children say the lines written for their age, where there are any.
    if (young) {
      const theirs = pool.filter(ofTheirAge);
      if (theirs.length > 0) pool = theirs;
    }
    const limit = SPOKEN.has(key) ? stageLimit(view.stage) : Infinity;
    if (limit !== Infinity) {
      const lengths = new Map(pool.map((f) => [f.id, this.wordsIn(f, view)]));
      const short = pool.filter((f) => lengths.get(f.id)! <= limit);
      const least = Math.min(...lengths.values());
      pool = short.length > 0 || optional ? short : pool.filter((f) => lengths.get(f.id) === least);
    }
    if (preferred && pool.some(preferred)) pool = pool.filter(preferred);
    if (pool.length === 0) return null;
    const { recent, personId } = view;
    const unused = pool.filter((f) => recent.own(personId, f.id) === undefined);
    const quiet = unused.filter((f) => !recent.air(f.id));
    const fresh = quiet.length > 0 || optional ? quiet : unused;
    if (fresh.length === 0) {
      if (optional) return null;
      const oldest = pool.reduce((a, b) => (recent.own(personId, a.id)! <= recent.own(personId, b.id)! ? a : b));
      return this.renderFragment(oldest, view, rng);
    }
    const voice = voiceFor(view.personId, view.profile, view.voiceName);
    const spoken = SPOKEN.has(key);
    const weighted = fresh.map((f) => Math.max(0.0001,
      (scoreFragment(f, feat, recent, true) ?? 0) *
      (spoken ? speechWeight(this.wordsIn(f, view), f.tags.emotions ?? [], voice, view.profile) : 1)));
    const said = new Set(view.recentLines);
    let last: Chosen | null = null;
    for (let attempt = 0; attempt < 32; attempt++) {
      const picked = rng.weighted(fresh, weighted);
      const rendered = picked && this.renderFragment(picked, view, rng);
      if (!rendered || (SPOKEN.has(key) && rendered.text.length > MAX_LINE)) continue;
      if (!said.has(rendered.text)) return rendered;
      last = rendered;
    }
    return optional ? null : last;
  }

  /** What is asked about a line again and again: its {slots}, those behind an article, and its words with one for each slot. */
  private shapeOf(fragment: EcoFragment): { slots: readonly string[]; afterArticle: readonly string[]; words: number } {
    let shape = this.shapes.get(fragment);
    if (!shape) {
      const slots = slotsIn(fragment.text);
      const afterArticle = slots.filter((name) => new RegExp(`(?:^|\\s)(?:the|a|an|our|your|this)\\s+\\{${name}\\}`, 'i').test(fragment.text));
      shape = { slots, afterArticle, words: wordCount(fragment.text) };
      this.shapes.set(fragment, shape);
    }
    return shape;
  }

  private slotsFit(fragment: EcoFragment, view: EcoWorldView): boolean {
    const { slots } = this.shapeOf(fragment);
    const values = view.slots;
    for (let i = 0; i < slots.length; i++) {
      const raw = values[slots[i]!];
      if (raw === undefined || raw === '') return false;
    }
    return true;
  }

  private wordsIn(fragment: EcoFragment, view: EcoWorldView): number {
    const { slots, words } = this.shapeOf(fragment);
    if (slots.length === 0) return words;
    const values = this.slotsFor(fragment, view);
    return values ? slots.reduce((n, name) => n + wordCount(values[name]!) - 1, words) : words;
  }

  private chooseAny(kind: MindRequest['kind'], part: EcoFragment['part'], view: EcoWorldView, rng: Rng): Chosen | null {
    const { known } = view;
    const candidates = (this.byPart.get(`${kind}/${part}`) ?? []).filter((f) => !known || canSpeakOf(this.needs.get(f) ?? [], known));
    if (candidates.length === 0) return null;
    for (let attempt = 0; attempt < 16; attempt++) {
      const picked = select(candidates, () => 1, rng);
      if (!picked) return null;
      const rendered = this.renderFragment(picked, view, rng);
      if (rendered) return rendered;
    }
    return null;
  }

  private slotsFor(fragment: EcoFragment, view: EcoWorldView): Record<string, string> | null {
    const { slots, afterArticle } = this.shapeOf(fragment);
    const out: Record<string, string> = {};
    for (const name of slots) {
      const raw = view.slots[name];
      if (raw === undefined || raw === '') return null;
      out[name] = String(raw).trim();
    }
    // C-ECO-R2: a slot value beginning with "the" after a literal "the" drops
    // one of them; the recorded value is the value actually used.
    for (const name of afterArticle) out[name] = out[name]!.replace(/^(?:the|a|an)\s+/i, '');
    return out;
  }

  private renderFragment(
    fragment: EcoFragment,
    view: EcoWorldView,
    rng: Rng,
  ): Chosen | null {
    const slots = this.slotsFor(fragment, view);
    if (!slots) return null;
    const expanded = expandGrammar(fragment.text, this.corpus.grammar, rng);
    const filled = fillSlots(expanded, slots);
    if (filled === null || !filled.trim()) return null;
    const deduped = fixDoubledArticles(filled.trim());
    let text = fragment.kind === 'NAME' ? deduped : capitalizeSentences(deduped);
    const voice = voiceFor(view.personId, view.profile, view.voiceName);
    const allowExclaim =
      fragment.part === 'opener' ||
      fragment.part === 'closer' ||
      (fragment.tags.emotions ?? []).some((e) => e === 'joy' || e === 'hope');
    const plain = fragment.kind === 'REPLY' && ['opener', 'surprise', 'answer', 'aside'].includes(fragment.part);
    const spoken = SPOKEN.has(`${fragment.kind}/${fragment.part}`);
    const allowTic = spoken && !plain && stageLimit(view.stage) === Infinity;
    if (spoken) text = applyVoice(text, voice, rng, { allowTic, allowExclaim });
    return { fragment, text, parts: [{ fragmentId: fragment.id, text, slots }] };
  }

  private textOr(kind: MindRequest['kind'], part: EcoFragment['part'], view: EcoWorldView, rng: Rng, fallback: string, extra: Record<string, string> = {}): { text: string; fragment: EcoFragment | null; parts: EcoPartRecord[] } {
    const chosen = this.choose(kind, part, view, rng, extra) ?? this.chooseAny(kind, part, view, rng);
    return chosen ? { text: chosen.text, fragment: chosen.fragment, parts: chosen.parts } : { text: fallback, fragment: null, parts: [] };
  }

  // ---- kinds -----------------------------------------------------------

  private plan(_req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    // C-ECO-R6 §3: every second thought is about the water, as long as there is one.
    const ofTheWater = view.water && rng.next() < 0.5 ? { preferred: (f: EcoFragment): boolean => f.when.water !== undefined } : {};
    const thought = this.choose('PLAN', 'thought', view, rng, {}, ofTheWater);
    const fragments = thought ? [thought.fragment] : [];
    const prayerChosen = this.choose('PLAN', 'prayer', view, rng);
    if (prayerChosen) fragments.push(prayerChosen.fragment);
    const tags = tagsFor(fragments, view, rng);
    return {
      thought: thought?.text ?? '',
      thoughtParts: thought?.parts ?? [],
      intentions: intentionsFor(view, rng),
      prayer: prayerChosen?.text ?? null,
      prayerParts: prayerChosen?.parts ?? [],
      prayerTo: prayerChosen ? view.voiceName : null,
      idea: null,
      coin: [],
      tags,
    };
  }

  private react(_req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    // r5: what was done to them or by them has lines of its own; the others are for whoever was near.
    const theirSide = view.eventSide ? { preferred: (f: EcoFragment): boolean => f.when.side !== undefined } : {};
    const memory = this.choose('REACT', 'memory', view, rng, {}, theirSide);
    const saysChosen = view.stage === 'infant' ? null : this.choose('REACT', 'line', view, rng, {}, theirSide);
    const thought = this.choose('REACT', 'thought', view, rng, {}, theirSide);
    const fragments = [memory, saysChosen, thought].flatMap((chosen) => (chosen ? [chosen.fragment] : []));
    const emotions = emotionsForEvent(view.eventClass, view.eventSide);
    return {
      thought: thought?.text ?? '',
      thoughtParts: thought?.parts ?? [],
      says: saysChosen ? [{ to: null, text: saysChosen.text, parts: saysChosen.parts }] : [],
      memory: {
        text: memory?.text ?? (view.slots.event || 'Something happened today worth keeping.'),
        importance: view.eventClass === 'death' ? 9 : view.eventClass === 'birth' ? 8 : 6,
        parts: memory?.parts ?? [],
      },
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

  /**
   * r5 C-TALK: two people take turns. Whoever did not speak last raises the next topic, the other one answers, and a line
   * that has answers written for it gets one of those.
   */
  private scene(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const [a, b] = req.persons;
    if (!a || !b) return ecoFallback('CONVERSE_SCENE');
    const people = req.persons.slice(0, 4);
    const otherThan = (p: PersonContext): PersonContext => (p === a ? b : a);
    const views = new Map(people.map((p) => [p, this.viewFor(req, view, p, otherThan(p))]));
    // "I'm {need} too" is only for two who need the same.
    if (views.get(b)!.need !== views.get(a)!.need) delete views.get(b)!.slots.need;
    const lines: Array<{
      speaker: string;
      text: string;
      gesture: string | null;
      mentionsCreator: boolean;
      stance: number;
      parts: EcoPartRecord[];
    }> = [];
    let last: PersonContext | null = null;
    const used = new Set<string>();
    const say = (speaker: PersonContext, part: EcoPart, extra: Record<string, string>, how: { own?: readonly EcoFragment[]; optional?: boolean } = {}): Chosen | null => {
      const theirs = views.get(speaker)!;
      const chosen = this.choose('CONVERSE_SCENE', part, theirs, rng, extra, { ...how, preferred: (f) => !used.has(f.id) });
      if (!chosen) return null;
      used.add(chosen.fragment.id);
      lines.push({
        speaker: speaker.name,
        text: chosen.text,
        gesture: rng.next() < 0.2 ? 'nods' : null,
        mentionsCreator: chosen.fragment.tags.mentionsCreator === true,
        stance: tagsFor([chosen.fragment], theirs, rng).stanceToCreator,
        parts: chosen.parts,
      });
      last = speaker;
      return chosen;
    };
    const answer = (speaker: PersonContext, { fragment }: Chosen): Chosen | null => {
      const own = this.answers.get(fragment.id);
      return own ? say(speaker, 'response', { to: fragment.id }, { own }) : null;
    };
    // C-ECO-R3 §5b: people often just start or stop — opener p 0.6, closer p 0.5.
    const greeting = rng.next() < 0.6 ? say(a, 'opener', { relationship: relationshipIn(req, a, b) }) : null;
    if (greeting && (greeting.text.endsWith('?') || rng.next() < 0.5)) answer(b, greeting);
    // C-GOSSIP: one topic may be news that one of them has for the other.
    const news = req.payload.news as NewsKnown | undefined;
    const newsTeller = news && typeof news.teller === 'number' ? people.find((p) => p.id === news.teller) : undefined;
    const newsListener = newsTeller ? otherThan(newsTeller) : undefined;
    const gossipData = (this.talkData ??= this.loadTalkData());
    let told = false;
    let gossipDone = false;
    const saySpoken = (speaker: PersonContext, spoken: ReturnType<typeof gossipTell>): boolean => {
      if (!spoken) return false;
      for (const part of spoken.parts) used.add(part.fragmentId);
      lines.push({
        speaker: speaker.name,
        text: spoken.text,
        gesture: null,
        mentionsCreator: /voice/i.test(spoken.text),
        stance: Math.max(-1, Math.min(1, views.get(speaker)!.stance)),
        parts: spoken.parts,
      });
      last = speaker;
      return true;
    };
    if (news && newsTeller && newsListener) {
      const tellerKnowing = gossipKnowing(req, views.get(newsTeller)!, newsTeller, gossipData);
      if (saySpoken(newsTeller, gossipTell(tellerKnowing, news, rng))) {
        told = true;
        gossipDone = true;
        const subject = news.moment.who[0] ?? { id: newsTeller.id, name: newsTeller.name };
        const subjectPerson = req.persons.find((p) => p.id === subject.id || p.name === subject.name);
        const him = subjectPerson?.sex === 'F' ? 'her' : subjectPerson?.sex === 'M' ? 'him' : 'them';
        const listenerKnowing = gossipKnowing(req, views.get(newsListener)!, newsListener, gossipData);
        saySpoken(newsListener, gossipReact(listenerKnowing, news, rng, subject.name, him));
        if (rng.next() < 1 / 3) saySpoken(newsListener, gossipMore(listenerKnowing, news, rng, subject.name, him));
      }
    }
    let topicsLeft = rng.next() < 0.5 ? 1 : 2;
    if (gossipDone) topicsLeft = Math.max(0, topicsLeft - 1);
    let firstTopic = '';
    const topics = topicsAvailable(view, rng, this.topics);
    // Whoever has said all they have to say about one thing this month speaks of another, and only then says something again.
    for (const [i, about] of [...topics, ...topics].entries()) {
      const again = i >= topics.length;
      if (topicsLeft === 0 || (again && firstTopic)) break;
      const theirOwn = TOPIC_OF_ONE[about];
      const them = theirOwn && [a, b].find((p) => p.roles.includes(theirOwn.role));
      const topic = them ? theirOwn.topic : about;
      if (!this.topics.has(topic)) continue;
      // Their need, their child: only the first person's made it a topic.
      const speaker: PersonContext = them ? otherThan(them) : topic === 'shared_need' || topic === 'child' ? a : last ? otherThan(last) : rng.pick([a, b]);
      const said = say(speaker, 'beat', { topic }, { optional: !again });
      if (!said) continue;
      const listener = otherThan(speaker);
      const theirNeed = views.get(speaker)!.need;
      if (!answer(listener, said)) say(listener, 'response', topic === 'shared_need' ? { topic, need: theirNeed } : { topic });
      firstTopic ||= topic;
      topicsLeft--;
    }
    if (rng.next() < 0.5) {
      if (gossipDone && rng.next() < 0.5) {
        const closer = last ? otherThan(last) : a;
        saySpoken(closer, gossipEnd(gossipKnowing(req, views.get(closer)!, closer, gossipData), rng));
      } else {
        say(last ? otherThan(last) : a, 'closer', {});
      }
    }
    const outcomes = people.map((p) => {
      const theirs = views.get(p)!;
      const mem = this.choose('CONVERSE_SCENE', 'memory', theirs, rng, { topic: firstTopic }, { optional: true, preferred: (f) => !used.has(f.id) });
      if (mem) used.add(mem.fragment.id);
      return {
        name: p.name,
        memory: { text: mem?.text ?? whatTheySaid(otherThan(p).name, lines), importance: 3, parts: mem?.parts ?? [] },
        relationshipChanges: people
          .filter((o) => o.id !== p.id)
          .slice(0, 2)
          .map((o) => ({ name: o.name, affinity: 2, trust: 1, respect: 0 })),
        taught: null,
        storyTold: false,
        tags: tagsFor(mem ? [mem.fragment] : [], theirs, rng),
      };
    });
    return { lines: lines.slice(0, 8), coined: [], outcomes, ...(told ? { told: true } : {}) };
  }

  private turn(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const transcript = Array.isArray(req.payload.transcript) ? (req.payload.transcript as unknown[]) : [];
    const extra = {
      topic: topicsAvailable(view, rng, this.topics)[0] ?? 'weather',
      stanceBand: STANCE_BAND(view.stance),
    };
    const chosen =
      this.choose('CONVERSE_TURN', 'line', view, rng, extra) ??
      this.choose('CONVERSE_SCENE', 'beat', view, rng, extra) ??
      this.chooseAny('CONVERSE_TURN', 'line', view, rng);
    const thought = this.choose('PLAN', 'thought', view, rng);
    return {
      says: chosen?.text ?? '',
      parts: chosen?.parts ?? [],
      gesture: null,
      thought: thought?.text ?? '',
      thoughtParts: thought?.parts ?? [],
      endConversation: transcript.length >= 3,
      memory: null,
      relationshipChanges: [],
      coin: [],
      tags: tagsFor(chosen ? [chosen.fragment] : [], view, rng),
    };
  }

  private reflect(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const picks: Chosen[] = [];
    const count = rng.next() < 0.4 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const chosen = this.choose('REFLECT', 'insight', view, rng, {}, { preferred: (f) => f !== picks[0]?.fragment });
      if (chosen) picks.push(chosen);
    }
    const fragments = picks.map((p) => p.fragment);
    const tags = tagsFor(fragments, view, rng, view.faithBand === 'doubting' ? ['doubt'] : []);
    return {
      insights: picks.map((p) => ({
        text: p.text,
        importance: 4,
        parts: p.parts,
      })),
      lifeSummary: (req.persons[0]?.lifeSummary ?? '').slice(0, 400),
      conception: this.belief(view, 'conception'),
      doubts: view.faithBand === 'doubting' || view.faithBand === 'low' ? [this.belief(view, 'doubt')] : [],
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
    const decision = view.decision ?? String(req.payload.decision ?? '');
    let choice = options[0]!.id;
    // C-ECO-R6 §2: the simulation says how likely each choice is.
    const chances = view.chances;
    if (chances) choice = rng.weighted(options, options.map((o) => Math.max(0, chances[o.id] ?? 0))).id;
    else if (decision === 'bond') choice = rng.next() < 0.65 ? 'yes' : 'not_yet';
    else if (decision === 'keep_rule') choice = rng.next() < (view.faithBand === 'high' ? 0.8 : 0.5) ? 'keep' : 'break';
    else if (decision === 'follow_leader') choice = rng.next() < Number(req.payload.ecoFollowChance ?? 0.5) ? 'follow' : 'stay';
    else if (decision === 'defend_mob') choice = rng.next() < Number(req.payload.joinChance ?? 0.5) ? 'join' : 'refuse';
    else if (decision === 'follow_messenger') choice = rng.next() < Number(req.payload.joinChance ?? 0.5) ? 'follow' : 'refuse';
    else if (decision === 'contest_prophecy')
      choice = rng.next() < Number(req.payload.contestChance ?? 0) ? 'contest' : 'let_it_pass';
    else if (decision === 'persecute')
      choice = rng.next() < Number(req.payload.persecutionChance ?? 0.05) ? 'persecute' : 'let_it_pass';
    else if (decision === 'recant_or_stand') {
      const p = Number(req.payload.pRecant ?? 0.2);
      choice = rng.next() < p ? 'recant' : rng.next() < 0.15 ? 'flee' : 'stand';
    }
    else if (decision === 'lead_exodus') choice = rng.next() < 0.4 ? 'lead' : 'stay';
    else if (decision === 'join_exodus')
      choice = rng.next() < Number(req.payload.joinChance ?? 0.4) ? 'go' : 'stay';
    else if (decision === 'accept_idea') {
      const p = Math.max(0, Math.min(0.9, Number(req.payload.acceptChance ?? 0.2)));
      choice = rng.next() < p ? 'act' : 'ignore';
    } else if (decision === 'denounce_messenger') {
      const p = Math.max(0, Math.min(0.95, Number(req.payload.denounceChance ?? 0.3)));
      choice = rng.next() < p ? 'denounce' : 'say_nothing';
    } else if (decision === 'rescue_messenger') {
      const p = Math.max(0, Math.min(1, Number(req.payload.rescueChance ?? 0.15)));
      choice = rng.next() < p ? 'rescue' : 'stay_back';
    } else if (decision === 'make_servants') {
      const p = Math.max(0, Math.min(1, Number(req.payload.makeServantsChance ?? 0.02)));
      choice = rng.next() < p ? 'make_servants' : 'leave_them';
    } else if (decision === 'take_tribute') {
      const p = Math.max(0, Math.min(1, Number(req.payload.takeChance ?? 0.3)));
      choice = rng.next() < p ? 'take' : 'let_it_pass';
    } else if (decision === 'send_missionary') {
      const p = Math.max(0, Math.min(1, Number(req.payload.missionaryChance ?? 0.05)));
      choice = rng.next() < p ? 'send' : 'let_them_be';
    } else if (decision === 'hunt_fugitive') {
      const p = Math.max(0, Math.min(1, Number(req.payload.huntChance ?? 0.5)));
      choice = rng.next() < p ? 'hunt' : 'ignore';
    } else if (decision === 'hide_messenger') {
      const p = Math.max(0, Math.min(0.9, Number(req.payload.hideChance ?? 0.2)));
      choice = rng.next() < p ? 'hide' : 'refuse';
    } else choice = rng.pick(options).id;
    const reason = this.textOr('DECIDE', 'reason', view, rng, 'It is the safer road.', { decision, choice });
    // P5.9: incitement names the real target, defence names the real defender.
    let says: string | null = null;
    let lineFragment: EcoFragment | null = null;
    let saysParts: EcoPartRecord[] = [];
    if (decision === 'join_mob' || decision === 'defend_mob') {
      const line = this.choose('DECIDE', 'line', view, rng, { decision });
      if (line) {
        says = line.text;
        lineFragment = line.fragment;
        saysParts = line.parts;
      }
    }
    const fragments = [reason.fragment, lineFragment].filter((f): f is EcoFragment => f !== null);
    return {
      choice,
      reason: reason.text,
      reasonParts: reason.parts,
      says,
      saysParts,
      tags: tagsFor(fragments, view, rng),
    };
  }

  private name(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    // Pieces of the people's own words, cut after the vowels, so that a name sounds like one of theirs.
    const own = view.exampleWords.slice(0, 8).flatMap((word) => word.toLowerCase().match(/[^aeiou\W]*[aeiou]+(?:[^aeiou\W]+$)?/g) ?? []);
    const pool = [...new Set(own.length >= 3 ? own : [...own, 'ka', 'ro', 'mi', 'lu', 'sa', 'ne', 'vo'])];
    let out = '';
    for (let i = 0; i < 20 && !(out.length > 2 && out.length < 11 && fitsAsName(out)); i++) out = rng.shuffle([...pool]).slice(0, 2).join('');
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
   * C-ECO-R3 §4 reply composer: a core (intent × contact) plus at most one of
   * situation / echo / follow-up (in priority order) and an optional opener.
   * At most 3 sentences and 200 characters; optional parts are dropped whole
   * until it fits — the text is never clipped. No memory/event/story slots.
   * C-ASK §3: plain questions get their true answers instead of a core; what
   * else the message says gets its core after them.
   */
  private reply(req: MindRequest, view: EcoWorldView, rng: Rng): unknown {
    const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();
    const recent = new Set(view.recentLines.map(normalize));
    const slots = { ...view.slots };
    delete slots.event;
    delete slots.story_excerpt;
    const baseView: EcoWorldView = { ...view, slots };
    const sentenceCount = (text: string): number =>
      text.split(/(?<=[.!?…])\s+/).filter((s) => s.trim().length > 0).length;
    /** `more`: how many answers are still to come */
    const fits = (text: string, more = 0): boolean => text.length <= 200 - 60 * more && sentenceCount(text) <= 3 - more;
    let replyText = '';
    let replyParts: EcoPartRecord[] = [];
    // C-ECO-R4 §2: children and adolescents answer with the core alone.
    const whole = stageLimit(view.stage) === Infinity;
    // r7 C-MATTERS: the simulation says what they know, so they can talk about it. Older requests have no such facts.
    const talked = req.payload.talk ? talkTo({ req, view, data: (this.talkData ??= this.loadTalkData()), lent: this.lent(baseView, rng) }) : null;
    if (talked?.text) [replyText, replyParts] = [talked.text, talked.parts];
    for (let attempt = 0; attempt < 10 && !replyText && view.answers.length > 0; attempt++) {
      const spoken: Chosen[] = [];
      /** Says one more line if it fits; a line with room for the answers to come is taken first. */
      const add = (part: EcoPart, seen: EcoWorldView, extra: Record<string, string> = {}, more = 0): void => {
        const withIt = (text: string): string => [...spoken.map((c) => c.text), text].join(' ');
        const next = this.choose('REPLY', part, seen, rng, extra, { preferred: (f) => fits(withIt(f.text), more) });
        if (next && fits(withIt(next.text))) spoken.splice(part === 'opener' || part === 'surprise' ? 0 : spoken.length, 0, next);
      };
      view.answers.forEach(({ ask, state, slots }, i) =>
        add('answer', { ...baseView, slots: { ...baseView.slots, ...slots } }, { ask, state }, view.answers.length - 1 - i));
      if (view.restIntent && view.restIntent !== 'unclear') add('core', { ...baseView, intent: view.restIntent });
      // Whoever hears the voice for the first time says so before they answer.
      if (whole && view.contact === 'first') add('surprise', baseView);
      else if (whole && rng.next() < 0.15) add('opener', baseView);
      if (whole && spoken.length === 1 && !spoken[0]!.text.endsWith('?') && rng.next() < 0.3) add('aside', baseView);
      const text = spoken.map((c) => c.text).join(' ');
      if (!text || (recent.has(normalize(text)) && attempt < 9)) continue;
      replyText = text;
      replyParts = spoken.flatMap((c) => c.parts);
      break;
    }
    // C-ECO-R6 §4: a message about the great water gets an answer about it.
    const aboutIt = baseView.about ? { preferred: (f: EcoFragment): boolean => f.when.about !== undefined } : {};
    for (let attempt = 0; attempt < 10 && !replyText; attempt++) {
      const opener = whole && rng.next() < 0.35 ? this.choose('REPLY', 'opener', baseView, rng) : null;
      // C-ECO-R4 §6: a message that was not understood but names something gets a line about that name instead.
      const named = baseView.creatorEntities.slice(0, 3).join(' and ');
      const echoView: EcoWorldView = { ...baseView, slots: { ...baseView.slots, entities: named } };
      const lost = baseView.intent === 'unclear';
      const core = (lost && named && !baseView.about ? this.choose('REPLY', 'echo', echoView, rng) : null) ?? this.choose('REPLY', 'core', baseView, rng, {}, aboutIt);
      if (!core) continue;
      let extra: Chosen | null = null;
      if (!whole || lost) {
        // a short answer: the core alone
      } else if (baseView.situation && rng.next() < 0.5) {
        extra = this.choose('REPLY', 'situation', baseView, rng);
      } else if (named) {
        extra = this.choose('REPLY', 'echo', echoView, rng);
      } else if (rng.next() < 0.4) {
        extra = this.choose('REPLY', 'followup', baseView, rng);
      }
      let ordered: Chosen[] = [opener, core, extra].filter((x): x is Chosen => x !== null);
      let text = ordered.map((item) => item.text).join(' ');
      if (!fits(text)) {
        ordered = ordered.filter((item) => item !== extra);
        text = ordered.map((item) => item.text).join(' ');
      }
      if (!fits(text)) {
        ordered = ordered.filter((item) => item !== opener);
        text = ordered.map((item) => item.text).join(' ');
      }
      if (!fits(text)) continue;
      if (recent.has(normalize(text)) && attempt < 9) continue;
      replyText = text;
      replyParts = ordered.flatMap((item) => item.parts);
      break;
    }
    if (!replyText) {
      const only = this.chooseAny('REPLY', 'core', baseView, rng) ?? this.chooseAny('REPLY', 'opener', baseView, rng);
      replyText = only?.text ?? '';
      replyParts = only?.parts ?? [];
    }
    const thought = view.need === 'content' ? null : this.choose('PLAN', 'thought', view, rng);
    // C-ECO-R3 §3 removed the REPLY memory/thought/insight corpus parts. The
    // reply's own hand-written words are the core memory of the answer.
    const memoryText = replyText || 'The voice spoke to me.';
    // r7 C-ATTITUDE: what was said and done decides it. Requests without what they know keep the older way, by faith alone.
    const stance = talked?.stance ?? Math.max(-1, Math.min(1, faithStanceOf(view) * 0.92 + view.stance * 0.05 + (rng.next() - 0.5) * 0.04));
    const warm = stance > 0.2;
    const cold = stance < -0.2;
    const tone = talked?.left.tone ?? 0;
    const emotions = tone <= CRUEL ? [view.profile.includes('anxious') || view.profile === 'gentle' ? 'fear' : 'anger'] : cold ? ['doubt'] : warm ? [tone > 0.3 ? 'joy' : 'awe'] : ['hope'];
    return {
      reply: replyText,
      parts: replyParts,
      thought: (thought?.text ?? '').slice(0, 240),
      thoughtParts: thought?.parts ?? [],
      memory: { text: memoryText.slice(0, 280), importance: 7, parts: [] },
      conception: this.belief(view, 'conception'),
      willDo: null,
      ...(talked ? { left: talked.left } : {}),
      tellOthers: warm ? true : rng.next() < 0.5,
      coin: [],
      tags: { mentionsCreator: true, stanceToCreator: stance, thinksOfCreator: true, signature: 'none', emotions },
    };
  }

  /** r7 C-MATTERS: the older lines for the set questions of C-ASK, and the first surprise. */
  private lent(view: EcoWorldView, rng: Rng): Parameters<typeof talkTo>[0]['lent'] {
    const said = (c: Chosen | null): { text: string; parts: EcoPartRecord[] } | null => (c ? { text: c.text, parts: c.parts } : null);
    return {
      answer: ({ ask, state, slots }) => said(this.choose('REPLY', 'answer', { ...view, slots: { ...view.slots, ...slots } }, rng, { ask, state })),
      surprise: () => said(this.choose('REPLY', 'surprise', view, rng)),
    };
  }

  /** r5: what somebody believes, or doubts, about the voice. It is theirs: it stays the same as long as their faith does. */
  private belief(view: EcoWorldView, part: 'conception' | 'doubt'): string {
    const lines = this.linesFor(`REFLECT/${part}`, featuresOf(view));
    if (lines.length === 0) return part === 'doubt' ? 'It has not answered.' : conceptionFor(view);
    return Rng.fromSeed(view.worldSeed >>> 0, `eco-${part}|${view.personId}|${view.faithBand}`).pick([...lines]).text;
  }

  private retellSwaps(): RetellSwap[] {
    if (this.swaps === undefined) {
      this.swaps = (this.byPart.get('RETELL/line') ?? [])
        .filter((f) => typeof f.when.from === 'string' && typeof f.when.to === 'string')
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

  /** The same moment as one of the two who talk sees it: their own temperament, mood, need, faith, child and knowledge. */
  private viewFor(req: MindRequest, view: EcoWorldView, person: PersonContext, other: PersonContext): EcoWorldView {
    const shared = { ...view.slots };
    for (const own of ['name', 'partner', 'child', 'need', 'discovery']) delete shared[own];
    const beliefs = req.payload.participantBeliefs as Array<{ name?: string; faith?: number; heardVoice?: boolean; stance?: number }> | undefined;
    const belief = Array.isArray(beliefs) ? beliefs.find((one) => one.name === person.name) : undefined;
    return {
      ...view,
      personId: person.id,
      personName: person.name,
      profile: profileOf(person),
      stage: person.stage,
      role: person.roles[0] ?? 'none',
      era: eraOf(person),
      need: needOf(person),
      moodBand: moodBandOf(person),
      known: knownTo(person, view.named),
      ...(belief && { faith: belief.faith ?? 0, faithBand: faithBandOf(belief), stance: belief.stance ?? view.stance }),
      slots: { ...shared, ...ownSlots(req, person), other: other.name },
    };
  }
}

/** r5: what somebody remembers of a talk when there is no line about it that is still fresh: what the other one said. */
function whatTheySaid(name: string, lines: ReadonlyArray<{ speaker: string; text: string }>): string {
  const said = lines.filter((l) => l.speaker === name).sort((a, b) => b.text.length - a.text.length)[0]?.text;
  return said ? `${name} ${said.endsWith('?') ? 'asked me' : 'said'}: "${said}"` : `Talked with ${name}.`;
}

/** r5: topics that are about one person of the village. With that person, one talks to them, not about them. */
const TOPIC_OF_ONE: Record<string, { role: Role; topic: string }> = {
  messenger: { role: 'messenger', topic: 'to_messenger' },
  prophecy: { role: 'prophet', topic: 'to_prophet' },
};

/** r5: who the second is to the first. Requests from before `tie` have only the text about the first one's closest people. */
function relationshipIn(req: MindRequest, a: PersonContext, b: PersonContext): string {
  const { tie } = req.payload;
  if (typeof tie !== 'string') return relationshipOf(a, b.name);
  if (tie !== 'known' && tie !== 'stranger') return tie;
  return a.peopleName === b.peopleName ? (tie === 'known' ? 'neighbour' : 'stranger') : 'other_people';
}

function emotionsForEvent(eventClass: string, side = ''): string[] {
  // What a mob does to the one it is after, and to the one who called it, the simulation reckons itself.
  if (eventClass === 'mob' && side) return [];
  switch (eventClass) {
    case 'death':
      return ['grief'];
    case 'birth':
      return ['joy'];
    case 'fight':
    case 'mob':
      return ['fear', 'anger'];
    case 'persecution':
      return ['fear', 'anger'];
    case 'recant':
      return ['fear', 'doubt'];
    case 'exodus':
      return ['hope', 'fear'];
    case 'relic':
      return ['awe', 'grief'];
    case 'contest':
      return ['doubt', 'pride'];
    case 'haven':
      return ['awe', 'hope'];
    case 'discovery':
      return ['awe', 'joy'];
    case 'miracle':
    case 'voice_true':
      return ['awe'];
    case 'voice':
    case 'sighting':
      return ['awe', 'doubt'];
    // r6: what a wonder does to the mood, the simulation reckons itself (C-WONDERS §4)
    case 'dark_noon':
    case 'guiding_light':
    case 'rainbow':
    case 'spring':
    case 'dry_way':
    case 'wonder_tree':
    case 'herd_comes':
    case 'wolves_turn':
    case 'eyes_opened':
    case 'dream_sent':
    case 'shielded':
      return ['awe'];
    case 'water_warning':
      return ['fear'];
    case 'home_lost':
      return ['grief'];
    case 'came_aboard':
    case 'let_in':
      return ['gratitude'];
    case 'turned_away':
      return side === 'by_me' ? ['shame'] : ['anger'];
    case 'land_back':
      return ['joy'];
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

/** r5: everyday topics that were written later. They are open once the corpus has lines for them. */
const LATER_TOPICS = ['neighbours', 'animals', 'dreams', 'old_days'];

export function topicsAvailable(view: EcoWorldView, rng: Rng, written: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = [];
  const has = (k: string) => view.slots[k] !== undefined && view.slots[k] !== '';
  if (has('need') && view.need !== 'content') out.push('shared_need');
  out.push('food', 'weather', 'season', 'place', 'work', ...LATER_TOPICS.filter((topic) => written.has(topic)));
  if (has('event')) out.push('recent_event');
  if (view.faithBand !== 'unknowing') out.push('voice');
  if (has('child')) out.push('child');
  if (view.era === 'writing') out.push('story');
  if (has('landmark') && view.awareness >= 1) out.push('idol');
  if (view.eventClass === 'death') out.push('grief');
  if (view.eventClass === 'stranger') out.push('gossip');
  // P5.9 relevant topics: what happened to this person today gets talked about.
  for (const t of view.hotTopics) if (!out.includes(t) && (t !== 'great_water' || written.has(t))) out.push(t);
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
