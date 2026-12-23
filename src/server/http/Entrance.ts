import { Duration, Effect, Option, type Redacted } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import type { Realm } from "#domain/Access";
import { Actor } from "#domain/Actor";
import { CurrentVisitor, customerCookie, knownCookie, staffCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Accounts from "../Accounts.ts";
import * as Arrivals from "../Arrivals.ts";
import * as Credentials from "../Credentials.ts";
import * as EntryLinks from "../EntryLinks.ts";
import * as FirstOrders from "../FirstOrders.ts";
import * as Installations from "../Installations.ts";
import { inquiry, office, operation } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";
import { told } from "./Orders.ts";

const cookies = { customer: customerCookie, staff: staffCookie };

/** Has the browser keep the token of a session, for as long as it can last. */
export const keep = Effect.fnUntraced(function* (realm: Realm, token: Redacted.Redacted) {
  const { settings } = yield* office;
  const { total } = Sessions.lifetimeOf(realm, settings);
  yield* HttpApiBuilder.securitySetCookie(cookies[realm], token, { path: "/", sameSite: "lax", maxAge: total });
});

/** With what somebody comes, as their browser tells it. */
const arrival = Effect.gen(function* () {
  const { headers } = yield* HttpServerRequest.HttpServerRequest;
  return yield* Arrivals.read(headers["user-agent"] ?? "", yield* HttpApiBuilder.securityDecode(knownCookie));
});

/** Has the browser keep who has signed in with it, for as long as browsers keep anything. */
const recognise = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const holder = yield* inquiry(Sessions.holderOf(token));
  // Whoever came in by a link has not shown who they are.
  if (Option.isNone(holder) || !(yield* Sessions.isConfirmed(token))) return;
  yield* HttpApiBuilder.securitySetCookie(knownCookie, yield* Arrivals.noted(yield* arrival, holder.value), {
    path: "/",
    sameSite: "lax",
    maxAge: Duration.days(400),
  });
});

/** Does something that begins a session, which says with what somebody came. */
export const arriving = Effect.provideServiceEffect(Arrivals.Arrival, arrival);

const forget = (realm: Realm) =>
  HttpApiBuilder.securitySetCookie(cookies[realm], "", { path: "/", sameSite: "lax", maxAge: 0 });

/** Whoever signs in is a stranger until then, even if the browser still has a session of someone. */
export const asStranger = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentVisitor, ({ ip }) => Effect.provideService(arriving(effect), Actor, { _tag: "Guest", ip }));

/** Ends the session that the browser still has, before it gets another one or none. */
const leave = Effect.fnUntraced(function* (realm: Realm) {
  const token = yield* HttpApiBuilder.securityDecode(cookies[realm]);
  yield* operation(Sessions.end(token));
});

/** Has the browser go on with the session that someone gets, instead of the one that it had. */
export const enter = Effect.fnUntraced(function* (realm: Realm, token: Redacted.Redacted) {
  yield* leave(realm);
  yield* keep(realm, token);
  yield* recognise(token);
});

export const EntranceLive = HttpApiBuilder.group(Api, "entrance", (handlers) =>
  handlers.handleAll({
    register: ({ payload }) =>
      Effect.flatMap(asStranger(Accounts.register(payload)), (token) => enter("customer", token)),
    order: Effect.fnUntraced(function* ({ payload }) {
      const { token, ...placed } = yield* asStranger(FirstOrders.place(payload));
      yield* enter("customer", token);
      return told(placed);
    }),
    signIn: Effect.fnUntraced(function* ({ params: { realm }, payload }) {
      const answer = yield* asStranger(Credentials.signIn(realm, payload));
      if (answer._tag === "SecondStep") return answer;
      yield* enter(realm, answer.token);
      return { _tag: "Entered" } as const;
    }),
    requestPasskey: ({ params: { realm } }) => asStranger(Credentials.requestPasskey(realm)),
    signInWithPasskey: ({ params: { realm }, payload }) =>
      Effect.flatMap(asStranger(Credentials.signInWithPasskey(realm, payload)), (token) => enter(realm, token)),
    confirm: ({ params: { realm }, payload }) =>
      Effect.flatMap(HttpApiBuilder.securityDecode(cookies[realm]), (token) =>
        asStranger(Credentials.confirm(realm, token, payload)),
      ),
    signOut: ({ params: { realm } }) => Effect.andThen(leave(realm), forget(realm)),
    requestReset: ({ params: { realm }, payload }) => asStranger(Credentials.requestReset(realm, payload.email)),
    resetPassword: ({ payload }) => Effect.map(asStranger(Credentials.resetPassword(payload)), (realm) => ({ realm })),
    enter: ({ payload }) =>
      Effect.flatMap(asStranger(operation(EntryLinks.follow(payload.token))), (token) => enter("customer", token)),
    isInstallable: ({ query }) => Installations.isOpenTo(query.token),
    install: ({ payload }) =>
      Effect.flatMap(asStranger(Installations.follow(payload)), (token) => enter("staff", token)),
  }),
);
