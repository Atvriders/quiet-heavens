import type { PinKind, PinView, StructureView } from '@qh/contracts';

/** P5.8 map pin styling: one glyph and colour per pin kind. */
export const PIN_GLYPH: Record<PinKind, string> = {
  idol: '\u25c6',
  tomb: '\u2020',
  temple: '\u25b2',
  stele: '\u25ae',
  ship: '\u26f5',
  tablet: '\u25a4',
  high_house: '\u2302',
};

export const PIN_COLOR: Record<PinKind, string> = {
  idol: '#d9a441',
  tomb: '#9aa0b4',
  temple: '#c9b8ff',
  stele: '#b8c7d6',
  ship: '#ffe4a7',
  tablet: '#d8c890',
  high_house: '#ffcf99',
};

export function pinTitle(pin: PinView): string {
  return pin.label;
}

/** The pins list refreshes every two seconds. Ships can drift several tiles in between. */
export function pinAnchor(
  pin: PinView,
  sites: ReadonlyArray<Pick<StructureView, 'id' | 'x' | 'y' | 'great'>>,
) {
  const ship = pin.kind === 'ship' ? sites.find((s) => s.id === (pin.structureId ?? pin.id)) : undefined;
  return { x: ship?.x ?? pin.x, y: ship?.y ?? pin.y, great: !!ship?.great };
}

export function pinStyle(
  pin: PinView,
  pos: { x: number; y: number },
  zoom = 1,
  great = false,
): { left: number; top: number; color: string } {
  return {
    left: pos.x,
    top: pos.y - (great || pin.kind === 'high_house' ? 106 * zoom : 0),
    color: PIN_COLOR[pin.kind],
  };
}
