/** Someone with a browser, who notices what is wrong with a page. */
import { AxeBuilder } from "@axe-core/playwright";
import { Array, Cause, Effect, MutableRef, pipe, Record, Schedule, String, Struct } from "effect";
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type BrowserType,
  chromium,
  type Locator,
  type Page,
} from "playwright-core";

import { password } from "#demo/Browser";
import type { Realm } from "#domain/Access";

import { proofFor } from "../support/proof.ts";
import { requestsOf, telling } from "./diary.ts";

/** Something that a browser is asked. One that never answers is named with its place, while the test still has time for it. */
export const asked = <A>(ask: () => Promise<A>) => {
  const unanswered = new Cause.TimeoutError("The browser never answered.");
  return Effect.promise(ask).pipe(
    Effect.timeoutOrElse({ duration: "40 seconds", orElse: () => Effect.die(unanswered) }),
  );
};

export const running = (browser: BrowserType) =>
  Effect.acquireRelease(
    asked(() => browser.launch()),
    (started) => asked(() => started.close()),
  );

export const browsers = running(chromium);

export const visitor = (browser: Browser, options: BrowserContextOptions) =>
  Effect.acquireRelease(
    asked(() => browser.newContext(options)),
    (context) => asked(() => context.close()),
  );

/**
 * Has a page be left only once it is calm: its scripts have begun, and nothing was on its way to it for as long as
 * Playwright waits, too, before it calls the network idle. What a page asks for once its leaving has begun, WebKit refuses
 * and calls an error of the page. One that never becomes calm ends its test, which then tells what it still waited for.
 */
const staying = (page: Page, requests: ReturnType<typeof requestsOf>): Page => {
  const isCalm = Effect.sync(() => {
    const { last, open } = MutableRef.get(requests);
    return Array.isReadonlyArrayEmpty(open) && performance.now() - last > 500;
  });
  // The notice goes once the scripts of a page have taken it over. One that is on its way to another page has no answer.
  const isTaken = asked(() => page.evaluate(`document.querySelector("#early") === null`)).pipe(
    Effect.catchCause(() => Effect.succeed(false)),
  );
  const restless = new Cause.TimeoutError("The page never became calm.");
  const calm = Effect.zipWith(isTaken, isCalm, (taken, quiet) => taken === true && quiet).pipe(
    Effect.repeat({ until: (is) => is, schedule: Schedule.spaced("50 millis") }),
    Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => Effect.die(restless) }),
  );
  const patiently =
    <Args extends ReadonlyArray<unknown>, A>(leave: (...args: Args) => Promise<A>) =>
    (...args: Args) =>
      Effect.runPromise(
        Effect.andThen(
          calm,
          asked(() => leave(...args)),
        ),
      );
  page.goto = patiently(page.goto.bind(page));
  page.reload = patiently(page.reload.bind(page));
  page.goBack = patiently(page.goBack.bind(page));
  page.goForward = patiently(page.goForward.bind(page));
  return page;
};

/**
 * A page of somebody, which closes once nobody looks at it any more. Nobody waits for that: a browser that is asked to
 * close a page in the moment in which it shows another document may never answer, and then the page goes with its visitor.
 */
export const opened = Effect.fnUntraced(function* (context: BrowserContext) {
  const page = yield* Effect.acquireRelease(
    asked(() => context.newPage()),
    (own) => Effect.sync(() => void own.close()),
  );
  const requests = requestsOf(page);
  yield* telling(page, requests);
  return staying(page, requests);
});

/** Signs in as the page does, which solves the puzzle that it is answered with first. */
export const signIn = (context: BrowserContext, url: string, realm: Realm, email: string) => {
  const post = (headers: Readonly<Record<string, string>>) =>
    asked(() =>
      context.request.post(`${url}/api/sessions/${realm}`, {
        headers: { "sec-fetch-site": "same-origin", ...headers },
        data: { email, password },
      }),
    );
  return Effect.filterOrFail(
    Effect.gen(function* () {
      const first = yield* post({});
      if (first.status() !== 428) return first;
      const puzzle = new Response(yield* asked(() => first.text()), { status: 428 });
      return yield* post(yield* proofFor(puzzle));
    }),
    (response) => response.ok(),
    (response) => new Cause.IllegalArgumentError(`Nobody signed in: ${response.status()}`),
  );
};

