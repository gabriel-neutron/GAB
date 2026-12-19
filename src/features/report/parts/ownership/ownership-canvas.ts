import { GLYPH, type MapModel, type MapView } from './ownership-map-model';

/** The colour of each circle: report tokens, read at each draw so that the theme applies. The
 * first circle is the State, in the report's signal colour. */
const CIRCLE_TOKENS = [
  '--signal',
  '--entity-vessel',
  '--entity-company',
  '--entity-legal-act',
  '--entity-bank',
  '--entity-facility',
  '--entity-person',
  '--entity-state-body',
] as const;

export interface MapCanvas {
  /** Draws the map again, with this entity selected. */
  readonly draw: (selected: number | undefined) => void;
  readonly zoom: (factor: number) => void;
  /** Fits the shown entities in the frame. */
  readonly fit: () => void;
  readonly centre: (at: number) => void;
  readonly dispose: () => void;
}

interface Camera {
  k: number;
  x: number;
  y: number;
}

/** A pointer that moves less than this is a click or a tap, not a drag. */
const TAP = 6;

/** Draws the ownership map on a 2D canvas. A mouse or a pen drags the map; on a touch screen one
 * finger scrolls the page and two fingers move and zoom the map. The wheel zooms only with Ctrl or Cmd,
 * so that it still scrolls the report. */
