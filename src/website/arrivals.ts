/**
 * Lets ten thousand customers arrive on the first page, and counts them below while the licence fee stays where it is.
 * Nobody misses anything without it: a picture of the field lies behind the canvas, and the figures are those of the end.
 */
import { all, field } from "./Field.ts";

/** In seconds, how long it takes until all of them are there. */
const taken = 9;
/** The moment at which it stands still for whoever wants no motion. */
const still = 13;

const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const begin = (canvas: HTMLCanvasElement) => {
  const gl = canvas.getContext("webgl2", { alpha: false });
  const draw = gl === null ? undefined : field(gl);
  if (draw === undefined) {
    canvas.remove();
    return undefined;
  }
  const figures = document.querySelectorAll<HTMLElement>("[data-each]");
  const written = new Intl.NumberFormat(document.documentElement.lang);
  let seconds = isCalm ? still : 0;
  let before: number | undefined;
  let next = 0;

  /** Slowly at first, when each one counts. */
  const arrived = () => Math.round(all ** (1 - (1 - Math.min(seconds / taken, 1)) ** 1.6));
  const count = () => {
    for (const figure of figures) {
      const text = written.format(arrived() * Number(figure.dataset["each"]));
      if (figure.textContent !== text) figure.textContent = text;
    }
  };
  const show = () => {
    draw(arrived(), seconds);
    count();
  };
  const go = (now: number) => {
    // Whoever was in another window for a while goes on from where they left.
    seconds += Math.min((now - (before ?? now)) / 1000, 0.1);
    before = now;
    show();
    next = requestAnimationFrame(go);
  };
  const rest = () => {
    cancelAnimationFrame(next);
    before = undefined;
  };

  new ResizeObserver(() => {
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * density);
    canvas.height = Math.round(canvas.clientHeight * density);
    show();
  }).observe(canvas);
  // A machine can take back what it draws with. Then the picture is there, and everyone has arrived.
  canvas.addEventListener("webglcontextlost", () => {
    rest();
    seconds = still;
    count();
    canvas.remove();
  });
  return (isSeen: boolean) => {
    rest();
    if (isSeen && !isCalm) next = requestAnimationFrame(go);
  };
};

const canvas = document.querySelector<HTMLCanvasElement>("canvas.field");

if (canvas !== null) {
  let turn: ReturnType<typeof begin>;
  // Nothing is drawn, nor even prepared, before somebody sees it.
  new IntersectionObserver((entries) => {
    const isSeen = entries.at(-1)?.isIntersecting === true;
    if (isSeen) turn ??= begin(canvas);
    turn?.(isSeen);
  }).observe(canvas);
}
