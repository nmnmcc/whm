/**
 * The look of the operator as browsers get it: the colours of the pages as a
 * style sheet, the logos, and what an installed app is called. Each address
 * says which version it is of, so that browsers can keep what is there.
 */
import { Array, Effect, Hash, Schema, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { tabIcon } from "#components/Sign";
import { LookFileId } from "#domain/Ids";
import { addressOf, type LookFileType } from "#domain/Look";
import type { Settings } from "#domain/Settings";
import { addressIn } from "#domain/Site";
import { type Brand, black, red, schemeOf, sheetOf, usual, white } from "#style/Colors";

import * as Look from "../Look.ts";
import { shown } from "../look/Address.ts";
import { drawn } from "../look/Monogram.ts";
import { escaped } from "../Markup.ts";
import { office } from "../Operation.ts";
import { Site } from "../Site.ts";

const mediaTypes: Readonly<Record<LookFileType, string>> = {
  svg: "image/svg+xml; charset=utf-8",
  png: "image/png",
  jpeg: "image/jpeg",
  woff2: "font/woff2",
};

const paths = {
  colors: "/look/colors.css",
  app: "/look/app.webmanifest",
  icon: "/look/icon",
  /** The colours and the sign of wsctl itself, which the pages for staff have. */
  staffColors: "/look/staff.css",
  staffIcon: "/look/staff.svg",
  own: "/look/own.css",
} as const;

/** What the colours of the pages are made from. */
const colorsOf = ({ brandColor, brandPalette, typeface }: Settings) =>
  [brandColor, brandPalette, typeface?.id ?? ""] as const;

const digest = (parts: ReadonlyArray<string>): string => (Hash.string(Array.join(parts, "\n")) >>> 0).toString(36);

export const versioned = (path: string, parts: ReadonlyArray<string>): `/${string}` =>
  `/${String.slice(1)(path)}?v=${digest(parts)}`;

const brandOf = ({ brandColor, brandPalette }: Settings): Brand => ({ color: brandColor, palette: brandPalette });

const staffSheet = sheetOf(usual);
const staffIcon = tabIcon(red, white);

/** What the head of each page for staff says of the look. It is that of wsctl, whoever runs the installation. */
export const staffTags = (url: URL): string => {
  const at = (path: string) => escaped(addressIn({ url: url.href }, path));
  return Array.join(
    [
      `<link rel="stylesheet" href="${at(versioned(paths.staffColors, [staffSheet]))}">`,
      `<link rel="icon" type="image/svg+xml" href="${at(versioned(paths.staffIcon, [staffIcon]))}">`,
      `<meta name="theme-color" content="${black}">`,
    ],
    "",
  );
};

/** What the head of each page for customers says of the look, which is that of the operator. */
export const tags = (url: URL, settings: Settings): string => {
  const at = (path: string) => escaped(addressIn({ url: url.href }, path));
  const { icon } = settings;
  const { surface: day } = schemeOf(brandOf(settings), false);
  const { surface: night } = schemeOf(brandOf(settings), true);
  const iconPath =
    icon === null ? versioned(paths.icon, [settings.companyName, ...colorsOf(settings)]) : addressOf(icon);
  const iconType = icon === null || icon.type === "svg" ? "image/svg+xml" : "image/png";
  return Array.join(
    [
      `<link rel="stylesheet" href="${at(versioned(paths.colors, colorsOf(settings)))}">`,
      `<link rel="icon" type="${iconType}" href="${at(iconPath)}">`,
      `<link rel="manifest" href="${at(versioned(paths.app, [settings.companyName, ...colorsOf(settings)]))}">`,
      `<meta name="theme-color" media="(prefers-color-scheme: light)" content="${day}">`,
      `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${night}">`,
    ],
    "",
  );
};

/**
 * The style sheet of the operator. It comes last, and the rules of the pages are in layers, so it has the last word.
 */
export const ownSheet = (url: URL, { ownStyles }: Settings): string =>
  String.isNonEmpty(ownStyles)
    ? `<link rel="stylesheet" href="${escaped(addressIn({ url: url.href }, versioned(paths.own, [ownStyles])))}">`
    : "";

const colorSheet = (url: URL, settings: Settings): string => {
  const { typeface } = settings;
  return sheetOf(brandOf(settings), typeface === null ? null : shown(url, typeface).url);
};

/** Around the part of a preview that is worked on, with its name. */
const marks = `[data-marked] {
  position: relative;
  outline: 2px solid #2563eb;
  outline-offset: 0.5rem;

  &::before {
    content: attr(data-marked);
    position: absolute;
    z-index: 1;
    inset-block-end: calc(100% + 0.5rem);
    inset-inline-end: calc(-0.5rem - 2px);
    padding: 0.125rem 0.5rem;
    background: #2563eb;
    color: #fff;
    font: 700 0.875rem/1.5 system-ui, sans-serif;
  }
}`;

/** The style sheets of rules that do not hold, in the page itself, as their addresses lead to those that do. */
export const sheetsWithin = (url: URL, settings: Settings): string =>
  Array.join(
    Array.map(
      [colorSheet(url, settings), settings.ownStyles, marks],
      // Nothing in it can end it, and it says the same.
      (sheet) => `<style>${String.replaceAll("</", "<\\/")(sheet)}</style>`,
    ),
    "",
  );

const forever = "public, max-age=31536000, immutable";

/** Something that is asked for with its version stays as it is. Without one, it is what is in use at the moment. */
const lasting = Effect.map(HttpServerRequest.HttpServerRequest, ({ url }) =>
  String.includes("?v=")(url) ? forever : "public, max-age=300",
);

export const answer = (body: string, contentType: string) =>
  Effect.map(lasting, (control) =>
    HttpServerResponse.text(body, { contentType, headers: { "cache-control": control } }),
  );

const notFound = HttpServerResponse.text("Not found", { status: 404 });

/** Whoever opens a drawing by itself gets a picture, in which nothing runs and which loads nothing. */
const alone = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";

const colors = Effect.gen(function* () {
  const { settings } = yield* office;
  const { url } = yield* Site;
  return yield* answer(colorSheet(url, settings), "text/css; charset=utf-8");
});

const own = Effect.flatMap(office, ({ settings }) => answer(settings.ownStyles, "text/css; charset=utf-8"));

/** One of the files, which stays as it is for as long as somebody can have its address. */
const file = Effect.gen(function* () {
  const { id } = yield* HttpRouter.schemaPathParams(Schema.Struct({ id: LookFileId }));
  const { content, type } = yield* Look.content(id);
  return HttpServerResponse.stream(content, {
    contentType: mediaTypes[type],
    headers: { "cache-control": forever, "content-security-policy": alone },
  });
}).pipe(Effect.catchTags({ NotFound: () => Effect.succeed(notFound), SchemaError: () => Effect.succeed(notFound) }));

/** The sign that wsctl draws where the operator has no icon. */
const monogram = Effect.gen(function* () {
  const { settings } = yield* office;
  const { main, onMain } = schemeOf(brandOf(settings), false);
  return yield* answer(drawn(settings.companyName, main, onMain), mediaTypes.svg);
});

const encodeApp = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

/** What a phone or a computer has to know to keep the pages as an app. */
const app = Effect.gen(function* () {
  const { settings } = yield* office;
  const { url } = yield* Site;
  const { icon } = settings;
  const { surface } = schemeOf(brandOf(settings), false);
  const size = icon === null || icon.type === "svg" ? "any" : `${icon.width}x${icon.height}`;
  const text = yield* Effect.orDie(
    encodeApp({
      id: url.pathname,
      name: settings.companyName,
      short_name: settings.companyName,
      start_url: url.pathname,
      scope: url.pathname,
      display: "standalone",
      background_color: surface,
      theme_color: surface,
      icons: [
        {
          src: icon === null ? addressIn({ url: url.href }, paths.icon) : shown(url, icon).url,
          type: icon === null || icon.type === "svg" ? "image/svg+xml" : "image/png",
          sizes: size,
        },
      ],
    }),
  );
  return yield* answer(text, "application/manifest+json");
});

export const layer = HttpRouter.addAll([
  HttpRouter.route("GET", paths.colors, colors),
  HttpRouter.route("GET", paths.own, own),
  HttpRouter.route("GET", paths.staffColors, answer(staffSheet, "text/css; charset=utf-8")),
  HttpRouter.route("GET", paths.staffIcon, answer(staffIcon, mediaTypes.svg)),
  HttpRouter.route("GET", paths.app, app),
  HttpRouter.route("GET", paths.icon, monogram),
  HttpRouter.route("GET", "/look/files/:id", file),
]);
