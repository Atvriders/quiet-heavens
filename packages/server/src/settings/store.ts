import { DEFAULT_SETTINGS, PRESETS, type AiSettingsInput, type PaidProviderId, type Settings } from '@qh/contracts';
import type { SettingsInput, SettingsView } from '@qh/contracts';
import { decryptSecret, deriveKey, encryptSecret } from '../crypto/secrets.js';
import type { Db } from '../db/db.js';

interface SecretRow {
  name: string;
  iv: Uint8Array;
  tag: Uint8Array;
  ciphertext: Uint8Array;
  last4: string;
  updated_at: string;
}

export class SettingsStore {
  private key: Buffer;

  constructor(private db: Db, secretKey: Buffer) {
    this.key = deriveKey(secretKey, 'secrets');
  }

  private readKey(name: 'ai' | 'network' | 'ui' | 'auth'): unknown {
    const row = this.db.prepare('SELECT value_json FROM settings WHERE key = ?').get(name) as
      | { value_json: string }
      | undefined;
    return row ? JSON.parse(row.value_json) : undefined;
  }

  private writeKey(name: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(name, JSON.stringify(value), new Date().toISOString());
  }

  get(): Settings {
    const ai = (this.readKey('ai') as Partial<Settings['ai']> | undefined) ?? {};
    const network = (this.readKey('network') as Partial<Settings['network']> | undefined) ?? {};
    const ui = (this.readKey('ui') as Partial<Settings['ui']> | undefined) ?? {};
    return {
      ai: {
        ...DEFAULT_SETTINGS.ai,
        ...ai,
        endpoints: { ...DEFAULT_SETTINGS.ai.endpoints, ...(ai.endpoints ?? {}) },
        budget: { ...DEFAULT_SETTINGS.ai.budget, ...(ai.budget ?? {}) },
        prices: { ...DEFAULT_SETTINGS.ai.prices, ...(ai.prices ?? {}) },
        eco: { ...DEFAULT_SETTINGS.ai.eco, ...(ai.eco ?? {}) },
      },
      network: { ...DEFAULT_SETTINGS.network, ...network },
      ui: {
        ...DEFAULT_SETTINGS.ui,
        ...ui,
        autoPause: { ...DEFAULT_SETTINGS.ui.autoPause, ...(ui.autoPause ?? {}) },
      },
    };
  }

  /** Applies a partial update; a preset always sets its routes unless it is "custom". */
  put(input: SettingsInput): Settings {
    const current = this.get();
    const { key: writeOnlyKey, ...aiIn } = input.ai ?? {};
    const next: Settings = {
      ai: { ...current.ai, ...aiIn, endpoints: { ...current.ai.endpoints }, budget: { ...current.ai.budget } },
      network: { ...current.network, ...(input.network ?? {}) },
      ui: { ...current.ui, ...(input.ui ?? {}), autoPause: { ...current.ui.autoPause, ...(input.ui?.autoPause ?? {}) } },
    };
    if (aiIn.endpoints) next.ai.endpoints = { ...next.ai.endpoints, ...aiIn.endpoints };
    if (aiIn.budget) next.ai.budget = { ...current.ai.budget, ...aiIn.budget };
    if (aiIn.prices) next.ai.prices = { ...current.ai.prices, ...aiIn.prices };
    if (aiIn.preset && aiIn.preset !== 'custom') next.ai.routes = PRESETS[aiIn.preset];
    if (aiIn.preset === 'custom' && aiIn.routes) next.ai.routes = aiIn.routes;
    this.writeKey('ai', next.ai);
    this.writeKey('network', next.network);
    this.writeKey('ui', next.ui);
    if (writeOnlyKey) this.setKey(writeOnlyKey.provider, writeOnlyKey.apiKey);
    return this.get();
  }

  /** Applies the setup-time AI settings (AiSettingsInput shape). */
  applyAiInput(ai: AiSettingsInput): void {
    const current = this.get();
    const next: Settings['ai'] = { ...current.ai, preset: ai.preset };
    if (ai.preset !== 'custom') next.routes = PRESETS[ai.preset];
    else if (ai.routes) next.routes = ai.routes;
    if (ai.deepseekBaseUrl) next.endpoints = { ...next.endpoints, deepseek: { baseUrl: ai.deepseekBaseUrl } };
    if (ai.openaiCompatible) next.endpoints = { ...next.endpoints, openaiCompatible: { ...ai.openaiCompatible } };
    this.writeKey('ai', next);
    for (const [provider, key] of Object.entries(ai.keys ?? {})) {
      if (key) this.setKey(provider as PaidProviderId, key);
    }
  }

  setKey(provider: PaidProviderId, apiKey: string): void {
    const rec = encryptSecret(this.key, apiKey);
    this.db
      .prepare(
        `INSERT INTO secrets (name, iv, tag, ciphertext, last4, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET iv = excluded.iv, tag = excluded.tag, ciphertext = excluded.ciphertext,
           last4 = excluded.last4, updated_at = excluded.updated_at`,
      )
      .run(provider, rec.iv, rec.tag, rec.ciphertext, apiKey.slice(-4), new Date().toISOString());
  }

  getKey(provider: PaidProviderId): string | null {
    const row = this.db.prepare('SELECT * FROM secrets WHERE name = ?').get(provider) as SecretRow | undefined;
    if (!row) return null;
    return decryptSecret(this.key, {
      iv: Buffer.from(row.iv),
      tag: Buffer.from(row.tag),
      ciphertext: Buffer.from(row.ciphertext),
    });
  }

  keyView(provider: PaidProviderId): { hasKey: boolean; keyLast4: string | null } {
    const row = this.db.prepare('SELECT last4 FROM secrets WHERE name = ?').get(provider) as
      | { last4: string }
      | undefined;
    return row ? { hasKey: true, keyLast4: row.last4 } : { hasKey: false, keyLast4: null };
  }

  view(): SettingsView {
    const s = this.get();
    return {
      ...s,
      keys: {
        anthropic: this.keyView('anthropic'),
        deepseek: this.keyView('deepseek'),
        'openai-compatible': this.keyView('openai-compatible'),
      },
    };
  }

  authRecord(): string | null {
    const v = this.readKey('auth') as { record?: string } | undefined;
    return v?.record ?? null;
  }

  setAuthRecord(record: string): void {
    this.writeKey('auth', { record });
  }

  clearAuth(): void {
    this.db.prepare("DELETE FROM settings WHERE key = 'auth'").run();
  }
}
