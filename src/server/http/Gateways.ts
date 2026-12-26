/** What payment processors call: the way back for whoever has paid or given a payment method there, and their notifications. */
import { Array, ByteSize, Duration, Effect, Option, Predicate, Record, Schema, Struct } from "effect";
import { Digest } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpIncomingMessage, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { keepingCookie } from "#domain/api/Access";
import { CustomerId, OrderId, PayableId } from "#domain/Ids";
import { GatewayName, notificationsPath } from "#domain/Modules";
import { type KeptOutcome, Side, type Unpaid } from "#domain/Payments";
import { catalogs } from "#localization/Catalogs";

import { escaped } from "../Markup.ts";
import type { Visitor } from "../modules/Gateway.ts";
import { isRefusal, type ModuleError } from "../modules/ModuleError.ts";
import { inquiry } from "../Operation.ts";
import { ofOrder, pageOf, type Payment } from "../Payables.ts";
import * as Payments from "../Payments.ts";
import { Registry } from "../plugins/Registry.ts";
import { payMethodsPage, Site } from "../Site.ts";

/** An answer without words, for programs. */
export const answer = (status: number) => Effect.succeed(HttpServerResponse.empty({ status }));

/** Who is about to pay, as far as the request tells. */
export const visitor = Effect.map(HttpServerRequest.HttpServerRequest, ({ headers, remoteAddress }): Visitor => ({
  ip: Option.getOrElse(remoteAddress, () => ""),
  userAgent: headers["user-agent"] ?? "",
}));

const largest = ByteSize.mebibytes(1);

/**
 * The fields of a form that a provider posts on the way back, which some do
 * instead of putting them into the address. They are believed no more than
 * those of the address.
 */
const posted = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (request.method !== "POST") return {};
  const body = yield* Effect.provideService(request.text, HttpIncomingMessage.MaxBodySize, largest);
  return Record.fromEntries(new URLSearchParams(body).entries());
});

/** What a provider gives along with whoever comes back from it. */
export const parametersOfReturn = Effect.gen(function* () {
  return {
    ...Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString),
    ...(yield* posted),
  };
});

/** What the page says of a payment that came to nothing, or of which nobody knows yet. */
export const unpaidAfter = {
  ModuleError: (error: ModuleError) => Effect.succeed<Unpaid>(isRefusal(error) ? "failed" : "pending"),
  // Something was paid that cannot be booked. The log says so to the staff.
  Refused: () => Effect.succeed<Unpaid>("pending"),
  // Whoever comes back has done nothing wrong, and the notification tells what became of it.
  TooMany: () => Effect.succeed<Unpaid>("pending"),
};

/**
 * Sends whoever comes back to the page of what they pay, which says if it is
 * not paid yet. They need not be signed in, since their session may have
 * ended meanwhile: the processor tells what the payment is for.
 */
const returned = Effect.fnUntraced(
  function* (payment: Payment, gateway: GatewayName) {
    const unpaid = yield* Payments.returned(payment, gateway, yield* parametersOfReturn).pipe(
      Effect.catchTags(unpaidAfter),
    );
    const page = yield* inquiry(pageOf(payment));
    if (Predicate.isNotNull(unpaid)) page.searchParams.set("payment", unpaid);
    return HttpServerResponse.redirect(page, { status: 303 });
  },
  Effect.catchTag(["NotFound", "Refused"], () => answer(404)),
);

const returnedToInvoices = HttpRouter.schemaPathParams(Schema.Struct({ id: PayableId, gateway: GatewayName })).pipe(
  Effect.flatMap(({ gateway, id }) => returned({ id }, gateway)),
  Effect.catchTag("SchemaError", () => answer(404)),
);
const returnedToOrder = HttpRouter.schemaPathParams(Schema.Struct({ id: OrderId, gateway: GatewayName })).pipe(
  Effect.flatMap(({ gateway, id }) => Effect.flatMap(ofOrder(id), (payment) => returned(payment, gateway))),
  Effect.catchTag(["SchemaError", "NotFound", "Refused"], () => answer(404)),
);

/**
 * Has the browser keep what the provider holds until it comes back from
 * there, or forget it. As it comes back from another site, the note goes along
 * with that visit, but not with what other sites send.
 */
export const holdNote = (note: string | null) =>
  HttpApiBuilder.securitySetCookie(keepingCookie, note ?? "", {
    path: "/",
    sameSite: "lax",
    maxAge: note === null ? 0 : Duration.hours(1),
  });

/** What became of a payment method if finishing it goes wrong. */
export const outcomeAfter = {
  ModuleError: (error: ModuleError) => Effect.succeed<KeptOutcome>(isRefusal(error) ? "failed" : "pending"),
  Refused: () => Effect.succeed<KeptOutcome>("failed"),
  TooMany: () => Effect.succeed<KeptOutcome>("pending"),
};

/** What the browser has kept of it, which it forgets now. */
export const takeNote = Effect.gen(function* () {
  const { cookies } = yield* HttpServerRequest.HttpServerRequest;
  const note = cookies[keepingCookie.key] ?? null;
  yield* holdNote(null);
  return note;
});