/** Strangers are answered with a puzzle first, which the page solves before it asks again. That is nothing wrong. */
const puzzle = 428;
const isPuzzle = String.includes(`status of ${puzzle}`);

/** Firefox forgets a site after a while on which nobody clicks, as a test that only goes from address to address. */
const isForgetful = String.includes("classified as a bounce tracker");

/**
 * The records under an address that a page asks for from now on, whether it waits for the answers or not. A page that
 * asks for what is gone is told so only if it is still there then, so that what it asks says more than what it hears.
 */
export const questionsFor = (page: Page, path: string): ReadonlyArray<string> => {
  const questions = Array.empty<string>();
  page.on("request", (request) => {
    if (request.method() === "GET" && String.includes(`/api${path}/`)(request.url())) questions.push(request.url());
  });
  return questions;
};

/** The address of one record in the API, which ends with its ID. */
const isRecord = /\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;

/** What a page does wrong from now on. */
export const listenTo = (page: Page): ReadonlyArray<string> => {
  const heard = Array.empty<string>();
  const gone = Array.empty<string>();
  page.on("pageerror", (error) => heard.push(`${error}`));
  page.on("console", (message) => {
    const text = message.text();
    const isWrong = Array.contains(["error", "warning"], message.type()) && !isPuzzle(text) && !isForgetful(text);
    if (isWrong) heard.push(text);
  });
  page.on("response", (response) => {
    const status = response.status();
    const method = response.request().method();
    if (status >= 400 && status !== puzzle) heard.push(`${status} ${method} ${response.url()}`);
    if (method === "DELETE" && response.ok() && isRecord.test(response.url())) gone.push(response.url());
  });
  page.on("request", (request) => {
    const url = request.url();
    if (request.method() === "GET" && Array.contains(gone, url)) heard.push(`asked for ${url}, which it has removed`);
  });
  // The browser asks whether to leave a page with something unsaved. If nobody listens, it is told to go on, unnoticed.
  page.on("dialog", (dialog) => {
    heard.push(`${dialog.type()} ${page.url()}`);
    void dialog.accept();
  });
  return heard;
};

export const narrow = { width: 360, height: 800 };
export const wide = { width: 1280, height: 900 };

/** What can be chosen in the menu that is open, by its name. */
export const entryIn = (page: Page, name: string) =>
  page.locator(".menu-body:popover-open .menu-entry").filter({ hasText: name });

/** Whether somebody sees the whole of something without scrolling. */
export const isInSight = (page: Page, part: Locator) =>
  Effect.map(
    asked(() => part.boundingBox()),
    (box) => box !== null && box.y >= 0 && box.y + box.height <= (page.viewportSize()?.height ?? 0),
  );

/** Axe takes everything in a disabled group for disabled, though a region in it gets the focus all the same. */
const isFocusable = String.includes('tabindex="0"');

/** Notes in the page when it last changed. */
const watchChanges = `window.wsctlChanged = performance.now();
new MutationObserver(() => { window.wsctlChanged = performance.now(); })
  .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });`;

/**
 * When the page last changed, if it has stayed as it is for a while and nothing moves in time but what moves for ever,
 * such as a sign that something is loading. What moves with the scrolling waits for someone to scroll. A dialog begins
 * to fade in only after the page has been idle for a moment.
 */
const stillSince = `performance.now() - window.wsctlChanged > 300 && document.getAnimations().every((animation) =>
  animation.playState !== "running" || animation.timeline !== document.timeline
    || animation.effect?.getTiming().iterations === Infinity) ? window.wsctlChanged : null`;

/** Waits until the page is still, and says since when. One that never is has nothing to say after a while. */
export const settled = Effect.fnUntraced(function* (page: Page) {
  yield* asked(() => page.evaluate(watchChanges));
  return yield* asked(() => page.evaluate(stillSince)).pipe(
    Effect.repeat({ while: (since) => since === null, schedule: Schedule.spaced("50 millis"), times: 200 }),
  );
});

