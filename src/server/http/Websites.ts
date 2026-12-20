/**
 * What the own websites of the operator get from wsctl: a script that shows
 * prices of the store on their pages, and answers of the store to the
 * browsers that show them. Other sites do not get these answers.
 */
import { Array, Effect, Schema, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Language } from "#domain/Language";
import { addressIn } from "#domain/Site";

import { office } from "../Operation.ts";
import { Site } from "../Site.ts";

/** The answers of the store that are the same for everyone, and only read. */
const isStore = (url: string): boolean => /\/api\/store(\/|\?|$)/.test(url) && !String.includes("/quotes")(url);

/** Lets the browser give an answer of the store to a page of one of the websites. Nothing with cookies. */
export const shared = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* () {
      const response = yield* httpEffect;
      const { headers, method, url } = yield* HttpServerRequest.HttpServerRequest;
      const origin = headers["origin"];
      if (origin === undefined || method !== "GET" || !isStore(url)) return response;
      const { settings } = yield* office;
      return Array.some(settings.websites, (website) => website.origin === origin)
        ? HttpServerResponse.setHeaders(response, { "access-control-allow-origin": origin, vary: "origin" })
        : response;
    }),
  { global: true },
);

const Wanted = Schema.Struct({ store: Schema.String, languages: Schema.Array(Language), language: Language });
const encode = Schema.encodeEffect(Schema.fromJsonString(Wanted));

/** Fills elements of a page with text, never with markup, in the language of the page as far as wsctl has it. */
const filling = `
const languageOf = (element) => {
  const wanted = (element.closest("[lang]")?.getAttribute("lang") ?? "").toLowerCase();
  const [first] = wanted.split("-");
  if (first === "zh") return /^zh-(hant|tw|hk|mo)/.test(wanted) ? "zh-Hant" : "zh-Hans";
  return (
    settings.languages.find((language) => language.toLowerCase() === wanted) ??
    settings.languages.find((language) => language.split("-")[0] === first) ??
    settings.language
  );
};
const ask = async (path, element) => {
  const url = new URL(path, settings.store);
  url.searchParams.set("language", languageOf(element));
  if (element.dataset.wsctlCurrency) url.searchParams.set("currency", element.dataset.wsctlCurrency);
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(url + " answered " + answer.status);
  return answer.json();
};
const money = (element, amount, { code, decimals }) =>
  new Intl.NumberFormat(languageOf(element), {
    style: "currency",
    currency: code,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount / 10 ** decimals);
for (const element of document.querySelectorAll("[data-wsctl-price]")) {
  ask("products/" + encodeURIComponent(element.dataset.wsctlPrice), element).then(({ currency, offers }) => {
    const offer = offers.find(({ cycle }) => cycle === element.dataset.wsctlCycle) ?? offers[0];
    element.textContent = money(element, offer.price, currency);
  }, console.error);
}
for (const table of document.querySelectorAll("table[data-wsctl-extensions]")) {
  ask("extensions", table).then(({ currency, extensions }) => {
    const rows = extensions.map(({ extension, prices }) => {
      const year = prices.find(({ years }) => years === 1);
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = extension;
      row.append(name);
      for (const fee of ["register", "transfer", "renew"]) {
        const cell = document.createElement("td");
        const price = year?.[fee] ?? null;
        cell.textContent = price === null ? "–" : money(table, price, currency);
        row.append(cell);
      }
      return row;
    });
    (table.tBodies[0] ?? table.createTBody()).replaceChildren(...rows);
  }, console.error);
}
`;

const script = Effect.gen(function* () {
  const { settings } = yield* office;
  const { url } = yield* Site;
  const wanted = yield* Effect.orDie(
    encode({
      store: addressIn({ url: url.href }, "/api/store/"),
      languages: Language.literals,
      language: settings.language,
    }),
  );
  return HttpServerResponse.text(`"use strict";\n{\nconst settings = ${wanted};\n${filling}}\n`, {
    contentType: "text/javascript; charset=utf-8",
    headers: { "cache-control": "public, max-age=300" },
  });
});

export const layer = HttpRouter.add("GET", "/embed.js", script);
