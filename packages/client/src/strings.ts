import { STRINGS, type StringKey } from '@qh/contracts';

export { STRINGS };
export type { StringKey };

export function t(key: StringKey): string {
  return STRINGS[key];
}
