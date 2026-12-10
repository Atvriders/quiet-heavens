import { useEffect, useState } from 'react';

const listeners = new Set<(p: string) => void>();

export function navigate(path: string, replace = false): void {
  if (path === location.pathname) return;
  if (replace) history.replaceState({}, '', path);
  else history.pushState({}, '', path);
  for (const l of listeners) l(path);
}

export function useRoute(): [string, (p: string) => void] {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    const sub = (p: string) => setPath(p);
    window.addEventListener('popstate', onPop);
    listeners.add(sub);
    return () => {
      window.removeEventListener('popstate', onPop);
      listeners.delete(sub);
    };
  }, []);
  return [path, (p: string) => navigate(p)];
}