/** The same for whoever has given a payment method to be kept, for themselves or as staff for a customer. */
const kept = Effect.gen(function* () {
  const { gateway, id, side } = yield* HttpRouter.schemaPathParams(
    Schema.Struct({ side: Side, id: CustomerId, gateway: GatewayName }),
  );
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const note = yield* takeNote;
  const outcome = yield* Payments.finishKeeping(id, gateway, parameters, note).pipe(
    Effect.map(Struct.get("outcome")),
    Effect.catchTags(outcomeAfter),
  );
  const page = yield* payMethodsPage(side, id);
  page.searchParams.set("kept", outcome);
  return HttpServerResponse.redirect(page, { status: 303 });
}).pipe(Effect.catchTag(["SchemaError", "NotFound"], () => answer(404)));

/**
 * Takes a notification. Processors send one again that was not answered with
 * success, so that is said of everything that is done with, and of nothing
 * that could succeed later.
 */
const notified = Effect.gen(function* () {
  const { gateway } = yield* HttpRouter.schemaPathParams(Schema.Struct({ gateway: GatewayName }));
  const { headers, remoteAddress, text, url: path } = yield* HttpServerRequest.HttpServerRequest;
  const body = yield* Effect.provideService(text, HttpIncomingMessage.MaxBodySize, largest);
  const ip = Option.getOrElse(remoteAddress, () => "");
  // The address that the provider was given, with what it put into it, whatever is in front of wsctl.
  const url = new URL(`.${notificationsPath(gateway)}`, (yield* Site).url);
  url.search = new URL(path, url).search;
  yield* Payments.notified(gateway, { url, headers, body }, ip);
  const taken = (yield* Registry).gateway.get(gateway)?.nature.taken ?? null;
  return taken === null ? HttpServerResponse.empty() : HttpServerResponse.text(taken.body, { contentType: taken.type });
}).pipe(
  Effect.catchTags({
    SchemaError: () => answer(404),
    Refused: () => answer(404),
    TooMany: () => answer(429),
    ModuleError: ({ reason }) => answer(reason === "Unreachable" ? 503 : 400),
  }),
);

/** All that the page that hands the browser on runs: it posts its form. */
const posting = "document.forms[0].submit();";

/** How the page looks for the moment that it is seen: its button in the middle, in the letters of the system. */
const look =
  "body{display:grid;place-items:center;min-block-size:100vh;margin:0;font:1rem system-ui,sans-serif}" +
  "button{font:inherit;padding-block:.75rem;padding-inline:1.5rem;border-radius:1.25rem}";

/** What the policy of the page names, so that it runs and shows nothing else. */
const hashOf = (text: string) =>
  Effect.map(
    Digest.Digest.use((digest) => digest.digest(Digest.sha256, new TextEncoder().encode(text))),
    (hash) => `'sha256-${Base64.encode(hash)}'`,
  );

/**
 * Hands the browser on to a page of a processor with the form that it wants
 * posted. The page may only post that form there, and run the one line that
 * does it. A button does the same for whoever runs no scripts.
 */
const forward = Effect.gen(function* () {
  // The note is longer than a part of a path may be.
  const { note } = yield* HttpServerRequest.schemaSearchParams(Schema.Struct({ note: Schema.String }));
  const found = yield* Payments.forwarding(note);
  // A token of the processor is good for a quarter of an hour, and the way to it as long.
  if (Option.isNone(found)) return HttpServerResponse.empty({ status: 410 });
  const { fields, language, url } = found.value;
  const onward = escaped(catalogs[language].invoice.onward);
  const inputs = Array.map(
    Record.toEntries(fields),
    ([name, value]) => `<input type="hidden" name="${escaped(name)}" value="${escaped(value)}">`,
  );
  const document = Array.join(
    [
      `<!doctype html><html lang="${language}"><head><meta charset="utf-8">`,
      `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">`,
      `<title>${onward}</title><style>${look}</style></head>`,
      `<body><form method="post" action="${escaped(url.href)}">${Array.join(inputs, "")}`,
      `<button type="submit">${onward}</button></form><script>${posting}</script></body></html>`,
    ],
    "",
  );
  return HttpServerResponse.text(document, {
    contentType: "text/html; charset=utf-8",
    headers: {
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex",
      "content-security-policy": Array.join(
        [
          "default-src 'none'",
          `script-src ${yield* hashOf(posting)}`,
          `style-src ${yield* hashOf(look)}`,
          `form-action ${url.origin}`,
          "base-uri 'none'",
          "frame-ancestors 'none'",
        ],
        "; ",
      ),
    },
  });
}).pipe(
  Effect.catchTag("SchemaError", () => answer(404)),
  Effect.orDie,
);

export const routes = [
  HttpRouter.route("GET", "/api/payables/:id/return/:gateway", returnedToInvoices),
  HttpRouter.route("POST", "/api/payables/:id/return/:gateway", returnedToInvoices),
  HttpRouter.route("GET", "/api/orders/:id/return/:gateway", returnedToOrder),
  HttpRouter.route("POST", "/api/orders/:id/return/:gateway", returnedToOrder),
  HttpRouter.route("GET", "/api/payment-methods/:side/:id/return/:gateway", kept),
  HttpRouter.route("POST", notificationsPath(":gateway"), notified),
  HttpRouter.route("GET", "/api/forward", forward),
];
