import { WATER_HISTORY, WONDERS, calendarAt, clipText, type HistoricalEventView, type SimEvent, type WonderId } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { humanById } from '../core/humansIndex.js';

/** ext: r5 C-HISTORY — a significant event kept with who/what/where/when, witnesses, cause and effects. */
export type HistoricalEventState = HistoricalEventView & { discovery?: string };

const milestones = new Set([
  'people.founded', 'commandment', 'prophecy.fulfilled', 'exodus.arrived', 'culture.identity',
  'era.started', 'era.finished', 'flood.phase', 'flood.over',
]);

function permanent(e: HistoricalEventState): boolean {
  // Of the disputes only the treaties last. A claim that was given up is an everyday record.
  return e.source === 'era' || milestones.has(e.type) || e.discovery !== undefined || (e.type === 'territory.resolved' && e.cause === 'treaty');
}

function noun(kind: string): string {
  const words = kind === 'lean_to' ? 'lean-to' : kind.replaceAll('_', ' ');
  return (/^[aeiou]/i.test(words) ? 'an ' : 'a ') + words;
}

export const HISTORY_LIMIT = 1000;
export const HISTORY_WITNESS_RADIUS = 6;

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

export function humanName(state: WorldState, id: number | null | undefined): string {
  if (id === null || id === undefined) return 'someone';
  return humanById(state, id)?.name ?? 'someone';
}

function peopleIdsOf(state: WorldState, humanIds: readonly number[]): number[] {
  const ids = new Set<number>();
  for (const id of humanIds) {
    const h = humanById(state, id);
    if (h) ids.add(h.peopleId);
  }
  return [...ids].sort((a, b) => a - b);
}

function witnessesNear(state: WorldState, x: number, y: number, exclude: readonly number[] = []): number[] {
  const skip = new Set(exclude);
  return state.humans
    .filter((h) => h.alive && !skip.has(h.id) && far(h, x, y) <= HISTORY_WITNESS_RADIUS)
    .map((h) => h.id)
    .sort((a, b) => a - b);
}

function placeAt(state: WorldState, x: number, y: number): HistoricalEventState['place'] {
  const settlement = state.settlements
    .filter((s) => far(s, x, y) <= 12)
    .sort((a, b) => far(a, x, y) - far(b, x, y) || a.id - b.id)[0];
  return { x, y, settlementId: settlement?.id ?? null, label: settlement?.name ?? null };
}

function placeOfHuman(state: WorldState, id: number | null | undefined): HistoricalEventState['place'] {
  const h = id === null || id === undefined ? undefined : humanById(state, id);
  return h ? placeAt(state, h.x, h.y) : null;
}

export type HistoricalEventInput = Partial<Omit<HistoricalEventState, 'id'>> & Pick<HistoricalEventState, 'type' | 'summary'>;

/** Append one structured event; no game state beyond the history log changes. */
export function recordHistoricalEvent(state: WorldState, input: HistoricalEventInput): HistoricalEventState {
  const tick = input.tick ?? state.tick;
  const cal = calendarAt(tick);
  const humanIds = [...new Set(input.humanIds ?? [])].sort((a, b) => a - b);
  const peopleIds = input.peopleIds ? [...new Set(input.peopleIds)].sort((a, b) => a - b) : peopleIdsOf(state, humanIds);
  const event: HistoricalEventState = {
    id: (state.counters.history = (state.counters.history ?? 0) + 1),
    type: input.type,
    tick,
    year: input.year ?? cal.year,
    season: input.season ?? cal.season,
    dayOfSeason: input.dayOfSeason ?? cal.dayOfSeason,
    peopleIds,
    humanIds,
    witnessIds: [...new Set(input.witnessIds ?? [])].sort((a, b) => a - b),
    place: input.place ?? null,
    cause: input.cause ?? null,
    consequences: input.consequences ?? [],
    beliefEffects: input.beliefEffects ?? [],
    relationshipEffects: input.relationshipEffects ?? [],
    summary: clipText(input.summary, 240),
    source: input.source ?? 'sim',
    ...(input.discovery ? { discovery: input.discovery } : {}),
  };
  const log = (state.history ??= []);
  log.push(event);
  // Keep milestones outside the ordinary record budget. Discard only the
  // oldest everyday details, retaining the original order and event IDs.
  if (log.length > HISTORY_LIMIT && (log.length === HISTORY_LIMIT + 1 || event.id % 250 === 0)) {
    let recent = 0;
    state.history = log.slice().reverse().filter(e => permanent(e) || ++recent <= HISTORY_LIMIT - 250).reverse();
  }
  return event;
}

