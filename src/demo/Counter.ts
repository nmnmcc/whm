/** The pages of the other systems that the demo plays, where wsctl sends people: to pay, and to a control panel. */
import { Array, DateTime, Effect, Layer, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { openapiPath } from "#domain/api/StaffSide";
import type { Language } from "#domain/Language";
import * as Format from "#localization/Format";
import { accepted, languageFor } from "#localization/Negotiation";
import { escaped } from "#server/Markup";
import { site } from "#website/Project";

import { Elsewhere, path, pay } from "./Elsewhere.ts";
import { texts } from "./Texts.ts";

const styles =
  ":root{color-scheme:light dark;font:1rem/1.5 system-ui,sans-serif}" +
  "main{max-width:26rem;margin:15vh auto;padding:1.5rem;border:1px solid light-dark(#cfdcd3,#2d3a34);border-radius:.5rem}" +
  "h1{margin:0;font-size:1.25rem}" +
  "form{display:flex;flex-wrap:wrap;align-items:center;gap:1rem}" +
  "button{padding:.5rem 1rem;border:0;border-radius:.375rem;background:#0a6549;color:#fff;font:inherit;cursor:pointer}" +
  "a{color:inherit}";

const page = (language: Language, title: string, content: ReadonlyArray<string>) =>
  HttpServerResponse.text(
    `<!doctype html><html lang="${language}"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaped(title)}</title>` +
      `<style>${styles}</style></head><body><main><h1>${escaped(title)}</h1>${Array.join(content, "")}</main></body></html>`,
    { contentType: "text/html; charset=utf-8" },
  );

const notFound = HttpServerResponse.text("Not found", { status: 404 });

const paragraph = (text: string): string => `<p>${escaped(text)}</p>`;

/** In which language someone reads a page of another system. */
const reader = Effect.map(HttpServerRequest.HttpServerRequest, ({ headers }) => {
  const language = languageFor(accepted(headers["accept-language"]), "en");
  return { language, words: texts[language] };
});

const bill = Effect.gen(function* () {
  const { id = "" } = yield* HttpRouter.params;
  const { language, words } = yield* reader;
  const { bills } = yield* Elsewhere;
  const { money } = Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) });
  return Option.match(yield* Effect.orDie(bills.get(id)), {
    onNone: () => notFound,
    onSome: ({ amount, cancelUrl, number }) =>
      page(language, words.bill.title, [
        paragraph(`${number} · ${money(amount)}`),
        paragraph(words.bill.about),
        `<form method="post"><button>${escaped(words.bill.pay(money(amount)))}</button>`,
        `<a href="${escaped(cancelUrl.href)}">${escaped(words.bill.cancel)}</a></form>`,
      ]),
  });
});

const payment = Effect.gen(function* () {
  const { id = "" } = yield* HttpRouter.params;
  return Option.match(yield* pay(id), {
    onNone: () => notFound,
    onSome: (returnUrl) => HttpServerResponse.redirect(returnUrl, { status: 303 }),
  });
});

const panel = Effect.gen(function* () {
  const { username = "" } = yield* HttpRouter.params;
  const { language, words } = yield* reader;
  return page(language, words.panel.title(username), [paragraph(words.panel.about)]);
});

/** The website has the description of the API already, and a browser has no source to make it from. */
const description = HttpServerResponse.redirect(new URL("docs/api/openapi.json", site));

export const layer = Layer.mergeAll(
  HttpRouter.add("GET", openapiPath, description),
  HttpRouter.add("GET", path.bill(":id"), bill),
  HttpRouter.add("POST", path.bill(":id"), payment),
  HttpRouter.add("GET", path.panel(":username"), panel),
);
