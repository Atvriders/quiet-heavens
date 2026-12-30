import { Rng, TICKS_PER_DAY, TICKS_PER_YEAR, type Discovery, type FamilyMemberView, type FamilyTraditionView } from '@qh/contracts';
import type { WorldState, FamilyTraditionState } from '../core/state.js';
import type { Human, PlanStep } from '../humans/model.js';
import { ageOf, clamp01, round3, stageFor } from '../humans/model.js';
import { discoveryWords } from '../chronicle/text.js';
import { emit } from '../core/events.js';
import { humanById } from '../core/humansIndex.js';
import { grant } from '../tech/discoveries.js';
import { natureChanged } from '../social/liking.js';
import { ensureTie, getRegardRaw, setBond, tieBetween } from '../social/relationships.js';

const YEAR_DAYS = Math.max(1, Math.round(TICKS_PER_YEAR / TICKS_PER_DAY));
const YOUNG_DISCOVERIES = new Set<Discovery>([
  'FIRE', 'SHELTER', 'COOKING', 'STONE_TOOLS', 'SPEAR', 'FISHING', 'BASKETRY', 'FARMING', 'HUT', 'CARVING', 'DOMESTICATION',
]);

function remember(h: Human, text: string): void {
  h.recentMoments = [...h.recentMoments, text].slice(-8);
}

function ensureTraditions(state: WorldState): FamilyTraditionState[] {
  return (state.familyTraditions ??= []);
}

/** The living members of a household, plus any dead members who are still relatives. */
function householdOf(state: WorldState, id: number | null) {
  return id === null ? undefined : state.households.find((hh) => hh.id === id);
}

export function recordFamilyTradition(
  state: WorldState,
  opts: {
    householdId: number | null;
    peopleId: number;
    kind: FamilyTraditionState['kind'];
    label: string;
    discovery?: Discovery;
    storyId?: number;
    createdBy?: number;
    passedTo?: number;
  },
): FamilyTraditionState {
  const list = ensureTraditions(state);
  const existing = list.find(
    (t) =>
      t.householdId === opts.householdId &&
      t.kind === opts.kind &&
      t.label === opts.label &&
      (t.discovery ?? null) === (opts.discovery ?? null) &&
      (t.storyId ?? null) === (opts.storyId ?? null),
  );
  if (existing) {
    if (opts.passedTo !== undefined && !existing.passedTo.includes(opts.passedTo)) existing.passedTo.push(opts.passedTo);
    return existing;
  }
  const tradition: FamilyTraditionState = {
    id: list.length + 1,
    householdId: opts.householdId,
    peopleId: opts.peopleId,
    kind: opts.kind,
    label: opts.label,
    ...(opts.discovery !== undefined ? { discovery: opts.discovery } : {}),
    ...(opts.storyId !== undefined ? { storyId: opts.storyId } : {}),
    ...(opts.createdBy !== undefined ? { createdBy: opts.createdBy } : {}),
    createdTick: state.tick,
    passedTo: opts.passedTo !== undefined ? [opts.passedTo] : [],
  };
  list.push(tradition);
  emit(state, 'family.tradition', {
    traditionId: tradition.id,
    kind: tradition.kind,
    label: tradition.label,
    passedTo: opts.passedTo ?? null,
    familyId: tradition.householdId,
  });
  return tradition;
}

/** Family tree for a person, including deceased relatives (history survives death and time skips). */
export function familyMembersFor(state: WorldState, h: Human): FamilyMemberView[] {
  const out: FamilyMemberView[] = [];
  const seen = new Set<number>();
  const add = (id: number | null | undefined, relation: FamilyMemberView['relation']) => {
    if (id === null || id === undefined || id === h.id || seen.has(id)) return;
    const o = humanById(state, id);
    if (!o) return;
    seen.add(id);
    out.push({
      id: o.id,
      name: o.name,
      relation,
      alive: o.alive,
      ...(o.deathTick !== null ? { deathTick: o.deathTick, deathCause: o.deathCause } : {}),
      generation: o.generation,
    });
  };
  add(h.partnerId, 'partner');
  for (const p of h.parents) add(p, 'parent');
  for (const c of h.children) add(c, 'child');
  // Siblings share a parent.
  for (const p of h.parents) {
    const parent = p === null ? undefined : humanById(state, p);
    if (!parent) continue;
    for (const sib of parent.children) add(sib, 'sibling');
  }
  for (const p of h.parents) {
    const parent = p === null ? undefined : humanById(state, p);
    if (!parent) continue;
    for (const gp of parent.parents) add(gp, 'grandparent');
  }
  for (const c of h.children) {
    const child = humanById(state, c);
    if (!child) continue;
    for (const gc of child.children) add(gc, 'grandchild');
  }
  return out;
}

