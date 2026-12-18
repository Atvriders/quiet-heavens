import { describe, expect, it } from 'vitest';
import { intentOf } from './features.js';

describe('P9.5 intent cues generalize to new wording', () => {
  it('classifies fresh paraphrases across all nine broadened cue families', () => {
    const cases: Array<[string, string]> = [
      ['Good evening, friends.', 'greeting'],
      ['Hey, can you hear me?', 'greeting'],
      ['Put the basket beside the hearth.', 'command'],
      ['Never speak falsely about a neighbor.', 'commandment'],
      ['Always give a share to the hungry.', 'commandment'],
      ['Do not worry, I am with you.', 'comfort'],
      ['You did well today.', 'praise_blessing'],
      ['I will strike the village if you keep lying.', 'rebuke_threat'],
      ['The storm is approaching tomorrow.', 'prophecy'],
      ['There are secrets beneath the old field.', 'revelation'],
      ['Tell everyone that I am near.', 'ask_prayer_or_tell_others'],
      ['Pray when the night is cold.', 'ask_prayer_or_tell_others'],
      ['How is your health?', 'life_question'],
      ['The carved shrine has no power.', 'other_gods'],
      ['I regret the harm I caused.', 'apology'],
      ['Do you trust me when the road is dark?', 'test_of_faith'],
      ['Lovely day today, isn\'t it?', 'small_talk'],
      ['What music do you enjoy?', 'small_talk'],
      ['How did the people begin?', 'origin_question'],
      ['My hand formed the hills and the sea.', 'identity_claim'],
      ['I am the one who shaped the sky.', 'identity_claim'],
      ['zibble quarb nok', 'unclear'],
    ];
    for (const [text, expected] of cases) {
      expect(intentOf(text), text).toBe(expected);
    }
  });
});
