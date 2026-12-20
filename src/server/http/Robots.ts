/** What programs that go through the web find first: which pages are for them, and where all of these are. */
import { Array, DateTime, Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";

import { addressIn } from "#domain/Site";

import { escaped } from "../Markup.ts";
import { inquiry, office } from "../Operation.ts";
import { Site } from "../Site.ts";
import * as Sitemap from "../Sitemap.ts";

const map = "/sitemap.xml";

/** A map may not have more. */
const most = 50_000;

const sitemap = Effect.gen(function* () {
  const { settings } = yield* office;
  if (!settings.indexed) return HttpServerResponse.text("Not found", { status: 404 });
  const { url } = yield* Site;
  const entries = Array.map(Array.take(yield* inquiry(Sitemap.places), most), ({ changedAt, path }) => {
    const changed = changedAt === undefined ? "" : `<lastmod>${DateTime.formatIso(changedAt)}</lastmod>`;
    return `<url><loc>${escaped(new URL(path, url).href)}</loc>${changed}</url>`;
  });
  return HttpServerResponse.text(
    Array.join(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...entries,
        "</urlset>",
      ],
      "\n",
    ),
    { contentType: "application/xml; charset=utf-8" },
  );
});

/** What is for one person only, or asks for something every time. */
const closed = ["/admin", "/api/", "/cart", "/checkout"];

const robots = Effect.gen(function* () {
  const { settings } = yield* office;
  const { url } = yield* Site;
  const at = (path: string) => addressIn({ url: url.href }, path);
  return HttpServerResponse.text(
    Array.join(
      [
        "User-agent: *",
        ...Array.map(closed, (path) => `Disallow: ${new URL(at(path)).pathname}`),
        ...(settings.indexed ? [`Sitemap: ${at(map)}`] : []),
        "",
      ],
      "\n",
    ),
  );
});

/** The map is made from all that is there, so it is kept like a page. */
export const layer = HttpRouter.addAll([
  HttpRouter.route("GET", map, sitemap),
  HttpRouter.route("GET", "/robots.txt", robots),
]);