/** Structured evidence for a chronicle or a person's memory: who, what, where, when, witnesses, causes and effects. */
export function historicalEvidenceText(events: readonly HistoricalEventState[]): string {
  return events
    .map((e) => {
      const bits: string[] = [`Year ${e.year} (${e.season}, day ${e.dayOfSeason})`];
      if (e.place?.label) bits.push(`at ${e.place.label}`);
      if (e.cause) bits.push(`cause: ${e.cause}`);
      if (e.witnessIds.length > 0) bits.push(`witnesses: ${e.witnessIds.length}`);
      if (e.consequences.length > 0) bits.push(`effects: ${e.consequences.join('; ')}`);
      if (e.beliefEffects.length > 0) bits.push(`belief: ${e.beliefEffects.join('; ')}`);
      if (e.relationshipEffects.length > 0) bits.push(`relationships: ${e.relationshipEffects.join('; ')}`);
      return `${bits.join(' — ')} — ${e.summary}`;
    })
    .join('\n');
}

export function historyEventsBetween(state: WorldState, fromTick: number, toTick: number, peopleId?: number): HistoricalEventState[] {
  return (state.history ?? []).filter(
    (e) => e.tick > fromTick && e.tick <= toTick && (peopleId === undefined || e.peopleIds.includes(peopleId)),
  );
}

