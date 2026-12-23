import { Duration, Effect, type Redacted } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import type { Realm } from "#domain/Access";
import { Actor } from "#domain/Actor";
import { CurrentVisitor, customerCookie, staffCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import * as Accounts from "../Accounts.ts";
import * as Credentials from "../Credentials.ts";
import * as EntryLinks from "../EntryLinks.ts";
import * as FirstOrders from "../FirstOrders.ts";
import * as Installations from "../Installations.ts";
import { operation } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";
import { told } from "./Orders.ts";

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
export const enter = Effect.fnUntraced(function* (realm: Realm, token: Redacted.Redacted) {
  yield* leave(realm);
  yield* keep(realm, token);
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
