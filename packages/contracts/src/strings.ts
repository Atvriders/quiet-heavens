/** C-STRINGS: fixed UI copy. */
export const STRINGS = {
  'app.title': 'Quiet Heavens',
  'setup.title': 'Wake the world',
  'setup.code': 'Setup code (see the container log)',
  'rail.voice': 'The Voice',
  'rail.prayers': 'Prayers',
  'rail.covenant': 'Covenant',
  'rail.messenger': 'Messenger',
  'rail.signature': 'Signature',
  'rail.ledger': 'Ledger',
  'rail.chronicle': 'Chronicle',
  'rail.charts': 'Charts',
  'rail.forecast': 'Forecast',
  'rail.peoples': 'Peoples',
  'rail.settings': 'Settings',
  'time.fastforward': 'Let years pass…',
  'error.not_reachable': 'They cannot hear you.',
  'error.vow_no_wonders': 'You vowed: no wonders.',
  'error.vow_world_not_people': 'You vowed: world, not people.',
  'ai.eco': 'Eco (no AI, no cost)',
  'ai.preset.rich': 'Rich (Claude Opus 5.5)',
  'ai.preset.balanced': 'Balanced (Opus 5.5 + Haiku 5.5)',
  'ai.preset.deepseek': 'DeepSeek',
  'ai.preset.trio': 'Trio (Opus + Haiku + DeepSeek)',
  'ai.preset.eco': 'Eco (no AI, no cost)',
  'ai.preset.custom': 'Custom',
  'ledger.vows': 'The Vows',
} as const;
export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey): string {
  return STRINGS[key];
}

/** C-TALK: the longest message the Creator can send. The page's box and the server use the same number. */
export const MESSAGE_MAX = 2000;

/** C-TEXT: at most `max` characters. What is too long ends after a whole word, with "…" to say so. */
export function clipText(text: string, max: number): string {
  const whole = text.trim();
  if (whole.length <= max) return whole;
  const room = whole.slice(0, max - 1);
  const words = /\s/.test(whole[max - 1]!) ? room : room.replace(/\s*\S*$/, '');
  return `${(words || room).replace(/[\s,;:–—-]+$/, '')}…`;
}
