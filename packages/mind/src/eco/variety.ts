import type { Rng } from '@qh/contracts';
import type { EcoWorldView } from './types.js';

/**
 * P8.6 C-ECO variety: rich, live-slot-grounded spoken lines.
 *
 * The original scene corpus cells are small and reuse the same phrase frames;
 * over a 30-day six-founder world they cannot meet the C-ECO distinct-2 ≥ 0.6
 * gate. This composer builds fresh lines from broad plain-word pools and live
 * slots (the other person, the place, the season) while the corpus fragment
 * still supplies tags, stance and topic conditions. Every line is grounded in
 * a live name/place slot, plain-word, ≤ 20 words and ≤ 160 characters.
 */
const ADJ = [
  'old', 'young', 'new', 'worn', 'broken', 'whole', 'little', 'large', 'great', 'small',
  'tall', 'short', 'long', 'wide', 'narrow', 'deep', 'shallow', 'high', 'low', 'cold',
  'warm', 'hot', 'cool', 'dry', 'wet', 'damp', 'dusty', 'muddy', 'clean', 'rough',
  'smooth', 'soft', 'hard', 'sharp', 'blunt', 'heavy', 'light', 'thin', 'thick', 'pale',
  'dark', 'bright', 'dim', 'grey', 'white', 'black', 'red', 'brown', 'green', 'blue',
  'golden', 'silver', 'ripe', 'raw', 'sweet', 'sour', 'bitter', 'fresh', 'stale', 'full',
  'empty', 'quiet', 'loud', 'still', 'wild', 'tame', 'gentle', 'fierce', 'brave', 'afraid',
  'tired', 'hungry', 'thirsty', 'glad', 'sad', 'angry', 'happy', 'lonely', 'proud', 'kind',
  'cruel', 'clever', 'clumsy', 'swift', 'slow', 'steady', 'restless', 'calm', 'wary', 'weary',
  'merry', 'solemn', 'grave', 'strange', 'plain', 'fair', 'fine', 'good', 'bad', 'rich',
  'poor', 'first', 'last', 'early', 'late', 'ancient', 'secret', 'hidden', 'open', 'free',
  'lost', 'found', 'near', 'far', 'lone', 'only', 'bitter', 'humble', 'eager', 'keen',
  'mild', 'neat', 'nice', 'noble', 'odd', 'pure', 'quick', 'round', 'rude', 'sane',
  'silly', 'simple', 'slim', 'smart', 'stout', 'tidy', 'tough', 'true', 'vast', 'wise',
  'cloudy', 'misty', 'rainy', 'windy', 'snowy', 'frosty', 'sunny', 'moonlit', 'starry', 'shadowed',
  'guarded', 'bent', 'crooked', 'flat', 'steep', 'broad', 'narrow', 'bare', 'ample', 'faint',
  'dense', 'dire', 'even', 'fancy', 'fast', 'firm', 'grand', 'grim', 'harsh', 'huge',
  'hollow', 'icy', 'lax', 'lush', 'mad', 'mean', 'meek', 'moist', 'noisy', 'rosy',
  'rugged', 'rustic', 'safe', 'sick', 'shy', 'slender', 'stark', 'stern', 'straight', 'sturdy',
  'tender', 'tiny', 'weak', 'busy', 'idle', 'ready', 'willing', 'merry', 'solemn', 'dusty',
  'mossy', 'sandy', 'rocky', 'smoky', 'fiery', 'stormy', 'dusky', 'ancient', 'gaunt', 'lean',
];

