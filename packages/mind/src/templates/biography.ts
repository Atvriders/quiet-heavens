import { clipText } from '@qh/contracts';
/** P-BIOGRAPHY template payload subset (see P-BIOGRAPHY in 03-prompts.md). */
export interface BiographyPersonInput {
  key: string;
  name: string;
  ageYears?: number;
  role?: string;
  lineage?: string;
  faithBand?: string;
}

export interface BiographyTemplatePayload {
  peopleName?: string;
  peopleSummary?: string;
  personsText?: string;
  peopleCreatorVersion?: string;
  persons?: BiographyPersonInput[];
}

export interface BiographyTemplateOut {
  people: Array<{
    key: string;
    lifeSummary: string;
    memories: Array<{ text: string; importance: number }>;
    conception: string;
  }>;
}

/**
 * P-TEMPLATES BIOGRAPHY (Eco floor, P7.4): one plain life sketch per person,
 * using only the payload facts (name, role, lineage, faith band, the people's
 * version of the Maker's words). P7.8 layers the corpus frames on top.
 */
export function templateBiography(payload: BiographyTemplatePayload): BiographyTemplateOut {
  const peopleName = payload.peopleName ?? 'the people';
  const version = (payload.peopleCreatorVersion ?? '').trim();
  const persons = (payload.persons ?? []).slice(0, 6);
  return {
    people: persons.map((p) => {
      const role = (p.role ?? '').trim();
      const lineage = (p.lineage ?? '').trim();
      const faith = (p.faithBand ?? '').trim();
      const parts: string[] = [];
      parts.push(`${p.name} lived among ${peopleName}${p.ageYears !== undefined ? ` for ${p.ageYears} years` : ''}.`);
      if (role && role !== 'no office') parts.push(`The people knew them as ${role}.`);
      if (lineage && lineage !== 'no recorded line') parts.push(`They came of the line of ${lineage}.`);
      if (faith) parts.push(`They were counted ${faith}.`);
      const lifeSummary = clipText(parts.join(' '), 400);
      const memories = [
        { text: `I was born among ${peopleName}.`, importance: 3 },
        {
          text: version
            ? `The words of the Maker we keep: "${clipText(version, 200)}"`
            : `We keep no words of the Maker in ${peopleName}.`,
          importance: 6,
        },
      ];
      const conception = version ? `The Maker spoke, and we remember: "${clipText(version, 140)}"` : 'I have not heard the voice.';
      return { key: p.key, lifeSummary, memories, conception };
    }),
  };
}