export const mountMapCanvas = (
  canvas: HTMLCanvasElement,
  model: MapModel,
  view: MapView,
  onPick: (at: number | undefined) => void,
  onHover: (at: number | undefined, x: number, y: number) => void,
): MapCanvas => {
  const context = canvas.getContext('2d');
  // Made at the mount: the site prerender loads this file in Node, which has no Path2D.
  const PATHS = Object.fromEntries(
    Object.entries(GLYPH).map(([kind, path]) => [kind, new Path2D(path)]),
  ) as Record<keyof typeof GLYPH, Path2D>;
  if (context === null) throw new Error('The browser gives no 2D canvas.');
  const camera: Camera = { k: 1, x: 0, y: 0 };
  let selected: number | undefined;
  /** The scale that fits the map: the marks grow from it when the map zooms in. */
  let base = 1;
  let width = 0;
  let height = 0;
  const X = (at: number) => (model.nodes[at]?.x ?? 0) * camera.k + camera.x;
  const Y = (at: number) => (model.nodes[at]?.y ?? 0) * camera.k + camera.y;
  /** The radius of a mark on the screen. It grows a little when the map zooms in, and it is smaller
   * on a narrow screen, so that the first view does not cover itself. */
  const radius = (at: number) =>
    view.size(at) *
    (width < 640 ? 4.5 : 7) *
    Math.min(1.5, Math.max(0.8, Math.sqrt(camera.k / base)));

  const draw = () => {
    const css = getComputedStyle(canvas);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const ink = token('--foreground');
    const ground = token('--background');
    const signal = token('--signal');
    const grey = token('--muted-foreground');
    const tint = (at: number) => {
      const circle = model.nodes[at]?.circle ?? -1;
      const name = CIRCLE_TOKENS[circle];
      return name === undefined ? grey : token(name);
    };
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const near =
      selected === undefined ? undefined : new Set([selected, ...view.neighbours(selected)]);

    for (const link of model.links) {
      if (!view.shown.has(link.from) || !view.shown.has(link.to)) continue;
      const hot = selected !== undefined && (link.from === selected || link.to === selected);
      context.globalAlpha = selected === undefined ? 0.3 : hot ? 0.85 : 0.08;
      context.strokeStyle = hot ? signal : ink;
      context.lineWidth = hot ? 1.5 : 0.8;
      context.setLineDash(link.type === 'owns' ? [] : [3, 3]);
      context.beginPath();
      context.moveTo(X(link.from), Y(link.from));
      context.lineTo(X(link.to), Y(link.to));
      context.stroke();
    }
    context.setLineDash([]);

    for (const at of view.shown) {
      const node = model.nodes[at];
      if (node === undefined) continue;
      const scale = radius(at) / 7;
      const colour = tint(at);
      context.save();
      context.translate(X(at), Y(at));
      context.scale(scale, scale);
      // A pale mark is on no sanctions list. The hub stays solid, or its star cannot be read.
      context.globalAlpha =
        (near !== undefined && !near.has(at) ? 0.2 : 1) * (node.listed || at === 0 ? 1 : 0.45);
      if (node.kind === 'company') {
        context.fillStyle = node.listed ? colour : ground;
        context.fill(PATHS.company);
        context.strokeStyle = colour;
        context.lineWidth = 1.4 / scale;
        context.stroke(PATHS.company);
      } else {
        context.fillStyle = colour;
        context.fill(PATHS[node.kind]);
      }
      context.restore();
      if (at === selected) {
        context.globalAlpha = 1;
        context.strokeStyle = signal;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(X(at), Y(at), radius(at) + 5, 0, Math.PI * 2);
        context.stroke();
      }
    }

    // The names, with a halo of the ground; a name that would cover another is left out.
    context.globalAlpha = 1;
    context.lineJoin = 'round';
    const boxes: [number, number, number, number][] = [];
    for (const at of view.names(selected)) {
      const node = model.nodes[at];
      if (node === undefined) continue;
      const strong = at === 0 || at === selected;
      context.font = `${strong ? 600 : 500} ${strong ? 14 : 12}px "Geist Mono", ui-monospace, monospace`;
      const text = node.label.length > 32 ? `${node.label.slice(0, 31)}…` : node.label;
      const w = context.measureText(text).width;
      const x = Math.min(X(at) + radius(at) + 5, width - w - 4);
      const y = Y(at) + 4;
      if (
        boxes.some(
          ([bx, by, bw, bh]) => x < bx + bw && bx < x + w && y - 11 < by + bh && by < y + 3,
        )
      )
        continue;
      boxes.push([x, y - 11, w, 14]);
      context.lineWidth = 3;
      context.strokeStyle = ground;
      context.strokeText(text, x, y);
      context.fillStyle = ink;
      context.fillText(text, x, y);
    }
  };

  const fit = () => {
    const shown = [...view.shown].map((at) => model.nodes[at]).filter((node) => node !== undefined);
    if (shown.length === 0 || width === 0) return;
    const xs = shown.map((node) => node.x);
    const ys = shown.map((node) => node.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Room for the names at the right, and for the large marks at each edge. A narrow screen has no
    // room to give, and a name moves left to stay in the frame.
    const names = width < 640 ? 0 : 120;
    const k = Math.min(
      (width - names - 30) / Math.max(1, x1 - x0),
      (height - 40) / Math.max(1, y1 - y0),
    );
    base = k;
    camera.k = k;
    camera.x = (width - names) / 2 - ((x0 + x1) / 2) * k;
    camera.y = height / 2 - ((y0 + y1) / 2) * k;
    draw();
  };

  const zoomAt = (factor: number, px: number, py: number) => {
    const k = Math.min(base * 12, Math.max(base * 0.5, camera.k * factor));
    camera.x = px - ((px - camera.x) * k) / camera.k;
    camera.y = py - ((py - camera.y) * k) / camera.k;
    camera.k = k;
    draw();
  };

  const hit = (px: number, py: number) => {
    let best: number | undefined;
    let distance = Infinity;
    for (const at of view.shown) {
      const d = Math.hypot(X(at) - px, Y(at) - py) - radius(at);
      if (d < 8 && d < distance) {
        distance = d;
        best = at;
      }
    }
    return best;
  };

  const size = () => {
    const box = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    // A new width (the first size, a rotation, a new layout) fits the map again; a new height
    // alone (the address bar of a phone) keeps the camera.
    const refit = Math.abs(box.width - width) > 1;
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    if (refit) fit();
    else draw();
  };

  const pointers = new Map<number, { x: number; y: number }>();
  let downAt: { x: number; y: number } | undefined;
  let moved = false;
  const local = (event: PointerEvent | WheelEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const down = (event: PointerEvent) => {
    const point = local(event);
    pointers.set(event.pointerId, point);
    if (pointers.size === 1) {
      downAt = point;
      moved = false;
    }
    // Two fingers are a gesture on the map, never a tap.
    if (pointers.size === 2) moved = true;
    onHover(undefined, 0, 0);
    if (event.pointerType !== 'touch' || pointers.size === 2)
      canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    const point = local(event);
    const was = pointers.get(event.pointerId);
    if (was === undefined) {
      if (event.pointerType !== 'touch') {
        const at = hit(point.x, point.y);
        canvas.style.cursor = at === undefined ? 'grab' : 'pointer';
        onHover(at, event.clientX, event.clientY);
      }
      return;
    }
    if (downAt !== undefined && Math.hypot(point.x - downAt.x, point.y - downAt.y) > TAP)
      moved = true;
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (other !== undefined) {
        const before = Math.hypot(was.x - other.x, was.y - other.y);
        const after = Math.hypot(point.x - other.x, point.y - other.y);
        camera.x += (point.x - was.x) / 2;
        camera.y += (point.y - was.y) / 2;
        if (before > 0) zoomAt(after / before, (point.x + other.x) / 2, (point.y + other.y) / 2);
      }
    } else if (event.pointerType !== 'touch') {
      camera.x += point.x - was.x;
      camera.y += point.y - was.y;
      draw();
    }
    pointers.set(event.pointerId, point);
  };
  const up = (event: PointerEvent) => {
    const single = pointers.size === 1;
    pointers.delete(event.pointerId);
    if (single && !moved) {
      const point = local(event);
      onPick(hit(point.x, point.y));
    }
    if (pointers.size === 0) downAt = undefined;
  };
  const cancel = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    downAt = undefined;
  };
  const leave = () => {
    onHover(undefined, 0, 0);
  };
  // The canvas lets the page scroll with one finger. With two fingers the page must not scroll, or
  // the browser cancels the pointers in the middle of the gesture.
  const touch = (event: TouchEvent) => {
    if (event.touches.length > 1) event.preventDefault();
  };
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const point = local(event);
    zoomAt(Math.exp(-event.deltaY / 300), point.x, point.y);
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('touchmove', touch, { passive: false });
  const resize = new ResizeObserver(size);
  resize.observe(canvas);
  // The theme is a class on the document element: draw again when it changes.
  const theme = new MutationObserver(() => {
    draw();
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  return {
    draw: (at) => {
      selected = at;
      draw();
    },
    zoom: (factor) => {
      zoomAt(factor, width / 2, height / 2);
    },
    fit,
    centre: (at) => {
      const node = model.nodes[at];
      if (node === undefined) return;
      camera.k = Math.max(camera.k, base * 1.6);
      camera.x = width / 2 - node.x * camera.k;
      camera.y = height / 2 - node.y * camera.k;
      draw();
    },
    dispose: () => {
      resize.disconnect();
      theme.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('touchmove', touch);
    },
  };
};