/**
 * What someone sees who looks at the page for longer than a moment. What is told in passing may begin to leave
 * meanwhile, and is half gone then, so they look again if anything has changed.
 */
const inStillness = <A>(page: Page, look: () => Promise<A>) =>
  Effect.gen(function* () {
    const since = yield* settled(page);
    const seen = yield* asked(look);
    const changed = yield* asked(() => page.evaluate("window.wsctlChanged"));
    return { seen, isBlurred: since !== null && since !== changed };
  }).pipe(Effect.repeat({ while: ({ isBlurred }) => isBlurred, times: 5 }), Effect.map(Struct.get("seen")));

/** These are meant to be moved sideways: figures to compare, code, a line of views or of days, and heads of columns. */
const moved = ".scroll:has(> :is(.list-fixed, .prices)), .scroll-moved, pre, .views, .flow, .records thead tr";

/**
 * What was typed or chosen may be longer than its field. What is cut on purpose says all of it when it is pointed at. The
 * symbol beside a form for signing in is larger than its side.
 */
const partial = "input, select, textarea, .cut[title], .entrance-side";

/** What people see only a part of. */
const cuts = Effect.fnUntraced(function* (page: Page) {
  const cut = yield* asked(() =>
    page.locator(`body *:not(${partial}, ${moved})`).evaluateAll((all) =>
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      all.flatMap((element) =>
        element instanceof HTMLElement &&
        // What is there for screen readers alone is a point wide.
        element.clientWidth > 1 &&
        element.scrollWidth > element.clientWidth + 1 &&
        getComputedStyle(element).overflowX !== "visible" &&
        element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
          ? [element.innerText]
          : [],
      ),
    ),
  );
  const { width } = page.viewportSize() ?? wide;
  return pipe(
    cut,
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.map((text) => `cuts off at a width of ${width}: ${String.takeLeft(60)(text)}`),
  );
});

/** The words of buttons that go on in another line. Chinese and Japanese may do that after nearly every letter. */
export const brokenWords = (page: Page) =>
  asked(() =>
    page.locator(".button:visible").evaluateAll((buttons) =>
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      buttons.flatMap((button) => {
        const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        const broken: Array<string> = [];
        for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
          // oxlint-disable-next-line effecttsgo/prefer-effect-string -- Nor this.
          for (const { 0: word, index } of (text.textContent ?? "").matchAll(/[\p{Script=Latin}\d]+/gu)) {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            if (range.getClientRects().length > 1) broken.push(word);
          }
        }
        return broken;
      }),
    ),
  );

/** What people cannot read as it is meant at the width that a page has now. */
const unreadable = Effect.fnUntraced(function* (page: Page) {
  const { width } = page.viewportSize() ?? wide;
  const broken = Array.map(
    yield* brokenWords(page),
    (word) => `breaks a word of a button at a width of ${width}: ${word}`,
  );
  return [...(yield* cuts(page)), ...broken];
});

/** What is cut off or broken on a small screen, where `obstacles` leaves a page, and on a wide one. */
export const cutOff = Effect.fn("cutOff")(function* (page: Page) {
  const narrowly = yield* unreadable(page);
  yield* asked(() => page.setViewportSize(wide));
  yield* settled(page);
  return [...narrowly, ...(yield* unreadable(page))];
});

/** Has the browser of a page keep passkeys, as a laptop does whose owner has just shown a finger. */
export const giveDevice = Effect.fnUntraced(function* (page: Page) {
  const devices = yield* asked(() => page.context().newCDPSession(page));
  yield* asked(() => devices.send("WebAuthn.enable"));
  yield* asked(() =>
    devices.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    }),
  );
});

/** What can be typed into. Nothing that is ticked is ever blank. */
const typed =
  ":is(input, textarea):not([type=hidden], [type=file], [type=checkbox], [type=radio], [aria-hidden=true], :disabled)";

