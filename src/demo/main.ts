/** Opens the demo: the service worker that passes requests on, the thread with the world, and the page around it. */
import { BrowserRuntime } from "@effect/platform-browser";
import { Effect, Layer, Schema } from "effect";
import { BrowserHost } from "effect/ui/html";

import { regionFor } from "#localization/Negotiation";

import { Demo } from "./Shell.ts";
import { languageOf, texts } from "./Texts.ts";
import { serving, Theatre } from "./Theatre.ts";

import "./demo.css";

const language = languageOf(window.location.search, navigator.languages);
const words = texts[language];

/** Where the files of the demo are, and this page. */
const files = new URL("./", window.location.href);

class NoServiceWorker extends Schema.TaggedError<NoServiceWorker, { readonly brand: unique symbol }>()(
  "NoServiceWorker",
  { cause: Schema.Defect() },
) {}

/** Starts the service worker, and asks it by which name it knows this tab. */
const known = Effect.gen(function* () {
  yield* Effect.tryPromise({
    try: () => navigator.serviceWorker.register(new URL("relay.js", files), { scope: files.pathname }),
    catch: (cause) => new NoServiceWorker({ cause }),
  });
  const { active } = yield* Effect.promise(() => navigator.serviceWorker.ready);
  const answer = yield* Effect.callback<unknown>((resume) => {
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", ({ data }) => resume(Effect.succeed(data)), { once: true });
    port1.start();
    active?.postMessage(null, [port2]);
  });
  return yield* Schema.decodeUnknownEffect(Schema.String)(answer);
});

const container = Effect.orDie(Effect.fromNullishOr(document.querySelector("#demo")));

/** Says that there will be nothing to see. The name of wsctl stands there already. */
const say = (text: string) =>
  Effect.map(container, (element) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    element.querySelector("main")?.append(paragraph);
  });

const opened = Effect.gen(function* () {
  yield* Effect.sync(() => {
    document.documentElement.lang = language;
    document.title = words.title;
  });

  const url = new URL(`at/${yield* known}/`, files);
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  const page = Effect.map(container, (element) => {
    element.replaceChildren();
    return BrowserHost.mount(
      Demo,
      { url: url.href, language, region: regionFor(navigator.languages, language) },
      element,
    );
  });
  return Layer.merge(Layer.unwrap(page), Layer.effectDiscard(Effect.forkScoped(serving))).pipe(
    Layer.provide(Theatre.layer({ url, files, language, timeZone })),
  );
});

Layer.unwrap(opened).pipe(
  Layer.launch,
  Effect.tapCause(() => say(words.failed)),
  BrowserRuntime.runMain,
);
