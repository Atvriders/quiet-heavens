import { useLayoutEffect, useRef } from 'react';
import type { PinView } from '@qh/contracts';
import { PIN_COLOR, PIN_GLYPH, pinAnchor, pinStyle, pinTitle } from '../render/pins.js';
import type { Stage } from '../render/Stage.js';

/** Project the labels after the camera moves, without rendering the whole page every frame. */
export function MapPins({ pins, stage }: { pins: PinView[]; stage: Stage }) {
  const labels = useRef<Array<HTMLSpanElement | null>>([]);
  useLayoutEffect(() => {
    if (!pins.length) return;
    let left: number, top: number, zoom: number;
    let sites: Stage['buildings'];
    function project() {
      sites = stage.buildings;
      pins.forEach((pin, i) => {
        const el = labels.current[i];
        if (!el) return;
        const { x, y, great } = pinAnchor(pin, sites);
        const pos = stage.screenFor(x + 0.5, y + 0.5);
        el.hidden = !pos;
        if (!pos) return;
        const style = pinStyle(pin, pos, stage.zoom, great);
        el.style.translate = style.left + 'px ' + style.top + 'px';
      });
    }
    project();
    stage.onMapFrame = (x, y, scale) => {
      if (sites === stage.buildings && left === x && top === y && zoom === scale) return;
      left = x;
      top = y;
      zoom = scale;
      project();
    };
    return () => {
      stage.onMapFrame = undefined;
    };
  }, [pins, stage]);

  return pins.map((pin, i) => (
    <span
      key={pin.kind + '-' + pin.id}
      ref={(el) => {
        labels.current[i] = el;
      }}
      className="qh-map-pin"
      data-testid="map-pin"
      data-pin-kind={pin.kind}
      style={{ left: 0, top: 0, color: PIN_COLOR[pin.kind] }}
      title={pinTitle(pin)}
    >
      <span aria-hidden="true">{PIN_GLYPH[pin.kind]}</span> {pin.label}
    </span>
  ));
}
