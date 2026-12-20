/**
 * Pictures of wsctl as it is now, in the language of the reader. A browser opens
 * the demo for them whenever the site is made, so that they never grow old.
 */
import { Array, Effect, FileSystem, Path } from "effect";
import { chromium, type Page } from "playwright-core";

import { CustomerRoute } from "#customer/routes";
import { Language } from "#domain/Language";
import { StaffRoute } from "#staff/routes";

import { demo } from "./Frame.ts";
import { Host } from "./Host.ts";
import type { Markup, To } from "./Sheet.ts";
import { texts } from "./Texts.ts";

const schemes = ["light", "dark"] as const;
type Scheme = (typeof schemes)[number];

/** The window that a page is seen in, and how many pixels wide its pictures are. A browser takes the one that it needs. */
const desk = { size: { width: 1200, height: 750 }, widths: [640, 1200, 2000] } as const;
const phone = { size: { width: 390, height: 760 }, widths: [390, 780] } as const;

/** What is shown. A page that is about one thing is found as people find it: as the first of its list. */
const places = {
  invoices: { ...desk, path: StaffRoute.Invoices.href(), isFirstOf: false },
  report: { ...phone, path: StaffRoute.Report.href({ params: { name: "income" } }), isFirstOf: false },
  // One in which somebody has answered, so that there is a conversation to see.
  ticket: { ...desk, path: StaffRoute.Tickets.href({ search: { status: "customer_reply" } }), isFirstOf: true },
  store: { ...desk, path: CustomerRoute.Store.href(), isFirstOf: false },
  home: { ...phone, path: CustomerRoute.Home.href(), isFirstOf: false },
  invoice: { ...phone, path: CustomerRoute.Invoices.href(), isFirstOf: true },
} as const;
export type Place = keyof typeof places;

export const fileOf = (language: Language, place: Place, scheme: Scheme, width: number): string =>
  `pictures/${language}/${place}-${scheme}-${width}.webp`;

interface Shown {
  /** Whose language the page is in. */
  readonly language: Language;
  readonly place: Place;
  /** How wide it will be, as `sizes` of HTML says it. */
  readonly sizes: string;
  /** Whether it is in view as soon as the page is. */
  readonly isFirst?: boolean;
}

/** A page as it looks in the light or in the dark, as the reader has it. */
export const Picture = (h: Markup, to: To, { isFirst = false, language, place, sizes }: Shown) => {
  const { size, widths } = places[place];
  const files = (scheme: Scheme) =>
    Array.join(
      Array.map(widths, (width) => `${to(fileOf(language, place, scheme, width))} ${width}w`),
      ", ",
    );
  return h.picture.class(`picture picture-${place}`).children(
    h.source.attrs({ srcset: files("dark"), sizes, media: "(prefers-color-scheme: dark)" }),
    h.img.attrs({
      src: to(fileOf(language, place, "light", widths[1])),
      srcset: files("light"),
      sizes,
      alt: texts[language].pictures[place],
      width: `${size.width}`,
      height: `${size.height}`,
      loading: isFirst ? undefined : "lazy",
      fetchpriority: isFirst ? "high" : undefined,
      decoding: "async",
    }),
  );
};

const asked = <A>(ask: () => Promise<A>) => Effect.promise(ask);

/** More than anyone would see a difference to, and still a fraction of what a picture without loss takes. */
const quality = 82;

/** So many pixels of the picture stand for one of the page. */
const density = 2;

export const take = Effect.fn("Pictures.take")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { url } = yield* Host;
  const browser = yield* Effect.acquireRelease(
    asked(() => chromium.launch()),
    (open) => asked(() => open.close()),
  );

  /** Opens a page, and waits for everything that it shows. */
  const visit = Effect.fnUntraced(function* (page: Page, address: URL) {
    yield* asked(() => page.goto(address.href));
    yield* asked(() => page.getByRole("heading", { level: 1 }).waitFor());
    yield* asked(() => page.waitForFunction("Array.from(document.images).every((image) => image.complete)"));
    yield* asked(() => page.evaluate("document.fonts.ready.then(() => undefined)"));
  });

  /** One world has all the pages in a language. They are opened beside it, as whoever is signed in there. */
  const shoot = Effect.fnUntraced(function* (language: Language) {
    const context = yield* Effect.acquireRelease(
      asked(() => browser.newContext({ deviceScaleFactor: density, locale: language, reducedMotion: "reduce" })),
      (open) => asked(() => open.close()),
    );
    const world = yield* asked(() => context.newPage());
    yield* asked(() => world.goto(`${url}/${demo(language)}`));
    // The pages are there once a place is chosen, whichever it is.
    yield* asked(() => world.getByRole("button").first().click());
    const address = yield* asked(() => world.locator("iframe").first().getAttribute("src"));
    const root = yield* Effect.orDie(Effect.fromNullishOr(address));
    yield* Effect.forEach(
      Array.fromRecord(places),
      Effect.fnUntraced(function* ([place, { isFirstOf, path: where, size, widths }]) {
        const page = yield* asked(() => context.newPage());
        const devtools = yield* asked(() => context.newCDPSession(page));
        yield* asked(() => page.setViewportSize(size));
        yield* visit(page, new URL(`.${where}`, root));
        if (isFirstOf) {
          const first = yield* asked(() => page.locator("tbody th a").first().getAttribute("href"));
          yield* visit(page, new URL(yield* Effect.orDie(Effect.fromNullishOr(first)), page.url()));
        }
        yield* Effect.forEach(
          schemes,
          Effect.fnUntraced(function* (scheme) {
            yield* asked(() => page.emulateMedia({ colorScheme: scheme }));
            yield* Effect.forEach(
              widths,
              Effect.fnUntraced(function* (width) {
                const { data } = yield* asked(() =>
                  devtools.send("Page.captureScreenshot", {
                    format: "webp",
                    quality,
                    clip: { x: 0, y: 0, ...size, scale: width / (size.width * density) },
                  }),
                );
                const file = path.join(directory, fileOf(language, place, scheme, width));
                yield* fs.makeDirectory(path.dirname(file), { recursive: true });
                yield* fs.writeFile(file, Buffer.from(data, "base64"));
              }),
            );
          }),
        );
      }),
    );
  }, Effect.scoped);

  yield* Effect.forEach(Language.literals, shoot, { concurrency: 4, discard: true });
}, Effect.scoped);