/** Empties every form of a page as far as it can be, and sends it. */
const empty = `(async () => {
  const settled = () => new Promise((done) => { setTimeout(done, 20); });
  for (const form of document.querySelectorAll("form:not([method=get])")) {
    const seen = new Set();
    const next = () => [...form.querySelectorAll("${typed}:not([role=combobox])")]
      .find((field) => !seen.has(field) && field.value !== "" && field.checkVisibility());
    for (let field = next(); field !== undefined; field = next()) {
      seen.add(field);
      field.value = "";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await settled();
    }
    form.querySelector("button[type=submit]:not(:disabled)")?.click();
    await settled();
  }
})()`;

const sendable = "form:not([method=get]):has(button):not(:has(button[type=submit][aria-disabled=true]))";

/** Fields that do not tell the truth about whether they may be blank. Each that may says so, and no other. */
export const untrueFields = Effect.fn("untrueFields")(function* (page: Page) {
  // Nothing reaches the server, which has other work.
  yield* asked(() =>
    page.route("**", (route) => (route.request().method() === "GET" ? route.fallback() : route.abort())),
  );
  yield* asked(() => page.evaluate(empty));
  yield* settled(page);
  const found = yield* asked(() =>
    // What takes one word at a time has no button, and leaves nothing blank. What cannot be sent complains about nothing.
    page.locator(`${sendable} :is(${typed}, select:enabled)`).evaluateAll((all) =>
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      all.map((field) => {
        const isField =
          field instanceof HTMLInputElement ||
          field instanceof HTMLTextAreaElement ||
          field instanceof HTMLSelectElement;
        // What stands in a table of a group is called by the heading of the group.
        const heading = field.closest("fieldset")?.querySelector(":scope > legend") ?? null;
        const label = (isField ? field.labels?.[0] : undefined) ?? heading;
        return {
          isSeen: field.checkVisibility(),
          isRefused: field.getAttribute("aria-invalid") === "true",
          content: isField ? field.value : "",
          isOptional: (label?.querySelector(".field-optional") ?? null) !== null,
          label: field.ariaLabel ?? label?.textContent ?? "",
        };
      }),
    ),
  );
  return pipe(
    found,
    Array.filter(
      ({ content, isOptional, isRefused, isSeen }) =>
        isSeen && String.isEmpty(String.trim(content)) && isOptional === isRefused,
    ),
    Array.map(({ isRefused, label }) =>
      isRefused ? `may not be blank, and says it may: ${label}` : `may be blank, and does not say so: ${label}`,
    ),
  );
});

/** The sizes in which text is set, in pixels. */
const sizes = [12, 14, 16, 20, 24, 32, 48, 64, 128];
/** Regular and bold. */
const weights = ["400", "700"];

/** What lies in front of a page and looks as the place in which it was opened, such as the end of a row, and not as anywhere. */
const swayed = (page: Page) =>
  asked(() =>
    page.locator("dialog, [popover]").evaluateAll((all) =>
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      all.flatMap((front) => {
        const { textAlign, whiteSpace } = getComputedStyle(front);
        const closing = front.querySelector(":scope.front > .icon-button");
        const isPlaced = closing === null || getComputedStyle(closing).position === "absolute";
        return textAlign === "start" && whiteSpace === "normal" && isPlaced
          ? []
          : [`looks as where it was opened: ${front.ariaLabel ?? front.id}`];
      }),
    ),
  );

/**
 * What does not keep to the design of all pages: text of another size or weight, and more than one button that stands
 * out, or one that is not the first of its row. A form in front of a page has one of its own.
 */
