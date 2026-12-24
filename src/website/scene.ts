/**
 * Draws the first page as one way through a scene. The page is scrolled as any other, which moves the eye. The blocks
 * pass from one formation to the next, and the words stand still. Nobody misses anything without it: then each screen
 * has a picture, and all words, names and numbers are there.
 */
import { Array, Option, Predicate, Record } from "effect";

import { blocksOf, type Form } from "./scene/Formations.ts";
import { type Mark, marksAt } from "./scene/Marks.ts";
import { clamp, laidOn, type Quad, smooth, type Vector } from "./scene/Space.ts";
import { stageFor, viewOf } from "./scene/Stage.ts";
import { arrivedAt, customers, momentAt, rising, stillAt } from "./scene/Way.ts";

const page = document.documentElement;
const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = Math.min(screen.width, screen.height) < 700;

/** In seconds, how long the sign takes to rise. */
const risen = 2.6;
/** The formations in the order in which they come. */
const forms: ReadonlyArray<Form> = [
  "sea",
  "sign",
  "gate",
  "apart",
  "docked",
  "one",
  "both",
  "first",
  "city",
  "roads",
  "end",
];

const screens = Array.fromIterable(document.querySelectorAll<HTMLElement>("main > section"));
const header = document.querySelector<HTMLElement>("header");
const words = Array.map(screens, (screen) => screen.querySelector<HTMLElement>(".say"));
const laid = (mark: Mark) => Array.fromIterable(document.querySelectorAll<HTMLElement>(`[data-mark="${mark}"]`));
const marks: Readonly<Record<Mark, ReadonlyArray<HTMLElement>>> = {
  workbench: laid("workbench"),
  connection: laid("connection"),
  system: laid("system"),
  road: laid("road"),
};
const figures = document.querySelectorAll<HTMLElement>("[data-each]");
const written = new Intl.NumberFormat(page.lang);

/** Where the pointer meets the plane out of which the blocks swell, and how hard. */
const touched = (
  view: DOMMatrix,
  eye: Vector,
  wave: Quad,
  { force, x, y }: { readonly force: number; readonly x: number; readonly y: number },
  width: number,
  height: number,
): Quad => {
  const isUpright = wave[2] === 1;
  if (force < 0.01 || (!isUpright && wave[1] !== 1)) return [0, 0, 0, 0];
  // Through the point in the window to what is furthest away.
  const far = view.inverse().transformPoint({ x: (x / width) * 2 - 1, y: 1 - (y / height) * 2, z: 1, w: 1 });
  const [dx, dy, dz] = [far.x / far.w - eye[0], far.y / far.w - eye[1], far.z / far.w - eye[2]];
  const t = isUpright ? (-2 - eye[2]) / dz : -eye[1] / dy;
  return t > 0 && t < 0.44
    ? [eye[0] + dx * t, eye[1] + dy * t, eye[2] + dz * t, force * (isUpright ? -1 : -0.8)]
    : [0, 0, 0, 0];
};

/** What follows a pointer, and stops when it leaves. */
const watch = (signal: AbortSignal) => {
  const pointer = { x: 0, y: 0, aim: 0, force: 0 };
  page.addEventListener(
    "pointermove",
    ({ clientX, clientY }) => {
      pointer.x = clientX;
      pointer.y = clientY;
      pointer.aim = 1;
    },
    { passive: true, signal },
  );
  page.addEventListener("pointerleave", () => (pointer.aim = 0), { signal });
  return pointer;
};