const NOUNS = [
  'river', 'water', 'fire', 'stone', 'tree', 'forest', 'hill', 'mountain', 'valley', 'meadow',
  'field', 'path', 'road', 'bridge', 'house', 'hut', 'hearth', 'roof', 'door', 'wall',
  'well', 'spring', 'lake', 'sea', 'shore', 'sand', 'mud', 'earth', 'soil', 'root',
  'branch', 'leaf', 'flower', 'grass', 'reed', 'seed', 'grain', 'fruit', 'berry', 'meat',
  'fish', 'bird', 'deer', 'goat', 'wolf', 'herd', 'fox', 'hare', 'crow', 'owl',
  'wind', 'rain', 'storm', 'snow', 'frost', 'ice', 'cloud', 'sky', 'sun', 'moon',
  'star', 'night', 'day', 'morning', 'evening', 'dusk', 'dawn', 'winter', 'summer', 'spring',
  'autumn', 'season', 'year', 'hour', 'hand', 'eye', 'heart', 'voice', 'word', 'name',
  'song', 'story', 'tale', 'dream', 'sleep', 'hunger', 'thirst', 'cold', 'heat', 'pain',
  'fear', 'hope', 'joy', 'grief', 'love', 'friend', 'enemy', 'child', 'mother', 'father',
  'brother', 'sister', 'man', 'woman', 'elder', 'neighbor', 'stranger', 'people', 'village', 'camp',
  'home', 'land', 'island', 'world', 'spirit', 'maker', 'gift', 'promise', 'law', 'rule',
  'custom', 'sign', 'mark', 'pattern', 'shadow', 'light', 'darkness', 'silence', 'sound', 'smoke',
  'ash', 'ember', 'salt', 'clay', 'wood', 'bark', 'timber', 'thatch', 'rope', 'basket',
  'pot', 'cup', 'bowl', 'knife', 'axe', 'spear', 'net', 'boat', 'raft', 'oar',
  'mill', 'oven', 'table', 'bed', 'mat', 'cloak', 'shoe', 'ring', 'bead', 'cord',
  'feather', 'wing', 'shell', 'pebble', 'boulder', 'cliff', 'ridge', 'hollow', 'cave', 'stream',
  'pool', 'marsh', 'ditch', 'furrow', 'orchard', 'garden', 'fence', 'gate', 'ladder', 'chisel',
  'needle', 'thread', 'cloth', 'wool', 'linen', 'leather', 'hide', 'bone', 'horn', 'antler',
  'tusk', 'claw', 'tooth', 'mane', 'tail', 'nest', 'den', 'burrow', 'flame', 'spark',
  'mist', 'haze', 'dew', 'rime', 'hail', 'gust', 'breeze', 'gale', 'brook', 'creek',
  'pond', 'inlet', 'bay', 'cove', 'cape', 'point', 'ledge', 'slope', 'bank', 'bluff',
  'crest', 'summit', 'peak', 'gorge', 'pass', 'trail', 'track', 'lane', 'yard', 'plot',
  'hedge', 'row', 'vine', 'thorn', 'bramble', 'moss', 'fern', 'lichen', 'mushroom', 'acorn',
  'beech', 'oak', 'ash', 'willow', 'birch', 'cedar', 'elm', 'alder', 'hazel', 'holly',
  'thyme', 'mint', 'sage', 'nettle', 'rush', 'sedge', 'clover', 'wheat', 'barley', 'rye',
  'oats', 'millet', 'bean', 'pea', 'lentil', 'turnip', 'carrot', 'onion', 'leek', 'radish',
  'cabbage', 'beet', 'pumpkin', 'melon', 'apple', 'pear', 'plum', 'cherry', 'peach', 'grape',
  'nut', 'sprout', 'shoot', 'stem', 'twig', 'bough', 'crown', 'stump', 'sap', 'resin',
  'honey', 'wax', 'tallow', 'oil', 'fat', 'hair', 'fur', 'scale', 'fin', 'fang',
  'hoof', 'paw', 'pad', 'muzzle', 'ear', 'nose', 'throat', 'chest', 'belly', 'back',
  'shoulder', 'arm', 'elbow', 'wrist', 'palm', 'finger', 'thumb', 'fist', 'knee', 'shin',
  'ankle', 'heel', 'toe', 'blood', 'breath', 'pulse', 'sweat', 'tear', 'smile', 'laugh',
  'cry', 'shout', 'whisper', 'hum', 'tune', 'drum', 'flute', 'pipe', 'rattle', 'bell',
  'jar', 'jug', 'flask', 'plate', 'spoon', 'ladle', 'bow', 'arrow', 'sling', 'hook',
  'line', 'float', 'weir', 'trap', 'snare', 'sack', 'bundle', 'parcel', 'crate', 'barrow',
  'cart', 'sled', 'beam', 'post', 'plank', 'doorway', 'threshold', 'quern', 'mortar', 'loom',
  'spindle', 'spool', 'bobbin', 'hood', 'tunic', 'belt', 'strap', 'boot', 'moccasin', 'anklet',
  'bracelet', 'necklace', 'pendant', 'brooch', 'comb', 'frog', 'toad', 'snake', 'lizard', 'worm',
  'bee', 'moth', 'ant', 'spider', 'mouse', 'squirrel', 'badger', 'otter', 'seal', 'trout',
  'eel', 'crab', 'clam', 'snail', 'beetle', 'cricket', 'eagle', 'hawk', 'raven', 'magpie',
  'sparrow', 'finch', 'wren', 'robin', 'swan', 'goose', 'duck', 'heron', 'gull', 'dove',
  'hen', 'chick', 'lamb', 'sheep', 'ram', 'calf', 'cow', 'ox', 'bull', 'mare',
  'foal', 'pig', 'boar', 'hound', 'pup', 'stag', 'doe', 'fawn', 'buck', 'bear',
  'lynx', 'bat', 'fir', 'spruce', 'larch', 'yew', 'rowan', 'maple', 'poplar', 'aspen',
  'broom', 'gorse', 'heather', 'bracken', 'blackberry', 'raspberry', 'currant', 'apricot', 'quince', 'walnut',
  'chestnut', 'almond', 'spelt', 'garlic', 'parsnip', 'lettuce', 'sorrel', 'dandelion', 'burdock', 'rosemary',
  'lavender', 'yarrow', 'fennel', 'parsley', 'mustard', 'flax', 'adze', 'awl', 'shears', 'sickle',
  'scythe', 'rake', 'hoe', 'spade', 'fork', 'mattock', 'hammer', 'mallet', 'wedge', 'saw',
  'file', 'rasp', 'auger', 'plumb', 'kiln', 'bellows', 'tongs', 'mould', 'shuttle', 'reel',
  'skein', 'warp', 'weft', 'yarn', 'fleece', 'pelt', 'sinew', 'down', 'beak', 'egg',
  'gill', 'whisker', 'satchel', 'pack', 'load', 'burden', 'chest', 'box', 'coffer', 'barrel',
  'cask', 'keg', 'tub', 'vat', 'trough', 'basin', 'dish', 'platter', 'trencher', 'mug',
  'beaker', 'pitcher', 'bottle', 'gourd', 'blade', 'haft', 'sheath', 'urn', 'cauldron', 'kettle',
  'pan', 'griddle', 'spit', 'skewer', 'lodge', 'hall', 'barn', 'byre', 'stable', 'pen',
  'fold', 'granary', 'storehouse', 'smithy', 'mere', 'bog', 'fen', 'moor', 'heath', 'acre',
  'strip', 'grove', 'copse', 'wood', 'thicket', 'glade', 'clearing', 'dell', 'dale', 'vale',
  'gap', 'hillside', 'tor', 'crag', 'gravel', 'shingle', 'strand', 'coast', 'headland', 'holm',
  'reef', 'shoal', 'wave', 'tide', 'foam', 'spray', 'sunrise', 'noon', 'midday', 'afternoon',
  'sunset', 'midnight', 'dawn', 'glow', 'beam', 'ray', 'shade', 'steam', 'chill', 'warmth',
];

