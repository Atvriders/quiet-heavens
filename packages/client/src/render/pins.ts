import type { PinKind, PinView } from '@qh/contracts';

/** P5.8 map pin styling: one glyph and colour per pin kind. */
export const PIN_GLYPH: Record<PinKind, string> = {
  idol: '\u25c6',
  tomb: '\u2020',
  temple: '\u25b2',
  stele: '\u25ae',
};

export const PIN_COLOR: Record<PinKind, string> = {
  idol: '#d9a441',
  tomb: '#9aa0b4',
  temple: '#c9b8ff',
  stele: '#b8c7d6',
};

export function pinTitle(pin: PinView): string {
  return pin.label;
}

export function pinStyle(pin: PinView, pos: { x: number; y: number }): { left: number; top: number; color: string } {
  return { left: pos.x, top: pos.y, color: PIN_COLOR[pin.kind] };
}
