import { TICKS_PER_DAY, TICKS_PER_YEAR, calendarAt, clipText, type DeityView, type HumanCreateInput, type HumanDetail, type HumanView, type PeopleView, type ReligiousLeaderView, type StatsView, type TradeLinkView, type TerritoryDisputeView } from '@qh/contracts';
import type { DeityState, WorldState } from '../core/state.js';
import type { Human } from './model.js';
import { ageOf, clamp01, round3, stageFor } from './model.js';
import { relationshipsFor } from '../social/relationships.js';
import { familyMembersFor, familyTraditionsFor } from '../family/family.js';
import { intelligibility } from '../lexicon/intelligibility.js';
import { urgentNeed } from './model.js';
import { murmurPressure } from '../murmur/pressure.js';
import { followersCount } from '../ages/follow.js';
import { occupationFor, specializationsFor } from '../society/labour.js';
import { culturalIdentityFor } from '../society/culture.js';
import { isPriest } from '../religion/priests.js';

export function deityViewFor(state: WorldState, d: DeityState): DeityView {
  const living = state.humans.filter((h) => h.alive);
  const followers = living.filter(
    (h) => h.religiousAffiliation === d.id || h.belief.devotions.some((x) => x.deityId === d.id && x.devotion >= 0.5),
  ).length;
  const priests = living.filter((h) => isPriest(state, h, d.id)).map((h) => h.id).sort((a, b) => a - b);
  const prophets = living
    .filter(
      (h) =>
        h.roles.includes('prophet') &&
        (h.religiousAffiliation === d.id || h.belief.devotions.some((x) => x.deityId === d.id && x.devotion >= 0.5)),
    )
    .map((h) => h.id)
    .sort((a, b) => a - b);
  return {
    id: d.id,
    name: d.name,
    gloss: d.gloss,
    domain: d.domain,
    peopleId: d.peopleId,
    bornTick: d.bornTick,
    origin: d.origin,
    store: d.store.map((x) => ({ ...x })),
    followers,
    priests,
    prophets,
  };
}

export function deitiesView(state: WorldState): DeityView[] {
  return state.deities.map((d) => deityViewFor(state, d));
}

function religiousLeadersFor(state: WorldState, peopleId: number, deities: readonly DeityView[]): ReligiousLeaderView[] {
  const out: ReligiousLeaderView[] = [];
  for (const h of state.humans) {
    if (!h.alive || h.peopleId !== peopleId) continue;
    if (h.roles.includes('priest')) {
      const served = deities
        .filter((d) => d.priests?.includes(h.id) || h.religiousAffiliation === d.id)
        .map((d) => d.id);
      out.push({ humanId: h.id, name: h.name, role: 'priest', deityIds: served });
    } else if (h.roles.includes('prophet')) {
      const served = deities
        .filter((d) => d.prophets?.includes(h.id) || h.religiousAffiliation === d.id)
        .map((d) => d.id);
      out.push({ humanId: h.id, name: h.name, role: 'prophet', deityIds: served });
    }
  }
  return out;
}

function tradeLinkView(state: WorldState, link: NonNullable<WorldState['tradeLinks']>[number]): TradeLinkView {
  const a = state.settlements.find((s) => s.id === link.aSettlementId);
  const b = state.settlements.find((s) => s.id === link.bSettlementId);
  return {
    id: link.id,
    aSettlementId: link.aSettlementId,
    bSettlementId: link.bSettlementId,
    aPeopleId: link.aPeopleId,
    bPeopleId: link.bPeopleId,
    aSettlementName: a?.name ?? null,
    bSettlementName: b?.name ?? null,
    firstTick: link.firstTick,
    lastTick: link.lastTick,
    exchanges: link.exchanges,
  };
}

