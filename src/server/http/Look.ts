/** The colours of the pages, as a style sheet that is made from the one of the operator. */
import { Effect, Layer, String } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { addressIn } from "#domain/Site";
import { sheetOf, usual } from "#style/Colors";

/** Its name changes with the colour, so that browsers can keep it. */
const path: `/${string}` = `/colors/${String.slice(1)(usual)}.css`;

export const tag = ({ href }: URL): string => `<link rel="stylesheet" href="${addressIn({ url: href }, path)}">`;

export const layer = Layer.unwrap(
  Effect.sync(() => {
    const response = HttpServerResponse.text(sheetOf(usual), {
      contentType: "text/css; charset=utf-8",
      headers: { "cache-control": "public, max-age=31536000, immutable" },
    });
    return HttpRouter.add("GET", path, Effect.succeed(response));
  }),
);
