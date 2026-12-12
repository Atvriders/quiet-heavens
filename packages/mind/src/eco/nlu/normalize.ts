const PUNCT = /[^a-z0-9\s]+/g;

export function normalize(message: string): string {
  return message.toLowerCase().replace(PUNCT, ' ').replace(/\s+/g, ' ').trim();
}

export function words(message: string): string[] {
  return normalize(message).split(' ').filter(Boolean);
}

/** The C-ECO question types, from cue words and a trailing question mark. */
export function questionType(message: string): 'who' | 'what' | 'where' | 'why' | 'how' | 'when' | 'yesno' | 'none' {
  const w = words(message);
  if (w.includes('who')) return 'who';
  if (w.includes('where')) return 'where';
  if (w.includes('why')) return 'why';
  if (w.includes('how')) return 'how';
  if (w.includes('when')) return 'when';
  if (w.includes('what')) return 'what';
  if (message.trim().endsWith('?')) return 'yesno';
  return 'none';
}
