import { useEffect } from 'react';
import { useSession } from '../store/session.js';
import { navigate, useRoute } from './router.js';
import { SetupWizard } from '../ui/SetupWizard.js';
import { Login } from '../ui/Login.js';
import { WorldsPage } from '../ui/WorldsPage.js';
import { SettingsPage } from '../ui/SettingsPage.js';

const KNOWN = ['/setup', '/login', '/worlds', '/settings'];

export function App() {
  const [path] = useRoute();
  const { needsSetup, auth, refreshSetup, checkAuth } = useSession();

  useEffect(() => {
    void refreshSetup().then(() => checkAuth());
  }, [refreshSetup, checkAuth]);

  useEffect(() => {
    if (needsSetup === null || auth === 'unknown') return;
    const target = KNOWN.includes(path) ? path : null;
    if (needsSetup) {
      if (target !== '/setup') navigate('/setup', true);
      return;
    }
    if (target === '/setup') {
      navigate(auth === 'authed' ? '/worlds' : '/login', true);
      return;
    }
    if (target === null) {
      navigate(auth === 'authed' ? '/worlds' : '/login', true);
      return;
    }
    if (auth === 'anon' && target !== '/login') navigate('/login', true);
    if (auth === 'authed' && target === '/login') navigate('/worlds', true);
  }, [needsSetup, auth, path]);

  const ready = needsSetup !== null && auth !== 'unknown';
  const view = !ready ? null : path === '/setup' ? <SetupWizard /> : path === '/settings' ? <SettingsPage /> : path === '/worlds' ? <WorldsPage /> : <Login />;

  return (
    <div className="qh-shell">
      <header className="qh-firmament">
        <span className="qh-title">Quiet Heavens</span>
        <nav aria-label="Primary">
          {auth === 'authed' ? (
            <>
              <a href="/worlds" onClick={(e) => (e.preventDefault(), navigate('/worlds'))}>
                Worlds
              </a>
              <a href="/settings" onClick={(e) => (e.preventDefault(), navigate('/settings'))}>
                Settings
              </a>
              <button
                className="secondary"
                onClick={async () => {
                  await useSession.getState().logout();
                  navigate('/login');
                }}
              >
                Log out
              </button>
            </>
          ) : null}
        </nav>
      </header>
      <main className="qh-main">{view}</main>
    </div>
  );
}