export function familyTraditionsFor(state: WorldState, h: Human): FamilyTraditionView[] {
  return (state.familyTraditions ?? [])
    .filter((t) => (h.householdId !== null && t.householdId === h.householdId) || t.passedTo.includes(h.id) || t.createdBy === h.id)
    .map((t) => ({
      id: t.id,
      kind: t.kind,
      label: t.label,
      ...(t.discovery !== undefined ? { discovery: t.discovery } : {}),
      ...(t.storyId !== undefined ? { storyId: t.storyId } : {}),
      ...(t.createdBy !== undefined ? { createdBy: t.createdBy } : {}),
      createdTick: t.createdTick,
      passedTo: [...t.passedTo],
    }));
}

/** Establish parent/child and sibling regard when a child is born. */
export function registerBirthBonds(state: WorldState, child: Human, mother: Human, father: Human | null): void {
  const link = (a: Human, b: Human, forwardAffinity = 70, backAffinity = 60) => {
    const ra = getRegardRaw(state, a.id, b.id);
    ra.affinity = Math.max(ra.affinity, forwardAffinity);
    ra.trust = Math.max(ra.trust, 80);
    ra.respect = Math.max(ra.respect, 25);
    const rb = getRegardRaw(state, b.id, a.id);
    rb.affinity = Math.max(rb.affinity, backAffinity);
    rb.trust = Math.max(rb.trust, 70);
    const tie = ensureTie(state, a.id, b.id);
    tie.familiarity = Math.max(tie.familiarity, 45);
  };
  link(mother, child);
  if (father) link(father, child, 65, 55);
  // Siblings start close.
  for (const sibId of [...mother.children, ...(father?.children ?? [])]) {
    if (sibId === child.id) continue;
    const sib = humanById(state, sibId);
    if (!sib || !sib.alive) continue;
    const ra = getRegardRaw(state, sib.id, child.id);
    ra.affinity = Math.max(ra.affinity, 35);
    ra.trust = Math.max(ra.trust, 55);
    const rb = getRegardRaw(state, child.id, sib.id);
    rb.affinity = Math.max(rb.affinity, 35);
    rb.trust = Math.max(rb.trust, 55);
    ensureTie(state, sib.id, child.id).familiarity = Math.max(ensureTie(state, sib.id, child.id).familiarity, 30);
  }
  // Family tradition of the household's craft or discovery will grow through teaching.
  const hh = householdOf(state, mother.householdId);
  if (hh) ensureTraditions(state);
}

/** Stories held by the dead pass to their children and partner, slowly losing fidelity. */
export function inheritFamilyStories(state: WorldState, dead: Human): number {
  const heirs: Human[] = [];
  const addHeir = (id: number | null | undefined) => {
    if (id === null || id === undefined) return;
    const o = humanById(state, id);
    if (o && o.alive && !heirs.some((x) => x.id === o.id)) heirs.push(o);
  };
  addHeir(dead.partnerId);
  for (const c of dead.children) addHeir(c);
  for (const p of dead.parents) addHeir(p);
  if (heirs.length === 0) return 0;
  let passed = 0;
  for (const story of state.stories) {
    const version = story.versions.find((v) => v.holderId === dead.id);
    if (!version) continue;
    for (const heir of heirs) {
      if (story.versions.some((v) => v.holderId === heir.id)) continue;
      const fidelity = round3(Math.max(0.1, version.fidelity * 0.9));
      story.versions.push({
        holderId: heir.id,
        text: version.text,
        fidelity,
        generation: version.generation + 1,
        learnedTick: state.tick,
        fromId: dead.id,
        written: version.written,
      });
      remember(heir, `You carry a story told by ${dead.name}.`);
      emit(state, 'story.inherited', { storyId: story.id, fromId: dead.id, toId: heir.id, fidelity });
      recordFamilyTradition(state, {
        householdId: heir.householdId,
        peopleId: heir.peopleId,
        kind: 'story',
        label: `The story ${dead.name} told`,
        storyId: story.id,
        createdBy: dead.id,
        passedTo: heir.id,
      });
      passed++;
    }
  }
  return passed;
}

