import { Duration, Effect, Option, Redacted } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import type { Realm } from "#domain/Access";
import { Actor } from "#domain/Actor";
import { CurrentVisitor, customerCookie, knownCookie, signInCookie, staffCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { SignInAnswer } from "#domain/Credentials";

import * as Accounts from "../Accounts.ts";
import * as Arrivals from "../Arrivals.ts";
import * as Credentials from "../Credentials.ts";
import { beyond } from "../database/Changes.ts";
import * as Entrance from "../Entrance.ts";
import * as EntryLinks from "../EntryLinks.ts";
import * as FirstOrders from "../FirstOrders.ts";
import * as Installations from "../Installations.ts";
import { inquiry, office, operation } from "../Operation.ts";
import * as SecondSteps from "../SecondSteps.ts";
import * as Sessions from "../Sessions.ts";
import * as SignIns from "../SignIns.ts";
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

/** What the browser keeps of a sign-in that is under way. */
export const underWay = HttpApiBuilder.securityDecode(signInCookie);

/** Has the browser keep it for as long as that can take, or forget it. */
export const keepUnderWay = (token: Redacted.Redacted | null) =>
  HttpApiBuilder.securitySetCookie(signInCookie, token ?? "", {
    path: "/",
    sameSite: "lax",
    maxAge: token === null ? 0 : Duration.minutes(15),
  });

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
  yield* keepUnderWay(null);
});

/** Has the browser go on with what somebody has shown: the session, or what comes before it. */
export const goOn = Effect.fnUntraced(function* (
  realm: Realm,
  { answer, token }: { readonly answer: SignInAnswer; readonly token: Redacted.Redacted },
) {
  yield* answer._tag === "Entered" ? enter(realm, token) : keepUnderWay(token);
  return answer;
});

/** Ends the sign-in that is under way in the browser, if there is one. */
const forgetBegun = Effect.flatMap(underWay, (token) =>
  Effect.andThen(operation(SignIns.end(token)), keepUnderWay(null)),
);