const begin = (canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) => {
  const blocks = blocksOf(isSmall ? "small" : "large", {
    modules: marks.connection.length,
    speeds: Array.map(marks.road, ({ dataset }) => Number(dataset["speed"])),
  });
  const stage = stageFor(gl, blocks, isSmall ? 1024 : 2048);
  const end = new AbortController();
  const { signal } = end;
  const pointer = watch(signal);

  let tops: ReadonlyArray<number> = [];
  /** Which screen somebody is at, and how far through it. */
  const position = () => {
    const at = Array.reduce(tops, 0, (last, top, index) => (top <= scrollY + 1 ? index : last));
    const screenAt = Math.min(at, screens.length - 1);
    const [top = 0, next = top + 1] = Array.drop(tops, screenAt);
    return { screenAt, through: clamp((scrollY - top) / (next - top)) };
  };
  const goal = () => {
    const { screenAt, through } = position();
    return screenAt + (isCalm ? (stillAt[screenAt] ?? 0) : through);
  };

  let place = 0;
  let seconds = isCalm ? 6 : 0;
  let before: number | undefined;
  let next = 0;
  let density = 1;
  let lost = 0;
  let waiting = forms;

  /** Leaves the page as it is without a scene, at the screen that somebody has come to. */
  const leave = () => {
    const { screenAt } = position();
    end.abort();
    cancelAnimationFrame(next);
    canvas.remove();
    delete page.dataset["scene"];
    delete page.dataset["ground"];
    for (const element of [...words, ...Array.flatten(Record.values(marks))]) element?.removeAttribute("style");
    for (const figure of figures) figure.textContent = written.format(customers * Number(figure.dataset["each"]));
    if (screenAt > 0) screens[screenAt]?.scrollIntoView({ behavior: "instant" });
  };
  if (stage === undefined) {
    leave();
    return;
  }

  /** A slow machine gets fewer pixels first. One that stays slow is better off with the pictures. */
  const spare = (step: number) => {
    // How many seconds were lost against thirty pictures a second, which some machines draw to save power.
    lost = Math.max(lost + step - 1 / 28, 0);
    if (lost < 0.75) return;
    lost = 0;
    if (density > 0.6) density *= 0.82;
    else if (step > 0.1) leave();
  };

  const show = () => {
    const { clientHeight: height, clientWidth: width } = canvas;
    const ratio = width / height;
    const usual = momentAt(place, seconds, ratio);
    if (usual === undefined) return;
    const rise = isCalm ? 1 : Math.min(seconds / risen, 1);
    const moment = rise < 1 && place < 0.7 ? rising(usual, rise) : usual;
    const view = viewOf(moment, ratio);

    const full = Math.min(devicePixelRatio, isSmall ? 2 : 1.75) * density;
    const [across, down] = [Math.round(width * full), Math.round(height * full)];
    if (canvas.width !== across || canvas.height !== down) {
      canvas.width = across;
      canvas.height = down;
    }
    const { wave } = moment.mixing < 0.5 ? moment.from : moment.to;
    stage.draw(moment, view, touched(view, moment.eye, wave, pointer, width, height));

    for (const [index, word] of words.entries()) {
      const comes = index === 0 ? 1 : smooth((place - index + 0.02) / 0.12);
      const goes = index === words.length - 1 ? 1 : smooth((index + 0.88 - place) / 0.1);
      const shown = Math.min(comes, goes);
      if (word === null) continue;
      word.style.opacity = shown.toFixed(3);
      word.style.pointerEvents = shown > 0.5 ? "" : "none";
      word.style.translate = `0 ${((goes - comes) * 24).toFixed(1)}px`;
    }
    const at = marksAt(place, ratio, {
      groups: blocks.groups,
      modules: marks.connection.length,
      pixels: marks.workbench[0]?.offsetWidth ?? 1,
    });
    for (const [mark, elements] of Record.toEntries(marks)) {
      for (const [index, { plane, shown }] of at[mark].entries()) {
        const element = elements[index];
        if (element === undefined) continue;
        const transform = shown > 0.004 ? laidOn(plane, view, width, height) : undefined;
        element.style.opacity = transform === undefined ? "0" : shown.toFixed(3);
        if (transform !== undefined) element.style.transform = transform;
      }
    }
    const arrived = arrivedAt(place);
    for (const figure of figures) {
      const text = written.format(arrived * Number(figure.dataset["each"]));
      if (figure.textContent !== text) figure.textContent = text;
    }
    // What stands above the scene has to be seen on each ground.
    const [red, , blue] = moment.ground;
    page.dataset["ground"] = blue > 0.4 ? "pale" : red > 0.5 ? "red" : "black";
  };

  const frame = (now: number) => {
    next = 0;
    const took = (now - (before ?? now)) / 1000;
    before = now;
    // However long a picture took, nothing jumps.
    const step = Math.min(took, 0.1);
    const wanted = goal();
    if (isCalm) place = wanted;
    else {
      seconds += step;
      place = Math.abs(wanted - place) < 1e-4 ? wanted : place + (wanted - place) * (1 - Math.exp(-step * 7));
      pointer.force += (pointer.aim - pointer.force) * (1 - Math.exp(-step * 4));
      pointer.aim *= Math.exp(-step * 0.5);
      ask();
    }
    show();
    // One in each frame, so that nobody waits for them on the way.
    for (const form of Array.take(waiting, 1)) stage.prepare(form);
    waiting = Array.drop(waiting, 1);
    if (!isCalm) spare(took);
  };
  const ask = () => {
    if (next === 0) next = requestAnimationFrame(frame);
  };

  const sizes = new ResizeObserver(() => {
    // Words that stand still cannot be scrolled to, so there has to be room for all of them.
    const room = canvas.clientHeight - (header?.offsetHeight ?? 0);
    if (Array.some(words, (word) => word !== null && word.offsetHeight > room)) {
      leave();
      return;
    }
    tops = Array.map(screens, (screen) => screen.getBoundingClientRect().top + scrollY);
    const last = screens.at(-1);
    if (last !== undefined) {
      const top = last.getBoundingClientRect().top + scrollY;
      tops = [...tops, top + Math.max(last.offsetHeight - canvas.clientHeight * 0.4, 1)];
    }
    if (seconds === 0) place = goal();
    ask();
  });
  sizes.observe(canvas);
  sizes.observe(document.body);
  signal.addEventListener("abort", () => sizes.disconnect());
  addEventListener("scroll", ask, { passive: true, signal });
  // Nothing is drawn while nobody sees it, which is not slow.
  document.addEventListener("visibilitychange", () => (before = undefined), { signal });
  // Whoever goes from link to link with the keyboard is brought to where the words are.
  page.addEventListener(
    "focusin",
    ({ target }) => {
      if (!(target instanceof HTMLElement) || !target.matches(":focus-visible")) return;
      const index = Array.findFirstIndex(screens, (screen) => screen.contains(target));
      if (Option.isNone(index)) return;
      const [top, after] = Array.drop(tops, index.value);
      if (top !== undefined && after !== undefined) scrollTo(0, top + (after - top) * 0.4);
    },
    { signal },
  );
  canvas.addEventListener("webglcontextlost", leave, { signal });
};

const canvas = document.querySelector<HTMLCanvasElement>("canvas.scene");
const gl = canvas?.getContext("webgl2", {
  alpha: false,
  powerPreference: "high-performance",
  failIfMajorPerformanceCaveat: true,
});

/** Without hardware for it a picture takes a second. Not every browser counts that as a caveat, but they say who draws. */
const isDrawnSlowly = (drawing: WebGL2RenderingContext) => {
  const names = drawing.getExtension("WEBGL_debug_renderer_info");
  const name: unknown = drawing.getParameter(names === null ? drawing.RENDERER : names.UNMASKED_RENDERER_WEBGL);
  return Predicate.isString(name) && /swiftshader|llvmpipe|basic render/iu.test(name);
};

if (canvas !== null && gl !== null && gl !== undefined && !isDrawnSlowly(gl)) {
  page.dataset["scene"] = "live";
  // The words are there before anything is prepared.
  requestAnimationFrame(() => requestAnimationFrame(() => begin(canvas, gl)));
}