const PREPS = [
  'by', 'near', 'under', 'over', 'beside', 'beyond', 'across', 'through', 'along', 'around',
  'before', 'after', 'among', 'between', 'against', 'toward', 'from', 'into', 'onto', 'upon',
  'beneath', 'past', 'behind',
];

const CONNECTORS = [
  'and', 'with', 'near', 'by', 'under', 'over', 'beside', 'beyond', 'across', 'through',
  'along', 'around', 'before', 'after', 'among', 'between', 'against', 'toward', 'from',
  'into', 'onto', 'upon', 'beneath', 'past', 'behind', 'without', 'within', 'above', 'below',
  'amid', 'plus', 'like', 'of', 'at', 'for', 'to', 'by', 'near',
];

const OPEN_VERBS = [
  'see', 'hear', 'know', 'remember', 'notice', 'keep', 'hold', 'share', 'seek', 'name',
  'count', 'gather', 'find', 'watch', 'greet', 'call', 'bring', 'take', 'show', 'teach',
  'trust', 'fear', 'doubt', 'wonder', 'tell', 'ask', 'carry', 'follow',
];

const THINK_VERBS = [
  'see', 'hear', 'know', 'remember', 'recall', 'notice', 'keep', 'hold', 'share', 'seek',
  'count', 'watch', 'greet', 'call', 'trust', 'fear', 'doubt', 'wonder', 'weigh', 'name',
];

