import type { ReactNode } from 'react';
export function Drawer({ children }: { children: ReactNode }) {
  return <div className="qh-drawer">{children}</div>;
}
/** CSS viewport coordinates shared by the map camera and its labels. */
export function coveredRects(root: ParentNode = document) {
  return [
    ...root.querySelectorAll<HTMLElement>(
      '.qh-world-bar,.qh-dock,.qh-drawer,.qh-inspector,.qh-timebar,.qh-toast,.qh-autopause,.qh-forecast,[data-map-cover]',
    ),
  ]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
}
