/** Someone with a browser, who notices what is wrong with a page. */
import { AxeBuilder } from "@axe-core/playwright";
import { Array, Effect, pipe, Schedule, String } from "effect";
import { type Browser, type BrowserContext, type BrowserContextOptions, chromium, type Page } from "playwright-core";

export const asked = <A>(ask: () => Promise<A>) => Effect.promise(ask);

export const browsers = Effect.acquireRelease(
  asked(() => chromium.launch()),
  (browser) => asked(() => browser.close()),
);

export const visitor = (browser: Browser, options: BrowserContextOptions) =>
  Effect.acquireRelease(
    asked(() => browser.newContext(options)),
    (context) => asked(() => context.close()),
  );

export const opened = (context: BrowserContext) =>
  Effect.acquireRelease(
    asked(() => context.newPage()),
    (page) => asked(() => page.close()),
  );

/** Strangers are answered with a puzzle first, which the page solves before it asks again. That is nothing wrong. */
const puzzle = 428;
const isPuzzle = String.includes(`status of ${puzzle}`);

/** What a page does wrong from now on. */
export const listenTo = (page: Page): ReadonlyArray<string> => {
  const heard = Array.empty<string>();
  page.on("pageerror", (error) => heard.push(`${error}`));
  page.on("console", (message) => {
    if (Array.contains(["error", "warning"], message.type()) && !isPuzzle(message.text())) heard.push(message.text());
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 400 && status !== puzzle) heard.push(`${status} ${response.request().method()} ${response.url()}`);
  });
  return heard;
};

const narrow = { width: 360, height: 800 };
export const wide = { width: 1280, height: 900 };

/** Axe takes everything in a disabled group for disabled, though a region in it gets the focus all the same. */
const isFocusable = String.includes('tabindex="0"');

/** Notes in the page when it last changed. */
const watchChanges = `window.wsctlChanged = performance.now();
new MutationObserver(() => { window.wsctlChanged = performance.now(); })
  .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });`;

/**
 * Whether the page has stayed as it is for a while, and nothing moves in time but what moves for ever, such as a sign
 * that something is loading. What moves with the scrolling waits for someone to scroll. A dialog begins to fade in only
 * after the page has been idle for a moment.
 */
const isStill = `performance.now() - window.wsctlChanged > 300 && document.getAnimations().every((animation) =>
  animation.playState !== "running" || animation.timeline !== document.timeline
    || animation.effect?.getTiming().iterations === Infinity)`;

/**
 * What can be pressed but does something else, as something else lies over its middle. What is disabled or inert is not
 * meant to do anything, and neither is what lies behind a dialog.
 */
const covered = (page: Page) =>
  asked(() =>
    page.locator("main :is(a[href], button:enabled):not([inert] *)").evaluateAll((all) => {
      const dialog = document.querySelector("[aria-modal=true]");
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      return all.flatMap((control) => {
        const isBehind = dialog !== null && !dialog.contains(control);
        if (isBehind || !control.checkVisibility({ visibilityProperty: true })) return [];
        control.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        // A link may go on in the next line, and then the middle of the whole may be beside it.
        const [box] = control.getClientRects();
        if (box === undefined) return [];
        const there = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return control.contains(there) ? [] : [control.outerHTML];
      });
    }),
  );

/**
 * What keeps people from using a page: what is not accessible, what cannot be pressed, and what does not fit on a small
 * screen. It stays narrow.
 */
export const obstacles = Effect.fn("obstacles")(function* (page: Page) {
  // Axe names a field only by what can be seen of its label, and a dialog that is still opening shows nothing yet.
  yield* asked(() => page.evaluate(watchChanges));
  // A page that never stops changing is looked at as it is after a while.
  yield* asked(() => page.evaluate(isStill)).pipe(
    Effect.repeat({ while: (still) => still !== true, schedule: Schedule.spaced("50 millis"), times: 200 }),
  );
  // What a frame shows is looked at as a page of its own, or is a mail, in which no script runs.
  const { violations } = yield* asked(() => new AxeBuilder({ page }).options({ iframes: false }).analyze());
  // The name of an icon that the font lacks is drawn as a word, which is wider than any icon.
  const words = yield* asked(() =>
    page
      .locator(".md-icon")
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      .evaluateAll((all) => all.flatMap((icon) => (icon.scrollWidth > icon.clientWidth + 1 ? [icon.textContent] : []))),
  );
  const coveredWhenWide = yield* covered(page);
  yield* asked(() => page.setViewportSize(narrow));
  // Charts and the frame of a page take their width from what a script measures once the screen has changed, so only
  // what stays too wide for a while does not fit.
  const overflow = yield* asked(() => page.evaluate("document.documentElement.scrollWidth > window.innerWidth")).pipe(
    Effect.repeat({ while: (isTooWide) => isTooWide === true, schedule: Schedule.spaced("50 millis"), times: 20 }),
  );
  return [
    ...Array.flatMap(violations, ({ help, id, nodes }) =>
      pipe(
        nodes,
        Array.filter(({ html }) => !(id === "scrollable-region-focusable" && isFocusable(html))),
        Array.map(({ html }) => `${help}: ${String.takeLeft(200)(html)}`),
      ),
    ),
    ...Array.map(words, (name) => `has no picture for the icon ${name}`),
    ...Array.map(
      Array.union(coveredWhenWide, yield* covered(page)),
      (html) => `lies below something else: ${String.takeLeft(200)(html)}`,
    ),
    ...(overflow === true ? ["does not fit on a small screen"] : []),
  ];
});
