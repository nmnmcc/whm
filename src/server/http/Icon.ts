/** What a browser shows in front of the title of a page: the first letter of the company, so that nobody has to draw it. */
import { Array, Effect, Option, String } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { addressIn } from "#domain/Site";

import { escaped } from "../Markup.ts";
import { office } from "../Operation.ts";

const path = "/icon.svg";

/** A letter may have several characters, such as one with an accent. */
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The icon of something with that name. */
export const drawn = (name: string): string => {
  const letter = Option.match(Array.head(Array.fromIterable(letters.segment(name))), {
    onNone: () => "",
    onSome: ({ segment }) => escaped(String.toUpperCase(segment)),
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0a6549"/>` +
    `<text x="32" y="33" fill="#fff" font-family="system-ui, sans-serif" font-size="40" font-weight="700" ` +
    `text-anchor="middle" dominant-baseline="central">${letter}</text></svg>`
  );
};

export const tag = ({ href }: URL): string =>
  `<link rel="icon" type="image/svg+xml" href="${addressIn({ url: href }, path)}">`;

export const layer = HttpRouter.add(
  "GET",
  path,
  Effect.map(office, ({ settings }) =>
    HttpServerResponse.text(drawn(settings.companyName), {
      contentType: "image/svg+xml",
      headers: { "cache-control": "public, max-age=3600" },
    }),
  ),
);
