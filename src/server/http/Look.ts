/**
 * The look of the operator as browsers get it: the colours of the pages as a
 * style sheet, the logos, and what an installed app is called. Each address
 * says which version it is of, so that browsers can keep what is there.
 */
import { scheme } from "@nmnmcc/material/Theme";
import { Array, Effect, Hash, Option, Schema, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import type { LookFileKind, LookFileType } from "#domain/Look";
import type { Settings } from "#domain/Settings";
import { addressIn } from "#domain/Site";
import { sheetOf, sourceOf } from "#style/Colors";

import * as Look from "../Look.ts";
import { pathOf, shown, versionOf } from "../look/Address.ts";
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
  own: "/look/own.css",
} as const;

/** What the colours of the pages are made from. */
const colorsOf = ({ brandColor, brandPalette, lookFiles: { typeface } }: Settings) =>
  [brandColor, brandPalette, typeface === null ? "" : versionOf(typeface)] as const;

const digest = (parts: ReadonlyArray<string>): string => (Hash.string(Array.join(parts, "\n")) >>> 0).toString(36);

export const versioned = (path: string, parts: ReadonlyArray<string>): `/${string}` =>
  `/${String.slice(1)(path)}?v=${digest(parts)}`;

const colorsIn = ({ brandColor, brandPalette }: Settings, isDark: boolean) =>
  scheme(sourceOf(brandColor, brandPalette), isDark);

/** What the head of each page says of the look. */
export const tags = (url: URL, settings: Settings): string => {
  const at = (path: string) => escaped(addressIn({ url: url.href }, path));
  const { icon } = settings.lookFiles;
  const iconPath =
    icon === null ? versioned(paths.icon, [settings.companyName, ...colorsOf(settings)]) : pathOf("icon", icon);
  const iconType = icon === null || icon.type === "svg" ? "image/svg+xml" : "image/png";
  return Array.join(
    [
      `<link rel="stylesheet" href="${at(versioned(paths.colors, colorsOf(settings)))}">`,
      `<link rel="icon" type="${iconType}" href="${at(iconPath)}">`,
      // The only one that does without a manifest, and it takes no drawings.
      icon?.type === "png" ? `<link rel="apple-touch-icon" href="${at(iconPath)}">` : "",
      `<link rel="manifest" href="${at(versioned(paths.app, [settings.companyName, ...colorsOf(settings)]))}">`,
      `<meta name="theme-color" media="(prefers-color-scheme: light)" content="${colorsIn(settings, false).surface}">`,
      `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${colorsIn(settings, true).surface}">`,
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

/** Something that is asked for with its version stays as it is. Without one, it is what is in use at the moment. */
const lasting = Effect.map(HttpServerRequest.HttpServerRequest, ({ url }) =>
  String.includes("?v=")(url) ? "public, max-age=31536000, immutable" : "public, max-age=300",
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
  const { brandColor, brandPalette, lookFiles } = settings;
  const { typeface } = lookFiles;
  const sheet = sheetOf(brandColor, {
    palette: brandPalette,
    typeface: typeface === null ? null : shown(url, "typeface", typeface).url,
  });
  return yield* answer(sheet, "text/css; charset=utf-8");
});

const own = Effect.flatMap(office, ({ settings }) => answer(settings.ownStyles, "text/css; charset=utf-8"));

/** One of the files, or the sign that wsctl draws where the operator has no icon. */
const file = Effect.gen(function* () {
  const { settings } = yield* office;
  const { name = "" } = yield* HttpRouter.params;
  const found = yield* Look.content(settings, name);
  const control = yield* lasting;
  if (Option.isSome(found)) {
    return HttpServerResponse.stream(found.value.content, {
      contentType: mediaTypes[found.value.file.type],
      headers: { "cache-control": control, "content-security-policy": alone },
    });
  }
  if (name !== ("icon" satisfies LookFileKind)) return notFound;
  const { onPrimary, primary } = colorsIn(settings, false);
  return yield* answer(drawn(settings.companyName, primary, onPrimary), mediaTypes.svg);
});

const encodeApp = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

/** What a phone or a computer has to know to keep the pages as an app. */
const app = Effect.gen(function* () {
  const { settings } = yield* office;
  const { url } = yield* Site;
  const { icon } = settings.lookFiles;
  const { surface } = colorsIn(settings, false);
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
          src: icon === null ? addressIn({ url: url.href }, paths.icon) : shown(url, "icon", icon).url,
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
  HttpRouter.route("GET", paths.app, app),
  HttpRouter.route("GET", "/look/:name", file),
]);