/** Mourn recent dead and remember them on the anniversary of their death. */
export function rememberDeadDaily(state: WorldState): number {
  let remembered = 0;
  for (const h of state.humans) {
    if (!h.alive) continue;
    const kin = new Set<number>();
    if (h.partnerId !== null) kin.add(h.partnerId);
    for (const p of h.parents) if (p !== null) kin.add(p);
    for (const c of h.children) kin.add(c);
    for (const p of h.parents) {
      if (p === null) continue;
      const parent = humanById(state, p);
      if (!parent) continue;
      for (const sib of parent.children) if (sib !== h.id) kin.add(sib);
    }
    for (const id of kin) {
      const dead = humanById(state, id);
      if (!dead || dead.alive || dead.deathTick === null) continue;
      const dayDiff = Math.floor((state.tick - dead.deathTick) / TICKS_PER_DAY);
      if (dayDiff < 0) continue;
      if (dayDiff <= 1) {
        h.emotionBias = Math.max(-20, h.emotionBias - 0.8);
        const line = `You mourn ${dead.name}.`;
        if (!h.recentMoments.some((m) => m.includes(dead.name))) {
          remember(h, line);
          emit(state, 'family.remembrance', { humanId: h.id, deceasedId: dead.id, anniversary: false });
          remembered++;
        }
      }
      if (dayDiff > 0 && YEAR_DAYS > 0 && dayDiff % YEAR_DAYS === 0) {
        h.emotionBias = Math.max(-20, h.emotionBias - 1.5);
        remember(h, `You remember ${dead.name} on the anniversary of their death.`);
        emit(state, 'family.remembrance', { humanId: h.id, deceasedId: dead.id, anniversary: true });
        remembered++;
      }
    }
  }
  return remembered;
}

/** Children absorb their parents' stance toward the Creator and their household devotions. */
export function inheritFamilyBeliefsDaily(state: WorldState): number {
  let absorbed = 0;
  for (const h of state.humans) {
    if (!h.alive || h.beliefsInherited) continue;
    const age = ageOf(h, state.tick);
    if (age < 6) continue;
    h.beliefsInherited = true;
    const parentIds = h.parents.filter((p): p is number => p !== null);
    const parents = parentIds.map((id) => humanById(state, id)).filter((p): p is Human => p !== undefined);
    if (parents.length === 0) continue;
    const meanStance = parents.reduce((s, p) => s + p.belief.stance, 0) / parents.length;
    const meanTrust = parents.reduce((s, p) => s + p.belief.trustInVoice, 0) / parents.length;
    const meanFaith = parents.reduce((s, p) => s + p.belief.faith, 0) / parents.length;
    if (!h.belief.heardVoice) {
      h.belief.stance = round3(meanStance * 0.5);
      h.belief.trustInVoice = round3(meanTrust * 0.5);
      h.belief.faith = round3(Math.min(100, h.belief.faith + meanFaith * 0.25));
    }
    remember(h, 'You carry something of your parents\' beliefs about the Voice.');
    emit(state, 'family.beliefs_inherited', { humanId: h.id, parentIds });
    absorbed++;
  }
  return absorbed;
}

function teachingParent(state: WorldState, h: Human): Human | null {
  const parents = h.parents
    .filter((p): p is number => p !== null)
    .map((id) => humanById(state, id))
    .filter((p): p is Human => p !== undefined && p.alive)
    .filter((p) => stageFor(ageOf(p, state.tick)) !== 'child' && stageFor(ageOf(p, state.tick)) !== 'infant')
    .sort((a, b) => Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y)) || a.id - b.id);
  if (parents[0]) return parents[0];
  const carer = h.carerId !== null ? humanById(state, h.carerId) : undefined;
  if (carer && carer.alive) return carer;
  const hh = householdOf(state, h.householdId);
  if (!hh) return null;
  const adults = hh.memberIds
    .map((id) => humanById(state, id))
    .filter((p): p is Human => p !== undefined && p.alive && p.id !== h.id && stageFor(ageOf(p, state.tick)) === 'adult');
  return adults[0] ?? null;
}