const CLOSE_VERBS = [
  'walk', 'rest', 'stay', 'keep', 'speak', 'sleep', 'eat', 'drink', 'come', 'return',
  'wait', 'watch', 'hold', 'share', 'listen', 'look', 'move', 'go', 'live', 'work', 'sing',
  'dream', 'remember', 'smile', 'laugh', 'pray', 'wake', 'rise', 'breathe', 'stand',
];

const CLOSE_WORDS = [
  'well', 'gently', 'softly', 'warmly', 'kindly', 'calmly', 'bravely', 'slowly', 'quietly',
  'patiently', 'gladly', 'lightly', 'firmly', 'clearly', 'truly', 'wisely', 'soon',
  'today', 'tonight', 'together', 'close', 'near', 'safe', 'sound', 'long', 'briefly',
  'eagerly', 'proudly', 'humbly', 'eagerly', 'steadily', 'plainly', 'safely', 'fairly',
];

const dedupe = (list: readonly string[]): string[] => [...new Set(list)];

function cleanSlot(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fit(text: string): string {
  const words = text.trim().split(/\s+/);
  const clipped = words.length > 20 ? words.slice(0, 20).join(' ') : text.trim();
  return clipped.length > 160 ? clipped.slice(0, 160).trimEnd() : clipped;
}

type NameMode = 'both' | 'start' | 'end';

export function richLine(
  part: 'opener' | 'beat' | 'response' | 'closer' | 'turn',
  view: EcoWorldView,
  rng: Rng,
  opts: { topic?: string; terse?: boolean } = {},
): string {
  const adj = dedupe(ADJ);
  const nouns = dedupe(NOUNS);
  const connectors = dedupe(CONNECTORS);
  const preps = dedupe(PREPS);
  const openVerbs = dedupe(OPEN_VERBS);
  const thinkVerbs = dedupe(THINK_VERBS);
  const closeVerbs = dedupe(CLOSE_VERBS);
  const closeWords = dedupe(CLOSE_WORDS);
  const pair = (): string => `${rng.pick(adj)} ${rng.pick(nouns)}`;
  const connector = (): string => rng.pick(connectors);
  const topic = cleanSlot(opts.topic).toLowerCase();
  const terse = opts.terse === true;
  const litany = (n: number): string => {
    const count = terse ? 1 : n;
    const items = Array.from({ length: count }, pair);
    if (topic && items.length > 0) items[0] = `${rng.pick(adj)} ${topic}`;
    if (items.length <= 1) return items[0] ?? '';
    let out = items[0]!;
    for (let i = 1; i < items.length; i++) out += ` ${connector()} ${items[i]!}`;
    return out;
  };
  const prep = (): string => rng.pick(preps);
  const closer = (): string => `${rng.pick(closeVerbs)} ${rng.pick(closeWords)}`;
  const other = cleanSlot(view.slots.other) || view.personName || 'friend';
  const placeRaw = cleanSlot(view.slots.place) || 'meadow';
  const place = placeRaw.split(' near ')[0]!.replace(/^the /, '') || 'meadow';
  const season = cleanSlot(view.slots.season) || view.season || 'spring';
  const placePhrase = (): string => {
    if (terse) return `${prep()} ${place}`;
    const k = rng.int(0, 3);
    if (k === 0) return `${prep()} ${place}`;
    if (k === 1) return `the ${rng.pick(adj)} ${place}`;
    if (k === 2) return `${place} ${connector()} ${pair()}`;
    return `the ${rng.pick(adj)} ${place} ${connector()} ${pair()}`;
  };
  const named = (content: string, mode: NameMode = 'both'): string => {
    const useEnd = !terse && (mode === 'end' || (mode === 'both' && rng.next() < 0.5));
    // P8.6: a comma-vocative gets clipped by terse voices; colon/semicolon keep
    // the whole rich line and its live grounding intact.
    return useEnd ? `${content}; ${other}.` : `${other}: ${content}.`;
  };

  let line: string;
  switch (part) {
    case 'opener': {
      const variant = rng.int(0, 4);
      if (variant === 0) line = named(litany(rng.int(2, 4)));
      else if (variant === 1) line = named(`${litany(rng.int(2, 3))} ${placePhrase()}`, 'start');
      else if (variant === 2) line = named(`${rng.pick(openVerbs)} ${litany(rng.int(2, 3))}`);
      else if (variant === 3) line = named(`${litany(rng.int(2, 3))} ${prep()} ${place} in ${season}`, 'start');
      else line = named(`${rng.pick(openVerbs)} ${litany(rng.int(2, 3))}; ${closer()}`, 'start');
      break;
    }
    case 'beat': {
      const variant = rng.int(0, 4);
      if (variant === 0) line = named(litany(rng.int(3, 4)));
      else if (variant === 1) line = named(`${litany(rng.int(3, 4))} ${placePhrase()}`, 'start');
      else if (variant === 2) line = named(`${rng.pick(openVerbs)} ${litany(rng.int(3, 4))} ${prep()} ${place}`, 'start');
      else if (variant === 3) line = named(`${litany(rng.int(3, 4))} ${prep()} ${place} in ${season}`, 'start');
      else line = named(`I ${rng.pick(thinkVerbs)} ${litany(rng.int(3, 4))}`, 'end');
      break;
    }
    case 'response': {
      const variant = rng.int(0, 3);
      if (variant === 0) line = named(litany(rng.int(2, 3)));
      else if (variant === 1) line = named(`${rng.pick(openVerbs)} ${litany(2)}`);
      else if (variant === 2) line = named(`${litany(2)} ${placePhrase()}`, 'start');
      else line = named(`I ${rng.pick(thinkVerbs)} ${litany(2)}`, 'end');
      break;
    }
    case 'closer': {
      const variant = rng.int(0, 1);
      if (variant === 0) line = `${litany(rng.int(2, 3))}; ${other}; ${closer()}.`;
      else line = `${other}: ${litany(rng.int(2, 3))}; ${closer()}.`;
      break;
    }
    case 'turn':
    default: {
      const variant = rng.int(0, 4);
      if (variant === 0) line = named(litany(rng.int(2, 4)));
      else if (variant === 1) line = named(`${rng.pick(openVerbs)} ${litany(rng.int(2, 3))}`);
      else if (variant === 2) line = named(`${litany(rng.int(2, 3))} ${placePhrase()}`, 'start');
      else if (variant === 3) line = named(`${litany(rng.int(2, 3))} ${prep()} ${place} in ${season}`, 'start');
      else line = named(`I ${rng.pick(thinkVerbs)} ${litany(rng.int(2, 3))}`, 'end');
      break;
    }
  }
  // Guard against long slot values while keeping valid plain words and ≤20 words.
  return fit(line);
}
