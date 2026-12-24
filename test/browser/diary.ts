/** What a page did and how it is, for whoever has to find out why a test failed that runs once in a hundred times. */
import { Array, Effect, Exit, MutableRef, Option, String } from "effect";
import type { CDPSession, Page, Request } from "playwright-core";

interface Requests {
  readonly open: ReadonlyArray<Request>;
  /** The document that is asked for and not there yet. */
  readonly next: Option.Option<Request>;
  /** When something last began or ended. */
  readonly last: number;
}

/**
 * What is on its way to a page. What a document has asked for goes with it, and so does what was still to come of itself:
 * browsers do not always tell the end of that, as Chromium does not where a document asks for itself again.
 */
export const requestsOf = (page: Page): MutableRef.MutableRef<Requests> => {
  const requests = MutableRef.make<Requests>({ open: [], next: Option.none(), last: Number.NEGATIVE_INFINITY });
  const isDocument = (request: Request) => request.isNavigationRequest() && request.frame() === page.mainFrame();
  page.on("request", (request) =>
    MutableRef.update(requests, ({ next, open }) => ({
      open: [...open, request],
      next: isDocument(request) ? Option.some(request) : next,
      last: performance.now(),
    })),
  );
  const ending = (request: Request) =>
    MutableRef.update(requests, ({ next, open }) => ({
      open: Array.filter(open, (one) => one !== request),
      next: Option.filter(next, (one) => one !== request),
      last: performance.now(),
    }));
  page.on("requestfinished", ending);
  page.on("requestfailed", ending);
  page.on("framenavigated", (frame) => {
    const { last, next } = MutableRef.get(requests);
    // Without a document that was asked for, the page only shows another address.
    if (frame !== page.mainFrame() || Option.isNone(next)) return;
    MutableRef.set(requests, { open: [next.value], next: Option.none(), last });
  });
  return requests;
};

/** So much is told of a page: the last that it did, the first that it shows, and what stands where its script is. */
const most = { deeds: 40, text: 800, calls: 12, code: 80 };

/** What a page answers, or nothing if it does not in a while, as when one of its scripts never ends. */
const answered = <A>(ask: () => Promise<A>) =>
  Effect.promise(ask).pipe(Effect.timeout("3 seconds"), Effect.exit, Effect.map(Exit.getSuccess));

/** A page that is busy for ever answers only a debugger that was there before, and only Chromium lets us have one. */
const debuggerOf = Effect.fnUntraced(function* (page: Page) {
  const context = page.context();
  if (context.browser()?.browserType().name() !== "chromium") return Option.none();
  const session = yield* Effect.promise(() => context.newCDPSession(page));
  // A page that may run no scripts refuses, and none can keep it from answering.
  return Option.as(yield* answered(() => session.send("Debugger.enable")), session);
});

interface Place {
  readonly url: string;
  readonly script: string;
  readonly line: number;
  readonly column: number;
}

/** Where the script is that runs in a page, and what has called it. */
const placesIn = (session: CDPSession) =>
  answered(() => {
    const { promise, resolve } = Promise.withResolvers<ReadonlyArray<Place>>();
    session.once("Debugger.paused", ({ callFrames }) =>
      resolve(
        Array.map(callFrames, ({ location: { columnNumber = 0, lineNumber, scriptId }, url }) => ({
          url,
          script: scriptId,
          line: lineNumber,
          column: columnNumber,
        })),
      ),
    );
    return session.send("Debugger.pause").then(() => promise);
  });

/** Says where a script is. It was made small, so that its names say nothing, but what stands there does. */
const placeIn = (session: CDPSession) =>
  Effect.fnUntraced(function* ({ column, line, script, url }: Place) {
    const source = yield* answered(() => session.send("Debugger.getScriptSource", { scriptId: script }));
    const code = Option.flatMap(source, ({ scriptSource }) => Array.get(String.split("\n")(scriptSource), line)).pipe(
      Option.map(String.slice(Math.max(0, column - most.code), column + most.code)),
      Option.getOrElse(() => ""),
    );
    return `${url}:${line}:${column}: ${code}`;
  });

/** What keeps a page from answering. */
const busyWith = Effect.fnUntraced(function* (session: CDPSession) {
  const places = yield* placesIn(session);
  if (Option.isNone(places)) return "No script runs in it, so the browser itself is stuck.";
  const told = yield* Effect.forEach(Array.take(places.value, most.calls), placeIn(session));
  return Array.join(["This script runs in it:", ...told], "\n    ");
});

const look = `[document.querySelector("#early") === null ? "taken over" : "not taken over", document.readyState,
  document.body.innerText.slice(0, ${most.text})].join("; ")`;

/** Tells what a page did and how it is if the test fails that it is open for. */
export const telling = Effect.fnUntraced(function* (page: Page, requests: MutableRef.MutableRef<Requests>) {
  const deeds = Array.empty<string>();
  const begun = performance.now();
  const note = (deed: string) => void deeds.push(`${Math.round(performance.now() - begun)} ms: ${deed}`);
  page.on("framenavigated", (frame) => note(`shows ${frame.url()}`));
  page.on("domcontentloaded", () => note("has its whole document"));
  page.on("console", (message) => note(`says as ${message.type()}: ${message.text()}`));
  page.on("pageerror", (error) => note(`fails with ${error.stack ?? error.message}`));
  page.on("crash", () => note("crashes"));
  page.on("requestfailed", (request) => note(`does not get ${request.url()}: ${request.failure()?.errorText ?? ""}`));
  page.on("response", (response) => {
    if (response.status() >= 400) note(`gets ${response.status()} from ${response.url()}`);
  });
  const session = yield* debuggerOf(page);
  yield* Effect.addFinalizer((exit) =>
    Effect.gen(function* () {
      if (Exit.isSuccess(exit) || page.isClosed()) return;
      const shown = yield* answered(() => page.evaluate<string>(look));
      const state = Option.isSome(shown)
        ? shown.value
        : `no answer. ${Option.isSome(session) ? yield* busyWith(session.value) : ""}`;
      const waiting = Array.map(MutableRef.get(requests).open, (request) => request.url());
      yield* Effect.logError(
        Array.join(
          [
            `A page of the test that failed, ${page.url()}: ${state}`,
            `On its way to it: ${Array.join(waiting, ", ") || "nothing"}`,
            ...Array.takeRight(deeds, most.deeds),
          ],
          "\n  ",
        ),
      );
    }),
  );
});
