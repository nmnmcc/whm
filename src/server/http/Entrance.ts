import { Duration, Effect, type Redacted } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import type { Realm } from "#domain/Access";
import { Actor } from "#domain/Actor";
import { CurrentVisitor, customerCookie, staffCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Accounts from "../Accounts.ts";
import * as Credentials from "../Credentials.ts";
import { operation } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";

const cookies = { customer: customerCookie, staff: staffCookie };

/** Has the browser keep the token of a session, for as long as the longest one can last. */
export const keep = (realm: Realm, token: Redacted.Redacted) =>
  HttpApiBuilder.securitySetCookie(cookies[realm], token, {
    path: "/",
    sameSite: "lax",
    maxAge: realm === "staff" ? Duration.days(7) : Duration.days(90),
  });

const forget = (realm: Realm) =>
  HttpApiBuilder.securitySetCookie(cookies[realm], "", { path: "/", sameSite: "lax", maxAge: 0 });

/** Whoever signs in is a stranger until then, even if the browser still has a session of someone. */
export const asStranger = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentVisitor, ({ ip }) => Effect.provideService(effect, Actor, { _tag: "Guest", ip }));

/** Ends the session that the browser still has, before it gets another one or none. */
const leave = Effect.fnUntraced(function* (realm: Realm) {
  const token = yield* HttpApiBuilder.securityDecode(cookies[realm]);
  yield* operation(Sessions.end(token));
});

/** Has the browser go on with the session that someone gets, instead of the one that it had. */
export const enter = Effect.fnUntraced(function* <E, R>(
  realm: Realm,
  entering: Effect.Effect<Redacted.Redacted, E, R>,
) {
  const token = yield* entering;
  yield* leave(realm);
  yield* keep(realm, token);
});

export const EntranceLive = HttpApiBuilder.group(Api, "entrance", (handlers) =>
  handlers.handleAll({
    register: ({ payload }) => enter("customer", asStranger(Accounts.register(payload))),
    signIn: ({ params: { realm }, payload }) => enter(realm, asStranger(Credentials.signIn(realm, payload))),
    signOut: ({ params: { realm } }) => Effect.andThen(leave(realm), forget(realm)),
    requestReset: ({ params: { realm }, payload }) => asStranger(Credentials.requestReset(realm, payload.email)),
    resetPassword: ({ payload }) => Effect.map(asStranger(Credentials.resetPassword(payload)), (realm) => ({ realm })),
    verifyEmail: ({ payload }) => asStranger(operation(Credentials.verifyEmail(payload.token))),
  }),
);
