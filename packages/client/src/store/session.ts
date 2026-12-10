import { create } from 'zustand';
import { api, type SetupState } from '../api/http.js';

type AuthState = 'unknown' | 'authed' | 'anon';

interface SessionStore {
  needsSetup: boolean | null;
  auth: AuthState;
  refreshSetup(): Promise<void>;
  checkAuth(): Promise<void>;
  logout(): Promise<void>;
}

export const useSession = create<SessionStore>((set) => ({
  needsSetup: null,
  auth: 'unknown',
  async refreshSetup() {
    const s = await api.get<SetupState>('/setup/state');
    set({ needsSetup: s.needsSetup });
  },
  async checkAuth() {
    try {
      await api.get('/status');
      set({ auth: 'authed' });
    } catch {
      set({ auth: 'anon' });
    }
  },
  async logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      set({ auth: 'anon' });
    }
  },
}));
