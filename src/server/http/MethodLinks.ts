/** What somebody does who leaves a payment method for a customer with a link, and their way back from the provider. */
import { Effect, Predicate, Record, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Actor } from "#domain/Actor";
import { Api } from "#domain/api/Api";
import { GatewayName } from "#domain/Modules";
import { secretParam } from "#domain/SecretAddress";

import * as MethodLinks from "../MethodLinks.ts";
import { inquiry } from "../Operation.ts";
import { methodLinkPage } from "../Site.ts";
import { summarized } from "./Elsewhere.ts";
import { answer, holdNote, outcomeAfter, takeNote, visitor } from "./Gateways.ts";

export const MethodLinksLive = HttpApiBuilder.group(Api, "methodLinks", (handlers) =>
  handlers.handleAll({
    view: ({ params }) => inquiry(MethodLinks.look(params.token)),
    keep: ({ params, payload }) =>
      summarized(MethodLinks.begin(params.token, payload.gateway)).pipe(
        Effect.flatMap(({ begun, note }) => Effect.as(holdNote(note), begun)),
      ),
  }),
);

/** Sends whoever comes back from a provider to the page of the link, which says what became of the payment method. */
const returned = Effect.gen(function* () {
  const { gateway, token } = yield* HttpRouter.schemaPathParams(
    Schema.Struct({ token: Schema.RedactedFromValue(Schema.String), gateway: GatewayName }),
  );
  const { ip } = yield* visitor;
  const parameters = Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const outcome = yield* MethodLinks.returned(token, gateway, parameters, yield* takeNote).pipe(
    Effect.catchTags(outcomeAfter),
    Effect.provideService(Actor, { _tag: "Guest", ip }),
  );
  const page = yield* methodLinkPage(token);
  page.searchParams.set("kept", outcome);
  return HttpServerResponse.redirect(page, { status: 303 });
}).pipe(Effect.catchTag(["SchemaError", "NotFound"], () => answer(404)));

export const routes = [
  HttpRouter.route("GET", "/api/method-links/:token/return/:gateway", returned, { redactedParams: [secretParam] }),
];
