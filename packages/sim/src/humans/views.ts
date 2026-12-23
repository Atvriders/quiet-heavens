import { TICKS_PER_DAY, TICKS_PER_YEAR, calendarAt, clipText, type HumanCreateInput, type HumanDetail, type HumanView, type PeopleView, type StatsView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from './model.js';
import { ageOf, clamp01, round3, stageFor } from './model.js';
import { relationshipsFor } from '../social/relationships.js';
import { familyMembersFor, familyTraditionsFor } from '../family/family.js';
import { intelligibility } from '../lexicon/intelligibility.js';
import { urgentNeed } from './model.js';
import { murmurPressure } from '../murmur/pressure.js';
import { followersCount } from '../ages/follow.js';

export function humanView(_state: WorldState, h: Human, tick: number): HumanView {
  return {
    id: h.id,
    name: h.name,
    sex: h.sex,
    ageYears: Math.floor(ageOf(h, tick)),
    stage: stageFor(ageOf(h, tick)),
    peopleId: h.peopleId,
    x: h.x,
    y: h.y,
    action: h.action?.kind ?? null,
    lod: h.lod,
    alive: h.alive,
    roles: h.roles.slice(0, 2),
    faith: round3(h.belief.faith),
    awareness: h.belief.awareness,
    appearance: h.appearance,
  };
}

export function humanDetail(state: WorldState, h: Human): HumanDetail {
  const base = humanView(state, h, state.tick);
  // The inspector's "recent thoughts" carry the action history until minds land (P3).
  const thoughts: Array<{ tick: number; text: string }> = h.recentActions.slice(-12).map((a) => ({ tick: a.tick, text: a.kind }));
  const need = urgentNeed(h.needs);
  if (need) thoughts.push({ tick: state.tick, text: `I am ${need === 'hydration' ? 'thirsty' : need === 'satiety' ? 'hungry' : need === 'warmth' ? 'cold' : need === 'energy' ? 'tired' : need}.` });
  if (h.action) thoughts.push({ tick: h.action.startedTick, text: `${h.action.kind} in progress.` });
  for (const moment of h.recentMoments.slice(-6)) thoughts.push({ tick: state.tick, text: moment });
  return {
    ...base,
    birthTick: h.birthTick,
    generation: h.generation,
    parents: h.parents,
    partnerId: h.partnerId,
    children: h.children,
    householdId: h.householdId,
    traits: h.traits,
    needs: h.needs,
    mood: h.mood,
    knowledge: [...h.knowledge],
    skills: h.skills,
    inventory: h.inventory.map((i) => ({
      item: i.item as import('@qh/contracts').ItemKind,
      qty: i.qty,
      ...(i.relic ? { relic: { ...i.relic, holders: [...i.relic.holders] } } : {}),
    })),
    plan: planFor(state, h),
    belief: {
      heardVoice: h.belief.heardVoice,
      firstHeardTick: h.belief.firstHeardTick,
      conception: h.belief.conception,
      stance: h.belief.stance,
      doubts: h.belief.doubts,
      faith: h.belief.faith,
      components: h.belief.components,
      awareness: h.belief.awareness,
      sightings: h.belief.sightings,
      knownRules: h.belief.knownRules,
      messenger: h.belief.messenger,
      trustInVoice: h.belief.trustInVoice,
      devotions: h.belief.devotions,
    },
    relationships: relationshipsFor(state, h),
    family: familyMembersFor(state, h),
    familyTraditions: familyTraditionsFor(state, h),
    recentThoughts: thoughts,
    influence: h.influence,
    devotions: h.belief.devotions.map((d) => ({ deityId: d.deityId, devotion: d.devotion })),
    pendingMind: state.mindRequests.filter((r) => r.subjects.includes(h.id)).length,
    deathTick: h.deathTick,
    deathCause: h.deathCause,
    status: h.status ?? 'free',
    servantToKingdomId: state.people.find((p) => p.id === h.peopleId)?.servantToKingdomId ?? null,
    servantUntilTick: h.servantUntilTick ?? null,
    kingdom: (() => {
      const kingdom = (state.kingdoms ?? []).find((k) => k.peopleId === h.peopleId);
      if (!kingdom) return null;
      const king = state.humans.find((o) => o.id === kingdom.kingId);
      return {
        peopleId: kingdom.peopleId,
        kingId: kingdom.kingId,
        kingName: king?.name ?? null,
        divineRight: kingdom.divineRight,
      };
    })(),
  };
}

function planFor(state: WorldState, h: Human): HumanDetail['plan'] {
  if (h.planSteps.length === 0) return null;
  // C-DAYS §4: the whole day's plan, with what has become of each step so far.
  const fate = { begun: ' (now)', done: ' (done)', dropped: ' (not today)' };
  const steps = h.planSteps.map((s) => `${s.when}: ${s.action}${s.fate ? fate[s.fate] : ''}`);
  const first = h.planSteps.find((s) => !s.fate || s.fate === 'begun') ?? h.planSteps.at(-1)!;
  return {
    summary: first.why && first.why.trim() ? clipText(first.why, 160) : `${first.action} first`,
    steps,
    madeTick: h.mind.lastPlanTick ?? state.tick,
    source: first.source,
  };
}

export function peoplesView(state: WorldState): PeopleView[] {
  return state.people.map((p) => {
    const members = state.humans.filter((h) => h.alive && h.peopleId === p.id);
    const faith = members.length === 0 ? 0 : round3(members.reduce((s, h) => s + h.belief.faith, 0) / members.length);
    const awareness = members.length === 0 ? 0 : Math.max(...members.map((h) => h.belief.awareness));
    return {
      id: p.id,
      name: p.name,
      gloss: p.gloss,
      hue: p.hue,
      foundedTick: p.foundedTick,
      parentId: p.parentId,
      population: members.length,
      faith,
      awareness,
      settlements: state.settlements
        .filter((st) => st.peopleId === p.id)
        .map((st) => ({ id: st.id, peopleId: st.peopleId, name: st.name, x: st.x, y: st.y })),
      intelligibility: state.people
        .filter((o) => o.id !== p.id)
        .map((o) => ({ peopleId: o.id, value: round3(intelligibility(p.lexicon, o.lexicon)) })),
      ...(p.represented ? { represented: true } : {}),
      kingdom: (() => {
        const kingdom = (state.kingdoms ?? []).find((k) => k.peopleId === p.id);
        if (!kingdom) return null;
        const king = state.humans.find((h) => h.id === kingdom.kingId);
        return {
          kingId: kingdom.kingId,
          kingName: king?.name ?? null,
          divineRight: kingdom.divineRight,
          foundedTick: kingdom.foundedTick,
        };
      })(),
    };
  });
}

export function statsView(state: WorldState): StatsView {
  const cal = calendarAt(state.tick);
  const living = state.humans.filter((h) => h.alive);
  const faith = living.length === 0 ? 0 : round3(living.reduce((s, h) => s + h.belief.faith, 0) / living.length);
  return {
    tick: state.tick,
    calendar: cal,
    faith,
    awareness: living.length === 0 ? 0 : Math.max(...living.map((h) => h.belief.awareness)),
    population: living.length,
    followers: state.messengerId === null ? null : followersCount(state),
    murmurPressure: state.murmurAwakeTick === null ? null : Math.round(murmurPressure(state) * 10) / 10,
    peoples: state.people.length,
    // ext: r3 C-INTERVENTIONS
    interventions: state.interventions ?? 0,
  };
}

export function createHumanInputCheck(input: HumanCreateInput): string | null {
  if (!input.name || !/^[A-Za-z][A-Za-z '-]{0,23}$/.test(input.name)) return 'invalid_input';
  if (input.sex !== 'F' && input.sex !== 'M') return 'invalid_input';
  if (input.ageYears !== undefined && (input.ageYears < 16 || input.ageYears > 40)) return 'invalid_input';
  if (input.surprise && input.traits) return 'invalid_input';
  return null;
}

export { TICKS_PER_DAY, TICKS_PER_YEAR, clamp01 };
