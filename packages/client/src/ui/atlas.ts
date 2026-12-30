import { about } from './happened.js';
import { newsText, type PeopleView, type SimEvent } from '@qh/contracts';
import { awareness, sentence } from './words.js';

export function highestAwareness(level: number) {
  return level === 0
    ? 'No one has noticed a sign'
    : level >= 1 && level <= 3
      ? 'Someone ' + awareness[level]
      : 'No reading';
}

export function understanding(source: Pick<PeopleView, 'id' | 'intelligibility'> | undefined, id: number) {
  return source?.id === id ? 1 : source?.intelligibility.find((c) => c.peopleId === id)?.value;
}

export function caption(e: SimEvent, name: (id: number) => string) {
  switch (e.type) {
    case 'human.argued':
      return (
        name(e.humanId) +
        ' and ' +
        name(e.otherId) +
        ' have quarrelled' +
        (e.cause ? ' ' + about(e.cause) : '') +
        '.'
      );
    case 'relationship.reconciled':
      return name(e.a) + ' and ' + name(e.b) + ' have made up.';
    case 'human.fought':
      return name(e.humanId) + ' fought with ' + name(e.otherId) + '.';
    case 'rescued':
      return name(e.targetId) + ' was rescued.';
    case 'mob.formed':
      return 'A crowd has turned on ' + name(e.targetId) + '.';
    case 'persecution.burned':
      return 'A building was burned in the persecution of ' + name(e.targetId) + '.';
    case 'prayer':
      return name(e.humanId) + (e.to === 'creator' ? ' prayed to you.' : ' prayed.');
    case 'people.founded':
      return newsText(e, name) ?? 'A new people has formed.';
    default: {
      const text = newsText(e, name);
      return text ? sentence(text) : null;
    }
  }
}

// Territory uses the greater of the two tile distances (Chebyshev distance).
export function claimCorners(b?: { centerX: number; centerY: number; radius: number }): [number, number][] {
  if (!b || b.radius <= 0) return [];
  const { centerX: x, centerY: y, radius: r } = b;
  return [
    [x - r, y - r],
    [x + r, y - r],
    [x + r, y + r],
    [x - r, y + r],
  ];
}