/** Daily childhood: gradual skill, trait and knowledge acquisition from family, with family traditions. */
export function familyEducationDaily(state: WorldState): number {
  let taught = 0;
  const dayIndex = Math.floor(state.tick / TICKS_PER_DAY);
  for (const h of state.humans) {
    if (!h.alive) continue;
    const age = ageOf(h, state.tick);
    if (age < 3 || age >= 16) continue;
    const parent = teachingParent(state, h);
    if (!parent) continue;
    // Children gradually pick up the parents' strongest skill.
    const skills = Object.keys(parent.skills) as Array<keyof Human['skills']>;
    const top = skills.sort((a, b) => parent.skills[b] - parent.skills[a] || a.localeCompare(b))[0];
    if (top && parent.skills[top] > h.skills[top] + 1) {
      h.skills[top] = round3(Math.min(100, h.skills[top] + 0.25));
    }
    // Personality develops gradually toward the family, but stays the child's own.
    if (age < 15) {
      for (const key of Object.keys(h.traits) as Array<keyof Human['traits']>) {
        const gap = parent.traits[key] - h.traits[key];
        if (Math.abs(gap) > 0.0001) h.traits[key] = round3(clamp01(h.traits[key] + gap * 0.004));
      }
    }
    // Formal learning from a parent: every few days, one discovery appropriate to the child's age.
    if (age >= 6 && dayIndex % 5 === 0) {
      const missing = parent.knowledge.filter((d) => !h.knowledge.includes(d) && (age >= 12 || YOUNG_DISCOVERIES.has(d)));
      if (missing.length > 0) {
        const rng = new Rng([...state.rng.discovery!] as [number, number, number, number]);
        const roll = rng.next();
        state.rng.discovery = rng.s;
        const chance = 0.25 + h.traits.curiosity * 0.15 + parent.traits.diligence * 0.1;
        if (roll < chance) {
          const discovery = missing[(h.id + dayIndex) % missing.length]!;
          if (grant(state, h, discovery)) {
            (h.discoveryTeachers ??= {})[discovery] = { teacherId: parent.id, tick: state.tick };
            emit(state, 'human.taught', { from: parent.id, to: h.id, discovery });
            emit(state, 'family.taught', { fromId: parent.id, toId: h.id, discovery });
            remember(h, `${parent.name} taught you ${discoveryWords(discovery)}.`);
            recordFamilyTradition(state, {
              householdId: h.householdId,
              peopleId: h.peopleId,
              kind: discovery === 'FIRE' || discovery === 'SHELTER' || discovery === 'COOKING' || discovery === 'FARMING' || discovery === 'WEAVING' ? 'custom' : 'craft',
              label: `${parent.name}'s ${discoveryWords(discovery)}`,
              discovery,
              createdBy: parent.id,
              passedTo: h.id,
            });
            taught++;
          }
        }
      }
    }
  }
  natureChanged(state);
  return taught;
}

/** Children make age-appropriate plans for their own day. */
export function childPlansDaily(state: WorldState): void {
  for (const h of state.humans) {
    if (!h.alive) continue;
    const age = ageOf(h, state.tick);
    if (age < 3 || age >= 16 || h.planSteps.length > 0) continue;
    const step = (action: PlanStep['action'], when: PlanStep['when'], why: string): PlanStep => ({
      action,
      when,
      target: null,
      source: 'template',
      why,
    });
    if (age < 6) {
      h.planSteps = [
        step('PLAY', 'morning', 'There is time to play before the day grows warm.'),
        step('TALK', 'afternoon', 'I will stay near the people I know.'),
        step('SIT', 'evening', 'I will rest with my family in the evening.'),
      ];
    } else if (age < 12) {
      h.planSteps = [
        step('EXPLORE', 'morning', 'I want to learn the paths and landmarks nearby.'),
        step('FORAGE', 'midday', 'I can bring something home to eat.'),
        step('PLAY', 'afternoon', 'There will still be time to play with the other children.'),
        step('TALK', 'evening', 'I will tell my family what I saw today.'),
      ];
    } else {
      h.planSteps = [
        step('GATHER_WOOD', 'morning', 'I am old enough to help with the household work.'),
        step('EXPLORE', 'midday', 'I want to see more of the land while I can.'),
        step('TALK', 'afternoon', 'I will spend time with my friends and family.'),
        step('SIT', 'evening', 'I will rest at home in the evening.'),
      ];
    }
  }
}