export const strays = Effect.fn("strays")(function* (page: Page) {
  const texts = yield* asked(() =>
    page.locator("body :not(script, style, noscript, iframe, option)").evaluateAll((all) => {
      const found: Array<{ readonly text: string; readonly size: string; readonly weight: string }> = [];
      for (const element of all) {
        if (!element.checkVisibility()) continue;
        const { fontSize: size, fontWeight: weight } = getComputedStyle(element);
        for (const node of element.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) found.push({ text: node.textContent ?? "", size, weight });
        }
      }
      return found;
    }),
  );
  const buttons = yield* asked(() =>
    page.locator(".button-main").evaluateAll((all) => {
      const places: Array<Element> = [];
      const found: Array<{ readonly text: string; readonly place: number; readonly isFirst: boolean }> = [];
      for (const button of all) {
        if (!button.checkVisibility({ visibilityProperty: true })) continue;
        // In a picture of a page nothing can be pressed.
        if (button.closest("[inert]") !== null) continue;
        const place = button.closest("dialog, [popover]") ?? document.body;
        // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
        if (!places.includes(place)) places.push(place);
        const isFirst = button.previousElementSibling?.matches(".button") !== true;
        // oxlint-disable-next-line effecttsgo/prefer-effect-array -- As above.
        found.push({ text: button.textContent ?? "", place: places.indexOf(place), isFirst });
      }
      return found;
    }),
  );
  return [
    ...Array.dedupe(yield* swayed(page)),
    ...pipe(
      texts,
      Array.filter(
        ({ size, text, weight }) =>
          String.isNonEmpty(String.trim(text)) &&
          !(Array.contains(sizes, Number.parseFloat(size)) && Array.contains(weights, weight)),
      ),
      Array.map(({ size, text, weight }) => `is set in ${size} and ${weight}: ${String.takeLeft(60)(text)}`),
      Array.dedupe,
    ),
    ...pipe(
      buttons,
      Array.filter(({ isFirst }) => !isFirst),
      Array.map(({ text }) => `has a button that stands out behind others: ${text}`),
    ),
    ...pipe(
      Array.groupBy(buttons, ({ place }) => `${place}`),
      Record.values,
      Array.filter((beside) => beside.length > 1),
      Array.map(
        (beside) => `has several buttons that stand out: ${Array.join(Array.map(beside, Struct.get("text")), ", ")}`,
      ),
    ),
  ];
});

/**
 * What can be pressed but does something else, as something else lies over its middle. What is disabled or inert is not
 * meant to do anything, and neither is what lies behind a dialog. A dialog moves in anew when the screen gets small.
 */
const covered = (page: Page) =>
  inStillness(page, () =>
    page.locator("main :is(a[href], button:enabled):not([aria-disabled=true], [inert] *)").evaluateAll((all) => {
      const dialog = document.querySelector("dialog:modal");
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

/** The first of what reaches beyond the edge of the window. */
const beyond = (page: Page) =>
  asked(() =>
    page.locator("body *").evaluateAll((all) => {
      const { clientWidth } = document.documentElement;
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      const found = all.find(
        (element) => element.checkVisibility() && element.getBoundingClientRect().right > clientWidth,
      );
      return found?.outerHTML ?? "";
    }),
  );

/** The program that shows a mail has the landmarks and the heading around it. */
const ofPrograms = {
  "landmark-one-main": { enabled: false },
  "page-has-heading-one": { enabled: false },
  region: { enabled: false },
};

/**
 * What keeps people from using a page, or from reading a mail: what is not accessible, what cannot be pressed, and what
 * does not fit on a small screen. It stays narrow.
 */
export const obstacles = Effect.fn("obstacles")(function* (page: Page, kind: "mail" | "page" = "page") {
  // What a frame shows is looked at as a page of its own, or is a mail, in which no script runs.
  const rules = kind === "mail" ? ofPrograms : {};
  // Axe names a field only by what can be seen of its label, and a dialog that is still opening shows nothing yet.
  const { violations } = yield* inStillness(page, () =>
    new AxeBuilder({ page }).options({ iframes: false, rules }).analyze(),
  );
  const coveredWhenWide = yield* covered(page);
  yield* asked(() => page.setViewportSize(narrow));
  const overflow = yield* asked(() => page.evaluate("document.documentElement.scrollWidth > window.innerWidth"));
  return [
    ...Array.flatMap(violations, ({ help, id, nodes }) =>
      pipe(
        nodes,
        Array.filter(({ html }) => !(id === "scrollable-region-focusable" && isFocusable(html))),
        Array.map(({ html }) => `${help}: ${String.takeLeft(200)(html)}`),
      ),
    ),
    ...Array.map(
      Array.union(coveredWhenWide, yield* covered(page)),
      (html) => `lies below something else: ${String.takeLeft(200)(html)}`,
    ),
    ...(overflow === true ? [`does not fit on a small screen: ${String.takeLeft(200)(yield* beyond(page))}`] : []),
  ];
});