/** Record the significant events of one tick with their real evidence. */
export function recordHistoryFromEvents(state: WorldState, events: readonly SimEvent[]): HistoricalEventState[] {
  const out: HistoricalEventState[] = [];
  const push = (input: HistoricalEventInput): HistoricalEventState => {
    const e = recordHistoricalEvent(state, input);
    out.push(e);
    return e;
  };
  for (const ev of events) {
    switch (ev.type) {
      case 'human.born': {
        const mother = state.humans.find((h) => h.id === ev.motherId);
        const place = mother ? placeAt(state, mother.x, mother.y) : null;
        push({
          type: 'human.born', tick: ev.tick, humanIds: [ev.humanId, ev.motherId, ...(ev.fatherId !== null ? [ev.fatherId] : [])],
          witnessIds: mother ? witnessesNear(state, mother.x, mother.y, [ev.humanId, ev.motherId]) : [],
          place, cause: 'birth', consequences: ['A child joined the people.'],
          relationshipEffects: ['A parent-child bond was formed.'], summary: `${humanName(state, ev.humanId)} was born to ${humanName(state, ev.motherId)}.`,
        });
        break;
      }
      case 'human.died': {
        const h = state.humans.find((x) => x.id === ev.humanId);
        push({
          type: 'human.died', tick: ev.tick, humanIds: [ev.humanId], place: placeOfHuman(state, ev.humanId),
          witnessIds: h ? witnessesNear(state, h.x, h.y, [h.id]) : [], cause: ev.cause,
          consequences: [`${h?.roles.length ? h.roles.join(', ') : 'A member'} was lost to the people.`],
          beliefEffects: [h?.belief.heardVoice ? 'Those who knew them questioned the voice that let them die.' : 'The people mourned.'],
          relationshipEffects: ['Family and friends grieved.'],
          summary: `${humanName(state, ev.humanId)} died of ${ev.cause}.`,
        });
        break;
      }
      case 'human.discovered': {
        const h = state.humans.find((x) => x.id === ev.humanId);
        if (!h || state.history?.some(e => e.discovery === ev.discovery && e.peopleIds.includes(h.peopleId))) break;
        // Worlds saved before History kept discoveries: others of their people may have known it for years.
        const justNow = new Set(events.flatMap((e) => (e.type === 'human.discovered' && e.discovery === ev.discovery ? [e.humanId] : [])));
        if (state.humans.some((o) => o.alive && o.peopleId === h.peopleId && !justNow.has(o.id) && o.knowledge.includes(ev.discovery))) break;
        const craft = String(ev.discovery).toLowerCase().replaceAll('_', ' ');
        push({
          type: 'human.discovered', discovery: ev.discovery, tick: ev.tick, humanIds: [ev.humanId],
          place: placeAt(state, h.x, h.y), witnessIds: witnessesNear(state, h.x, h.y, [h.id]),
          cause: 'first discovery', consequences: [`The people learned ${craft}.`],
          summary: `${h.name} was the first of their people to learn ${craft}.`,
        });
        break;
      }
      case 'human.taught': {
        const t = state.humans.find((x) => x.id === ev.from);
        push({
          type: 'human.taught', tick: ev.tick, humanIds: [ev.from, ev.to],
          place: t ? placeAt(state, t.x, t.y) : null, witnessIds: t ? witnessesNear(state, t.x, t.y, [ev.from, ev.to]) : [],
          cause: 'teaching', consequences: [`${humanName(state, ev.to)} learned ${String(ev.discovery).toLowerCase().replaceAll('_', ' ')} from ${humanName(state, ev.from)}.`],
          summary: `${humanName(state, ev.from)} taught ${humanName(state, ev.to)} ${String(ev.discovery).toLowerCase().replaceAll('_', ' ')}.`,
        });
        break;
      }
      case 'human.bonded': {
        const a = state.humans.find((x) => x.id === ev.a);
        push({
          type: 'human.bonded', tick: ev.tick, humanIds: [ev.a, ev.b], place: a ? placeAt(state, a.x, a.y) : null,
          witnessIds: a ? witnessesNear(state, a.x, a.y, [ev.a, ev.b]) : [], cause: 'courtship',
          consequences: ['A partnership was made.'], relationshipEffects: ['Affinity and trust deepened.'],
          summary: `${humanName(state, ev.a)} and ${humanName(state, ev.b)} became partners.`,
        });
        break;
      }
      case 'human.fought':
      case 'human.argued': {
        const a = state.humans.find((x) => x.id === ev.a);
        push({
          type: ev.type, tick: ev.tick, humanIds: [ev.a, ev.b], place: a ? placeAt(state, a.x, a.y) : null,
          witnessIds: a ? witnessesNear(state, a.x, a.y, [ev.a, ev.b]) : [], cause: 'quarrel',
          consequences: [ev.type === 'human.fought' ? 'Injury and anger followed.' : 'Hard words were spoken.'],
          relationshipEffects: ['Trust fell; a rivalry formed.'],
          summary: `${humanName(state, ev.a)} and ${humanName(state, ev.b)} ${ev.type === 'human.fought' ? 'fought' : 'argued'}.`,
        });
        break;
      }
      case 'ship.landed': {
        const place = placeAt(state, ev.x, ev.y);
        push({
          type: 'ship.landed', tick: ev.tick, humanIds: [], place,
          witnessIds: witnessesNear(state, ev.x, ev.y, []),
          cause: 'the great water', consequences: [WATER_HISTORY.landed],
          summary: WATER_HISTORY.landed,
        });
        break;
      }
      case 'structure.built': {
        const structure = state.structures.find((s) => s.id === ev.structureId);
        const builder = structure?.builderId ?? null;
        const building = noun(String(ev.kind));
        const place = placeAt(state, ev.x, ev.y);
        const forVoice = structure && typeof structure.data.forVoice === 'number' ? structure.data.forVoice : null;
        if (forVoice !== null && structure && structure.data.faithGiven !== 1) {
          structure.data.faithGiven = 1;
          const patron = state.humans.find((h) => h.id === forVoice);
          if (patron) patron.belief.faith = Math.min(100, patron.belief.faith + 5);
        }
        push({
          type: 'structure.built', tick: ev.tick,
          humanIds: forVoice !== null ? [forVoice] : builder !== null ? [builder] : [],
          place, witnessIds: witnessesNear(state, ev.x, ev.y, forVoice !== null ? [forVoice] : builder !== null ? [builder] : []),
          cause: forVoice !== null ? 'the voice asked' : 'planned work',
          consequences: forVoice !== null
            ? [`${building[0]!.toUpperCase() + building.slice(1)} was built for the voice.`]
            : [`${building[0]!.toUpperCase() + building.slice(1)} stood${place?.label ? ' near ' + place.label : ' here'}.`],
          ...(forVoice !== null ? { beliefEffects: [`${humanName(state, forVoice)} gave the voice a house.`] } : {}),
          summary: forVoice !== null
            ? `${humanName(state, forVoice)} had ${building} built for the voice.`
            : structure?.kind === 'high_house' ? WATER_HISTORY.house : `${humanName(state, builder)} built ${building}.`,
        });
        break;
      }
      case 'artifact.made':
      case 'inscription.made': {
        const a = state.artifacts.find((x) => x.id === ev.artifactId);
        const item = noun(a?.kind ?? 'thing');
        const maker = state.humans.find((h) => h.id === ev.makerId);
        push({
          type: ev.type, tick: ev.tick, humanIds: [ev.makerId], place: maker ? placeAt(state, maker.x, maker.y) : null,
          witnessIds: maker ? witnessesNear(state, maker.x, maker.y, [ev.makerId]) : [], cause: 'craft and memory',
          consequences: [ev.type === 'inscription.made' ? 'Words were carved in stone.' : `${item[0]!.toUpperCase() + item.slice(1)} was made.`],
          beliefEffects: ['The people remembered what was made.'],
          summary: `${humanName(state, ev.makerId)} ${ev.type === 'inscription.made' ? 'wrote an inscription' : `made ${item}`}.`,
        });
        break;
      }
      case 'people.founded': {
        const leader = state.humans.find((h) => h.id === ev.leaderId);
        push({
          type: 'people.founded', tick: ev.tick, humanIds: [ev.leaderId, ...ev.memberIds].filter((id): id is number => id !== null),
          peopleIds: [ev.peopleId, ...(ev.parentId !== null ? [ev.parentId] : [])],
          place: leader ? placeAt(state, leader.x, leader.y) : null,
          witnessIds: leader ? witnessesNear(state, leader.x, leader.y, [leader.id]) : [], cause: 'a people parted',
          consequences: [`${ev.memberIds.length} people followed ${humanName(state, ev.leaderId)}.`],
          relationshipEffects: ['Kin and neighbours were separated by the split.'],
          summary: `${humanName(state, ev.leaderId)} led ${ev.memberIds.length} people away to found a new people.`,
        });
        break;
      }
      case 'miracle': {
        // ext: r6 C-FLOOD §10: nobody can see that the great water was called; the history tells of it when it comes, and when it has gone.
        if (ev.kind === 'high_water' || ev.kind === 'low_water') break;
        const target = ev.targetId !== null ? state.humans.find((h) => h.id === ev.targetId) : undefined;
        const { noun, seen, group } = WONDERS[ev.kind as WonderId];
        const x = target?.x ?? state.map?.meadow[0] ?? 0;
        const y = target?.y ?? state.map?.meadow[1] ?? 0;
        push({
          type: 'miracle', tick: ev.tick, humanIds: target ? [target.id] : [],
          place: placeAt(state, x, y), witnessIds: witnessesNear(state, x, y, target ? [target.id] : []),
          cause: 'Creator', consequences: [ev.kind === 'heal' && target ? `${target.name} was healed.` : ev.kind === 'bless_harvest' ? 'The harvest grew heavy.' : { sky: 'The sky changed.', water: 'The water did what no water does.', land: 'The land changed overnight.', people: 'Something changed in one person.' }[group]],
          beliefEffects: ['Witnesses stood in awe.'], summary: seen === 'one' && target ? `${target.name} was given ${noun}.` : `A wonder of ${noun} was seen.`, source: 'creator',
        });
        break;
      }
      // ext: r6 C-FLOOD §10
      case 'flood.phase':
      case 'flood.over': {
        if (ev.type === 'flood.phase' ? ev.phase !== 'rising' : ev.days === 0) break;
        const [x, y] = state.map!.meadow;
        const lost = ev.type === 'flood.over' ? ev.lost : 0;
        push({
          type: ev.type, tick: ev.tick, humanIds: [], place: placeAt(state, x, y), cause: 'Creator', source: 'creator',
          consequences: ev.type === 'flood.phase' ? ['The low land went under.'] : [`${ev.aboard} aboard, ${ev.inside} in high houses, ${ev.high} on high ground.`],
          summary: ev.type === 'flood.phase' ? WATER_HISTORY.came : lost > 0 ? WATER_HISTORY.gone.replace('{count}', String(lost)) : WATER_HISTORY.spared,
        });
        if (ev.type === 'flood.over') {
          for (const s of state.structures) {
            const away = s.refuge?.turnedAway.length ?? 0;
            if (away === 0) continue;
            const name = humanName(state, s.refuge?.ownerId);
            push({
              type: 'refuge.turned_away', tick: ev.tick, humanIds: s.refuge?.ownerId != null ? [s.refuge.ownerId] : [],
              place: placeAt(state, s.x, s.y), cause: 'the great water',
              consequences: [WATER_HISTORY.door.replace('{name}', name).replace('{count}', String(away))],
              summary: WATER_HISTORY.door.replace('{name}', name).replace('{count}', String(away)),
            });
          }
        }
        break;
      }
      case 'prayer.answered': {
        push({
          type: 'prayer.answered', tick: ev.tick, humanIds: [ev.humanId], place: placeOfHuman(state, ev.humanId),
          cause: 'a prayer was answered', beliefEffects: ['Trust in the voice warmed.'],
          summary: `${humanName(state, ev.humanId)}'s prayer was answered: "${clipText(ev.text, 80)}".`, source: 'creator',
        });
        break;
      }
      case 'promise.made':
      case 'promise.kept':
      case 'promise.broken': {
        push({
          type: ev.type, tick: ev.tick, humanIds: [ev.humanId], place: placeOfHuman(state, ev.humanId),
          cause: 'Creator promise',
          consequences: [ev.type === 'promise.kept' ? 'The promise was kept.' : ev.type === 'promise.broken' ? 'The promise was not kept.' : 'A promise was made.'],
          beliefEffects: [ev.type === 'promise.broken' ? 'Doubt grew; trust fell.' : ev.type === 'promise.kept' ? 'Trust and faith grew.' : 'Hope rose.'],
          summary: `${humanName(state, ev.humanId)} heard a promise: "${clipText(ev.text, 80)}".`, source: 'creator',
        });
        break;
      }
      case 'covenant.conflict': {
        push({
          type: 'covenant.conflict', tick: ev.tick, cause: 'conflicting commandments',
          consequences: [`Rule ${ev.ruleA} and rule ${ev.ruleB} contradict on ${ev.action}.`],
          beliefEffects: ['People who knew both rules doubted the voice.'], summary: 'Two commandments contradicted each other.',
        });
        break;
      }
      case 'deity.converted': {
        const deity = state.deities.find((d) => d.id === ev.deityId);
        push({
          type: 'deity.converted', tick: ev.tick, humanIds: [ev.humanId], place: placeOfHuman(state, ev.humanId),
          cause: 'devotion', consequences: [`${humanName(state, ev.humanId)} turned to ${deity?.name ?? 'a deity'}.`],
          beliefEffects: ['A new devotion took root.'], summary: `${humanName(state, ev.humanId)} turned to ${deity?.name ?? 'a deity'}.`,
        });
        break;
      }
      case 'prophecy.claimed':
      case 'prophecy.resolved':
      case 'prophecy.contested': {
        const p = state.prophecies.find((x) => x.id === ev.prophecyId);
        const who = p ? p.claimantId : null;
        push({
          type: ev.type, tick: ev.tick, humanIds: who !== null ? [who] : [], place: placeOfHuman(state, who),
          cause: 'a claim about what will come', consequences: [p ? clipText(p.text, 100) : 'A prophecy was spoken.'],
          beliefEffects: [ev.type === 'prophecy.resolved' ? (p?.fulfilled ? 'Witnesses gained faith.' : 'Witnesses doubted.') : 'People argued over the claim.'],
          summary: ev.type === 'prophecy.claimed'
            ? `${humanName(state, who)} prophesied: "${p?.text ?? ''}".`
            : ev.type === 'prophecy.contested'
              ? `${humanName(state, (ev as { contesterId: number }).contesterId)} contested a prophecy.`
              : `A prophecy ${p?.fulfilled ? 'came true' : 'failed'}.`,
          source: 'creator',
        });
        break;
      }
      case 'trade.exchange': {
        if (ev.fromQty === 1 && ev.toQty === 1) break;
        const exchange = `Traders exchanged ${ev.fromQty} ${ev.fromQty === 1 ? "unit" : "units"} of ${ev.fromItem.replaceAll('_',' ')} for ${ev.toQty} ${ev.toQty === 1 ? "unit" : "units"} of ${ev.toItem.replaceAll('_',' ')}.`;
        push({
          type: 'trade.exchange', tick: ev.tick, peopleIds: [ev.peopleA, ev.peopleB],
          place: placeAt(state, ev.x, ev.y), cause: 'exchange of surplus',
          consequences: [exchange],
          relationshipEffects: ['The traders trusted each other a little more.'],
          summary: exchange,
        });
        break;
      }
      case 'territory.dispute':
      case 'territory.resolved': {
        const aName = state.people.find((p) => p.id === (ev as { aPeopleId?: number }).aPeopleId)?.name ?? 'a people';
        const bName = state.people.find((p) => p.id === (ev as { bPeopleId?: number }).bPeopleId)?.name ?? 'a people';
        if (ev.type === 'territory.dispute') {
          push({
            type: ev.type, tick: ev.tick, peopleIds: [ev.aPeopleId, ev.bPeopleId], place: placeAt(state, ev.x, ev.y),
            cause: 'overlapping land claims', consequences: [`${aName} and ${bName} claimed the same ground.`],
            relationshipEffects: ['The two peoples watched each other warily.'],
            summary: `${aName} and ${bName} disputed their border.`,
          });
        } else {
          const d = (state.territorialDisputes ?? []).find((x) => x.id === ev.disputeId);
          push({
            type: ev.type, tick: ev.tick,
            peopleIds: d ? [d.aPeopleId, d.bPeopleId] : [],
            place: d ? placeAt(state, d.x, d.y) : null, cause: ev.reason,
            consequences: [ev.reason === 'treaty' ? 'A border was agreed.' : ev.reason === 'abandoned' ? 'One side gave up the claim.' : 'The dispute faded.'],
            summary: `A land dispute ended by ${ev.reason}.`,
          });
        }
        break;
      }
      case 'culture.identity': {
        if (state.history?.some(e => e.type === ev.type && e.peopleIds.includes(ev.peopleId))) break;
        const people = state.people.find((p) => p.id === ev.peopleId);
        const settlement = state.settlements.find((s) => s.peopleId === ev.peopleId);
        push({
          type: 'culture.identity', tick: ev.tick, peopleIds: [ev.peopleId],
          place: settlement ? placeAt(state, settlement.x, settlement.y) : null, cause: 'shared life',
          consequences: ev.customs.length > 0 ? [`Customs: ${ev.customs.join(', ')}.`] : ['A shared identity took shape.'],
          summary: ev.summary || `${people?.name ?? 'A people'} shaped its identity.`,
        });
        break;
      }
      case 'mob.formed':
      case 'mob.incited':
      case 'rescued':
      case 'exodus.departed':
      case 'exodus.arrived':
      case 'persecution.list':
      case 'persecution.marked':
      case 'persecution.burned':
      case 'haven.granted': {
        const h = 'humanId' in ev && typeof ev.humanId === 'number' ? state.humans.find((x) => x.id === ev.humanId) : undefined;
        const target = 'targetId' in ev && typeof ev.targetId === 'number' ? state.humans.find((x) => x.id === ev.targetId) : undefined;
        const lead = 'leaderId' in ev ? state.humans.find((x) => x.id === ev.leaderId) : undefined;
        const anchor = h ?? target ?? lead;
        push({
          type: ev.type, tick: ev.tick,
          humanIds: [h?.id, target?.id, lead?.id].filter((x): x is number => typeof x === 'number'),
          place: anchor ? placeAt(state, anchor.x, anchor.y) : null,
          witnessIds: anchor ? witnessesNear(state, anchor.x, anchor.y, [anchor.id]) : [],
          cause: 'a crowd or persecution', consequences: [`A public deed of ${ev.type.replace(/\./g, ' ')} took place.`],
          beliefEffects: ['The people remembered who stood where.'], summary: `A public deed of ${ev.type.replace(/\./g, ' ')} happened.`,
        });
        break;
      }
      default:
        break;
    }
  }
  return out;
}