/** Children without living parents are taken into a relative's or carer's household. */
export function orphanCareDaily(state: WorldState): number {
  let adopted = 0;
  for (const h of state.humans) {
    if (!h.alive) continue;
    const age = ageOf(h, state.tick);
    if (age >= 16) continue;
    const parentsAlive = h.parents.some((p) => {
      const parent = p === null ? undefined : humanById(state, p);
      return parent !== undefined && parent.alive;
    });
    if (parentsAlive) continue;
    let carer = h.carerId !== null ? humanById(state, h.carerId) : undefined;
    if (!carer || !carer.alive || stageFor(ageOf(carer, state.tick)) === 'child' || stageFor(ageOf(carer, state.tick)) === 'infant') {
      const hh = householdOf(state, h.householdId);
      carer = (hh?.memberIds ?? [])
        .map((id) => humanById(state, id))
        .find((o): o is Human => o !== undefined && o.alive && o.id !== h.id && stageFor(ageOf(o, state.tick)) === 'adult');
    }
    if (!carer) {
      // Nearest adult sibling or other relative within reach.
      const candidates = state.humans
        .filter((o) => o.alive && o.id !== h.id && stageFor(ageOf(o, state.tick)) === 'adult' && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 16)
        .sort((a, b) => {
          const ka = a.parents.some((p) => p !== null && h.parents.includes(p)) ? 0 : 1;
          const kb = b.parents.some((p) => p !== null && h.parents.includes(p)) ? 0 : 1;
          return ka - kb || Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) - Math.max(Math.abs(b.x - h.x), Math.abs(b.y - h.y));
        });
      carer = candidates[0];
    }
    if (!carer) continue;
    const oldHouse = h.householdId;
    h.carerId = carer.id;
    let newHouse = carer.householdId;
    if (newHouse === null) {
      const household = { id: state.households.length + 1, peopleId: carer.peopleId, memberIds: [carer.id], homeStructureId: null, createdTick: state.tick };
      state.households.push(household);
      carer.householdId = household.id;
      newHouse = household.id;
    }
    if (h.householdId !== newHouse) {
      const old = householdOf(state, oldHouse);
      if (old) old.memberIds = old.memberIds.filter((id) => id !== h.id);
      const next = householdOf(state, newHouse);
      if (next && !next.memberIds.includes(h.id)) next.memberIds.push(h.id);
      h.householdId = newHouse;
      h.homeX = carer.homeX;
      h.homeY = carer.homeY;
      remember(h, `${carer.name} took you into their household.`);
      emit(state, 'family.adopted', { humanId: h.id, carerId: carer.id, householdId: newHouse });
      adopted++;
    }
  }
  return adopted;
}

/** Keep household home links current as shelters rise and collapse. */
export function householdsDaily(state: WorldState): void {
  for (const hh of state.households) {
    const current = hh.homeStructureId !== null ? state.structures.find((s) => s.id === hh.homeStructureId) : undefined;
    if (current && current.builtTick !== null && current.condition > 0) continue;
    const members = hh.memberIds.map((id) => humanById(state, id)).filter((h): h is Human => h !== undefined && h.alive);
    if (members.length === 0) continue;
    const hx = members.reduce((s, m) => s + m.homeX, 0) / members.length;
    const hy = members.reduce((s, m) => s + m.homeY, 0) / members.length;
    const roof = state.structures
      .filter((s) => (s.kind === 'lean_to' || s.kind === 'hut') && s.builtTick !== null && s.condition > 0)
      .filter((s) => Math.max(Math.abs(s.x - hx), Math.abs(s.y - hy)) <= 12)
      .sort((a, b) => Math.max(Math.abs(a.x - hx), Math.abs(a.y - hy)) - Math.max(Math.abs(b.x - hx), Math.abs(b.y - hy)) || a.id - b.id)[0];
    hh.homeStructureId = roof?.id ?? null;
  }
}

const JEALOUS_APART = 6 * TICKS_PER_DAY;

