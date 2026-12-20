/**
 * Pictures of wsctl as it is now, in the language of the reader. A browser opens
 * the demo for them whenever the site is made, so that they never grow old.
 */
import { Array, Effect, Path } from "effect";
import { chromium } from "playwright-core";

import { texts } from "#demo/Texts";
import { Language } from "#domain/Language";

import { demo } from "./Frame.ts";
import { Host } from "./Host.ts";
import type { Markup, To } from "./Sheet.ts";

const schemes = ["light", "dark"] as const;
type Scheme = (typeof schemes)[number];

/** The staff at their desks, and a customer with a telephone. The page around the demo is above its windows. */
const places = {
  office: { kind: "desk", size: { width: 1200, height: 760 }, above: 60 },
  shop: { kind: "phone", size: { width: 390, height: 760 }, above: 160 },
} as const;
type Place = keyof typeof places;

export const fileOf = (language: Language, place: Place, scheme: Scheme): string =>
  `pictures/${language}/${place}-${scheme}.png`;

export const Pictures = (h: Markup, to: To, language: Language) => {
  const picture = (place: Place) =>
    h.picture.class(places[place].kind).children(
      h.source.attrs({ srcset: to(fileOf(language, place, "dark")), media: "(prefers-color-scheme: dark)" }),
      h.img.attrs({
        src: to(fileOf(language, place, "light")),
        alt: `wsctl: ${texts[language][place]}`,
        width: `${places[place].size.width}`,
        height: `${places[place].size.height}`,
        loading: "lazy",
      }),
    );
  return h.div.class("pictures").children(picture("office"), picture("shop"));
};

const asked = <A>(ask: () => Promise<A>) => Effect.promise(ask);

export const take = Effect.fn("Pictures.take")(function* (directory: string) {
  const path = yield* Path.Path;
  const { url } = yield* Host;
  const browser = yield* Effect.acquireRelease(
    asked(() => chromium.launch()),
    (open) => asked(() => open.close()),
  );
  const shoot = Effect.fnUntraced(function* (language: Language, place: Place, scheme: Scheme) {
    const { above, size } = places[place];
    const context = yield* Effect.acquireRelease(
      asked(() =>
        browser.newContext({
          colorScheme: scheme,
          deviceScaleFactor: 1.5,
          locale: language,
          viewport: { width: size.width, height: size.height + above },
        }),
      ),
      (open) => asked(() => open.close()),
    );
    const page = yield* asked(() => context.newPage());
    const title = texts[language][place];
    yield* asked(() => page.goto(`${url}/${demo(language)}`));
    yield* asked(() => page.locator("header nav").getByRole("button", { name: title }).click());
    const window = page.locator(`iframe[title="${title}"]`);
    yield* asked(() => window.contentFrame().getByRole("heading", { level: 1 }).waitFor());
    yield* asked(() => page.evaluate("document.fonts.ready.then(() => undefined)"));
    yield* asked(() => window.screenshot({ path: path.join(directory, fileOf(language, place, scheme)) }));
  }, Effect.scoped);

  yield* Effect.forEach(
    Array.flatMap(Language.literals, (language) =>
      Array.flatMap(Array.fromRecord(places), ([place]) =>
        Array.map(schemes, (scheme) => shoot(language, place, scheme)),
      ),
    ),
    (picture) => picture,
    { concurrency: 4, discard: true },
  );
}, Effect.scoped);