export const EntranceLive = HttpApiBuilder.group(Api, "entrance", (handlers) =>
  handlers.handleAll({
    requestAccountCode: ({ payload }) => Effect.flatMap(asStranger(Entrance.requestAccountCode(payload)), keepUnderWay),
    proposeFirstPasskey: () =>
      Effect.flatMap(underWay, (token) => asStranger(inquiry(SecondSteps.proposeFirstPasskey(token)))),
    register: ({ payload }) =>
      Effect.gen(function* () {
        const { codes, token } = yield* asStranger(Accounts.register(yield* underWay, payload));
        yield* enter("customer", token);
        return codes;
      }),
    order: Effect.fnUntraced(function* ({ payload }) {
      const { token, ...placed } = yield* asStranger(FirstOrders.place(payload));
      yield* enter("customer", token);
      return told(placed);
    }),
    signIn: ({ params: { realm }, payload }) =>
      Effect.flatMap(asStranger(Entrance.signIn(realm, payload)), (outcome) => goOn(realm, outcome)),
    begun: Effect.fnUntraced(function* ({ params: { realm } }) {
      const pictured = yield* Entrance.Pictured;
      if (pictured !== null) return pictured;
      const token = yield* underWay;
      if (Redacted.value(token) === "") return { _tag: "Nothing" } as const;
      // What it says of a browser that has begun something is good for some minutes only.
      yield* beyond;
      return yield* inquiry(Entrance.begun(realm, token));
    }),
    forget: () => forgetBegun,
    requestCode: ({ payload }) => Effect.flatMap(asStranger(Entrance.requestCode(payload)), keepUnderWay),
    enterCode: ({ payload: { code } }) =>
      Effect.flatMap(underWay, (token) =>
        Effect.flatMap(asStranger(Entrance.enterCode(token, code)), (outcome) => goOn("customer", outcome)),
      ),
    showSecondStep: ({ params: { realm }, payload }) =>
      Effect.flatMap(underWay, (token) =>
        Effect.flatMap(asStranger(Entrance.showSecondStep(realm, token, payload)), (session) => enter(realm, session)),
      ),
    requestSecondPasskey: ({ params: { realm } }) =>
      Effect.flatMap(underWay, (token) => asStranger(Entrance.requestSecondPasskey(realm, token))),
    // Whether it was let in, and who could do that, changes while the browser waits.
    recovery: ({ params: { realm } }) =>
      Effect.flatMap(underWay, (token) => Effect.andThen(beyond, inquiry(Entrance.recovery(realm, token)))),
    askToBeLetIn: ({ params: { realm } }) =>
      Effect.flatMap(underWay, (token) =>
        Effect.andThen(asStranger(Entrance.askToBeLetIn(realm, token)), keepUnderWay(token)),
      ),
    enterLetIn: ({ params: { realm } }) =>
      Effect.flatMap(underWay, (token) =>
        Effect.flatMap(asStranger(Entrance.enterLetIn(realm, token)), (session) => enter(realm, session)),
      ),
    requestPasskey: ({ params: { realm } }) => asStranger(Entrance.requestPasskey(realm)),
    signInWithPasskey: ({ params: { realm }, payload }) =>
      Effect.flatMap(asStranger(Entrance.signInWithPasskey(realm, payload)), (token) => enter(realm, token)),
    confirm: ({ params: { realm }, payload }) =>
      Effect.flatMap(HttpApiBuilder.securityDecode(cookies[realm]), (token) =>
        asStranger(Entrance.confirm(token, payload)),
      ),
    // Whoever leaves a browser leaves nothing in it that the next one there could finish.
    signOut: ({ params: { realm } }) => Effect.andThen(leave(realm), Effect.andThen(forget(realm), forgetBegun)),
    requestReset: ({ payload: { email } }) => asStranger(Entrance.requestReset(email)),
    passwordLink: ({ query: { token } }) => Effect.andThen(beyond, inquiry(Entrance.passwordLink(token))),
    proposePasskeyInstead: ({ payload: { token } }) =>
      Effect.flatMap(underWay, (begun) => asStranger(inquiry(Entrance.proposePasskeyInstead(token, begun)))),
    resetPassword: ({ payload }) =>
      Effect.gen(function* () {
        const { codes, realm, ...outcome } = yield* asStranger(Entrance.resetPassword(payload, yield* underWay));
        return { answer: yield* goOn(realm, outcome), codes };
      }),
    staffLink: ({ query: { token } }) => Effect.andThen(beyond, inquiry(Entrance.staffLink(token))),
    proposeColleaguePasskey: ({ payload: { token } }) => asStranger(inquiry(Entrance.proposeColleaguePasskey(token))),
    join: ({ payload }) =>
      Effect.gen(function* () {
        const { codes, token } = yield* asStranger(Entrance.join(payload));
        yield* enter("staff", token);
        return codes;
      }),
    keepLink: ({ query: { token } }) => Effect.andThen(beyond, inquiry(Credentials.keepLink(token))),
    keepSecondStep: ({ payload: { token } }) => asStranger(operation(Credentials.keepByLink(token))),
    returnLink: ({ query: { token } }) => Effect.andThen(beyond, inquiry(Credentials.returnLink(token))),
    restoreEmail: ({ payload: { token } }) => Effect.flatMap(asStranger(Entrance.restoreEmail(token)), keepUnderWay),
    entryLinkEnd: ({ query: { token } }) => Effect.andThen(beyond, inquiry(EntryLinks.endOf(token))),
    enter: ({ payload }) =>
      Effect.flatMap(asStranger(operation(EntryLinks.follow(payload.token))), (token) => enter("customer", token)),
    installationLink: ({ query: { token } }) => Installations.linkOf(token),
    examineAdministrator: ({ payload }) => Installations.examine(payload),
    proposeAdministratorPasskey: ({ payload }) => Installations.proposePasskey(payload),
    install: ({ payload }) =>
      Effect.gen(function* () {
        const { codes, token } = yield* asStranger(Installations.follow(payload));
        yield* enter("staff", token);
        return codes;
      }),
  }),
);