/** Friendships, rivalries, reconciliation and jealousy grow out of daily regard. */
export function relationshipDramaDaily(state: WorldState): void {
  // Friendship and rivalry thresholds.
  for (const tie of state.ties) {
    const a = humanById(state, tie.a);
    const b = humanById(state, tie.b);
    if (!a || !b || !a.alive || !b.alive) continue;
    // C-QUARREL §2: a tie with an open quarrel is left alone until it is made up or ends.
    if (tie.quarrel) continue;
    const ra = getRegardRaw(state, a.id, b.id);
    const rb = getRegardRaw(state, b.id, a.id);
    if (tie.bond === 'none' && tie.familiarity >= 30 && ra.affinity >= 45 && rb.affinity >= 45 && ra.trust >= 35 && rb.trust >= 35) {
      setBond(state, tie, 'friend');
      emit(state, 'relationship.friends', { a: a.id, b: b.id, affinity: Math.min(ra.affinity, rb.affinity), familiarity: tie.familiarity });
    } else if (tie.bond === 'friend' && Math.min(ra.affinity, rb.affinity) < 25 && Math.min(ra.affinity, rb.affinity) > -20) {
      // r7 C-LIKING: friends who have drifted apart are no friends any more.
      setBond(state, tie, 'none');
    } else if ((tie.bond === 'none' || tie.bond === 'friend') && (ra.affinity <= -20 || rb.affinity <= -20 || ra.trust <= 15 || rb.trust <= 15)) {
      setBond(state, tie, 'rival');
      emit(state, 'relationship.rivals', { a: a.id, b: b.id, affinity: Math.min(ra.affinity, rb.affinity), trust: Math.min(ra.trust, rb.trust) });
    } else if (tie.bond === 'rival' && ra.affinity >= 0 && rb.affinity >= 0 && ra.trust >= 30 && rb.trust >= 30) {
      setBond(state, tie, 'friend');
      remember(a, `You and ${b.name} have made peace.`);
      remember(b, `You and ${a.name} have made peace.`);
      emit(state, 'relationship.reconciled', { a: a.id, b: b.id, affinity: Math.min(ra.affinity, rb.affinity) });
    }
  }
  // Jealousy: a partner who shows marked affection to another while the pair's own bond is cooler.
  const jealousToday = new Set<number>();
  for (const a of state.humans) {
    if (!a.alive || a.partnerId === null) continue;
    const b = humanById(state, a.partnerId);
    if (!b || !b.alive || jealousToday.has(b.id)) continue;
    // r7: up to 2.1.1 it was every day for as long as it lasted, and people thought of nothing else.
    const couple = tieBetween(state, a.id, b.id);
    if (couple?.pangTick !== undefined && state.tick - couple.pangTick < JEALOUS_APART) continue;
    const ab = getRegardRaw(state, a.id, b.id).affinity;
    let rival: Human | null = null;
    let best = ab + 30;
    for (const c of state.humans) {
      if (!c.alive || c.id === a.id || c.id === b.id) continue;
      if (Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) > 12) continue;
      if (c.parents.includes(a.id) || a.parents.includes(c.id) || c.parents.includes(b.id) || b.parents.includes(c.id)) continue;
      const tie = tieBetween(state, a.id, c.id);
      if ((tie?.familiarity ?? 0) < 40) continue;
      const aff = getRegardRaw(state, a.id, c.id).affinity;
      if (aff > best) {
        best = aff;
        rival = c;
      }
    }
    if (rival) {
      jealousToday.add(b.id);
      if (couple) {
        couple.pangTick = state.tick;
        couple.pangOver = rival.id;
      }
      const ba = getRegardRaw(state, b.id, a.id);
      ba.affinity = Math.max(-100, round3(ba.affinity - 1.5));
      ba.trust = Math.max(0, round3(ba.trust - 1.5));
      const bc = getRegardRaw(state, b.id, rival.id);
      bc.affinity = Math.max(-100, round3(bc.affinity - 2));
      bc.trust = Math.max(0, round3(bc.trust - 2));
      b.emotionBias = Math.max(-20, b.emotionBias - 1);
      remember(b, `You feel a pang of jealousy about ${a.name} and ${rival.name}.`);
      emit(state, 'relationship.jealousy', { humanId: b.id, partnerId: a.id, otherId: rival.id });
    }
  }
}

/** One daily family pass: households, remembrance, beliefs, education, drama and children's plans. */
export function familyDaily(state: WorldState): void {
  ensureTraditions(state);
  householdsDaily(state);
  orphanCareDaily(state);
  rememberDeadDaily(state);
  inheritFamilyBeliefsDaily(state);
  familyEducationDaily(state);
  relationshipDramaDaily(state);
  childPlansDaily(state);
}
