/**
 * Words that a people's own sounds can make by chance and that nobody can be called: "I and On became partners" reads
 * as a broken line, and a few others are insults.
 */
const NOT_NAMES = new Set((
  'am an as at ad ah be by do eh go ha he hey hi ho id if in is it la lo ma me my no of oh on or ow pa so to um up us we ye yes yet you your yours thou thee '
  + 'the she her here him his has had have how not nor nothing but out our are was were one ten any all man men son day way say said may lay pay now new none '
  + 'then than that this them they their there these those did does done die died dead too see saw let get got put set sit lie god gods bad mad sad wet hot '
  + 'run ran eat ate raw ill hut pot pit den net pen pets pet hen rat pig dog bee bug sea bed beg boy mum dad mama papa baby war gun sin wed '
  + 'nobody somebody maker murmur voice prophet messenger river water winter summer '
  + 'hate rape shit tit tits semen penis anus vagina poo pee wee homo nazi negro niga paki kike dago gook dike hoe pedo nude hitler satan allah'
).split(' '));

/** Whether a made-up word can be a name, of a person as well as of a people, a place or a god. */
export const fitsAsName = (word: string): boolean => word.length > 1 && !NOT_NAMES.has(word.toLowerCase());
