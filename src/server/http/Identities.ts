import { Duration, Effect, Option, Redacted } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentUser, customerCookie, elsewhereCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Connections from "../Connections.ts";
import * as FirstOrders from "../FirstOrders.ts";
import * as Identities from "../Identities.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";
import * as SignInServices from "../SignInServices.ts";
import { explained } from "./Elsewhere.ts";
import { asStranger, enter, goOn, keepUnderWay, underWay } from "./Entrance.ts";
import { told } from "./Orders.ts";

/** The note that the browser has brought back, if any. */
const note = Effect.map(HttpApiBuilder.securityDecode(elsewhereCookie), (token) => {
  const text = Redacted.value(token);
  return text === "" ? null : text;
});

/** Has the browser keep a note until it comes back, or forget it. Nobody else sends it along. */
const keep = (text: string | null) =>
  HttpApiBuilder.securitySetCookie(elsewhereCookie, text ?? "", {
    path: "/",
    sameSite: "strict",
    maxAge: text === null ? 0 : Duration.minutes(15),
  });

/** Whoever is signed in already, as only they may connect an account there to themselves. */
const signedIn = Effect.gen(function* () {
  const token = yield* HttpApiBuilder.securityDecode(customerCookie);
  const session = yield* Sessions.userOf(token);
  return Option.getOrNull(Option.map(session, ({ id }) => id));
});

export const ElsewhereLive = HttpApiBuilder.group(Api, "elsewhere", (handlers) =>
  handlers.handleAll({
    setOut: ({ params, payload }) =>
      Effect.flatMap(asStranger(Identities.setOut(params.slug, payload.next)), ({ note: text, url }) =>
        Effect.as(keep(text), { url }),
      ),
    arrive: ({ params, payload }) =>
      Effect.gen(function* () {
        const userId = yield* signedIn;
        const { answer, begun, passed, ...kept } = yield* asStranger(
          Identities.arrive(yield* note, params.slug, payload, userId),
        );
        yield* keep(kept.note);
        if (passed !== null) yield* goOn("customer", passed);
        if (begun !== null) yield* keepUnderWay(begun);
        return answer;
      }),
    newcomer: () => Effect.flatMap(note, (text) => inquiry(Identities.newcomer(text))),
    register: ({ payload }) =>
      Effect.gen(function* () {
        const { next, token } = yield* asStranger(Identities.register(yield* underWay, yield* note, payload));
        yield* keep(null);
        yield* enter("customer", token);
        return { next };
      }),
    order: ({ payload }) =>
      Effect.gen(function* () {
        const { token, ...placed } = yield* asStranger(FirstOrders.placeFromElsewhere(yield* note, payload));
        yield* keep(null);
        yield* enter("customer", token);
        return told(placed);
      }),
  }),
);

export const OwnIdentitiesLive = HttpApiBuilder.group(Api, "identities", (handlers) =>
  handlers.handleAll({
    list: () => Effect.flatMap(CurrentUser, ({ session }) => inquiry(Identities.own(session.id))),
    connect: ({ params }) =>
      Effect.gen(function* () {
        const { session } = yield* CurrentUser;
        const { note: text, url } = yield* Identities.setOutToConnect(session.id, params.slug);
        yield* keep(text);
        return { url };
      }),
    join: () =>
      Effect.gen(function* () {
        const { session } = yield* CurrentUser;
        const answer = yield* operation(Identities.join(session.id, yield* note));
        yield* keep(null);
        return answer;
      }),
    disconnect: ({ params }) =>
      Effect.flatMap(CurrentUser, ({ session }) => operation(Identities.disconnect(session.id, params.slug))),
  }),
);

export const IdentityProvidersLive = HttpApiBuilder.group(Api, "identityProviders", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Identities.providers),
    get: ({ params }) => inquiry(Connections.signIn(params.id)),
    people: ({ params, query }) => inquiry(SignInServices.people(params.id, query)),
    add: ({ payload }) => explained(Identities.addProvider(payload)),
    edit: ({ params, payload }) => explained(Identities.editProvider(params.id, payload)),
    offer: ({ params }) => operation(SignInServices.offer(params.id)),
    withdraw: ({ params, payload }) => operation(SignInServices.withdraw(params.id, payload)),
    remove: ({ params }) => operation(Identities.removeProvider(params.id)),
  }),
);
