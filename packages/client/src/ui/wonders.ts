import {
  WONDERS,
  WONDER_GROUPS,
  WONDER_IDS,
  WONDER_REFUSALS,
  type WonderId,
  type WonderRequest,
  type Vows,
} from '@qh/contracts';

export const sections = WONDER_GROUPS.map((group) => ({
  group,
  ids: WONDER_IDS.filter((id) => WONDERS[id].group === group),
}));
export function refusal(kind: WonderId, vows: Pick<Vows, 'noWonders' | 'worldNotPeople'>, flood: boolean) {
  if (vows.noWonders) return WONDER_REFUSALS.vow_no_wonders.message;
  if (vows.worldNotPeople && WONDERS[kind].onPeople) return WONDER_REFUSALS.vow_world_not_people.message;
  if (kind === 'high_water' && flood) return WONDER_REFUSALS.flood_running.message;
  if (kind === 'low_water' && !flood) return WONDER_REFUSALS.no_flood.message;
  return null;
}
export function requestFor(kind: WonderId, choice: Omit<WonderRequest, 'kind'>): WonderRequest {
  const { x, y, targetId, picture, size, waitDays } = choice;
  if (kind === 'high_water') return { kind, size, waitDays };
  if (kind === 'dream') return { kind, targetId, picture };
  const { target } = WONDERS[kind];
  if (target === 'tile') return { kind, x, y };
  return (target === 'person' || target === 'anyone') && targetId != null ? { kind, targetId } : { kind };
}
export const radius = (kind: WonderId) => (kind === 'plenty' ? 8 : kind === 'quake' ? 10 : 1);
export const timing: Partial<Record<WonderId, string>> = {
  rain: 'It will rain tomorrow.',
  dream: 'They will dream tonight.',
  dark_noon: 'Watch the sky at noon.',
  guiding_light: 'Look for the light after dark.',
};