function disputeView(d: NonNullable<WorldState['territorialDisputes']>[number]): TerritoryDisputeView {
  return {
    id: d.id,
    aPeopleId: d.aPeopleId,
    bPeopleId: d.bPeopleId,
    aSettlementId: d.aSettlementId,
    bSettlementId: d.bSettlementId,
    x: d.x,
    y: d.y,
    overlap: d.overlap,
    startedTick: d.startedTick,
    resolvedTick: d.resolvedTick,
    resolution: d.resolution ?? null,
    winnerPeopleId: d.winnerPeopleId ?? null,
  };
}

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
    occupation: occupationFor(h),
    ...(h.refugeId ? { refugeId: h.refugeId } : {}),
    ...((h.shieldUntilTick ?? 0) > tick ? { shielded: true } : {}),
  };
}

export function humanDetail(state: WorldState, h: Human): HumanDetail {
  const knows = state.flood?.warned?.[h.id];
  const base = humanView(state, h, state.tick);
  // The inspector's "recent thoughts" carry the action history until minds land (P3).
  const thoughts: Array<{ tick: number; text: string }> = h.recentActions.slice(-12).map((a) => ({ tick: a.tick, text: a.kind }));
  const need = urgentNeed(h.needs);
  if (need) thoughts.push({ tick: state.tick, text: `I am ${need === 'hydration' ? 'thirsty' : need === 'satiety' ? 'hungry' : need === 'warmth' ? 'cold' : need === 'energy' ? 'tired' : need}.` });
  if (h.action) thoughts.push({ tick: h.action.startedTick, text: `${h.action.kind} in progress.` });
  for (const moment of h.recentMoments.slice(-6)) thoughts.push({ tick: state.tick, text: moment });
  return {
    ...base,
    ...(knows ? { greatWater: { by: knows.by, fromId: knows.fromId, sure: round3(knows.sure), choice: knows.choice } } : {}),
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
    religiousAffiliation: h.religiousAffiliation ?? null,
    religiousAffiliationName: h.religiousAffiliation
      ? state.deities.find((d) => d.id === h.religiousAffiliation)?.name ?? null
      : null,
    lexicon: { ...h.lexicon },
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
    const deities = state.deities.filter((d) => d.peopleId === p.id).map((d) => deityViewFor(state, d));
    const identity = p.identity ?? culturalIdentityFor(state, p);
    const specializations = p.specializations ?? specializationsFor(state, p.id);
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
        .map((st) => {
          const radius = st.territoryRadius;
          return {
            id: st.id,
            peopleId: st.peopleId,
            name: st.name,
            x: st.x,
            y: st.y,
            foundedTick: st.foundedTick,
            peopleName: p.name,
            ...(radius !== undefined
              ? {
                  territoryRadius: radius,
                  claimedTick: st.claimedTick ?? null,
                  boundary: { kind: 'claimed_radius' as const, centerX: st.x, centerY: st.y, radius, claimedTick: st.claimedTick ?? null },
                }
              : {}),
          };
        }),
      intelligibility: state.people
        .filter((o) => o.id !== p.id)
        .map((o) => ({ peopleId: o.id, value: round3(intelligibility(p.lexicon, o.lexicon)) })),
      ...(p.represented ? { represented: true } : {}),
      ...(specializations.length > 0 ? { specializations: specializations.map((x) => ({ ...x })) } : {}),
      identity: { ...identity, values: [...identity.values], customs: [...identity.customs] },
      language: {
        words: Object.keys(p.lexicon).length,
        lexicon: { ...p.lexicon },
        soundRules: [...p.soundRules],
      },
      deities: deities.map((d) => ({ ...d, origin: d.origin ? { ...d.origin } : undefined, store: d.store?.map((x) => ({ ...x })) })),
      religiousLeaders: religiousLeadersFor(state, p.id, deities),
      tradeLinks: (state.tradeLinks ?? [])
        .filter((l) => l.aPeopleId === p.id || l.bPeopleId === p.id)
        .map((l) => tradeLinkView(state, l)),
      territorialDisputes: (state.territorialDisputes ?? [])
        .filter((d) => d.aPeopleId === p.id || d.bPeopleId === p.id)
        .map(disputeView),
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
