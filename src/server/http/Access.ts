/** Finds out who calls the API, and lets them do what they may. */
import { Array, Context, Effect, Layer, Option, Predicate, Redacted } from "effect";
import type { Digest } from "effect/crypto";
import { HttpRouter, HttpServerRequest } from "effect/http";
import { HttpApiBuilder, type HttpApiEndpoint, type HttpApiGroup } from "effect/http-api";
import type { RateLimiter } from "effect/persistence";

import { type CustomerNeed, type CustomerSession, mayAccess, personIn } from "#domain/Access";
import { Actor, type ActorKind } from "#domain/Actor";
import {
  CurrentCustomer,
  CurrentPerson,
  CurrentStaff,
  CurrentUser,
  CurrentVisitor,
  customerCookie,
  Confirmed,
  CustomerAccess,
  CustomerInPerson,
  HumanCheck,
  needOfCustomer,
  needOfStaff,
  ProvenHuman,
  SameOrigin,
  SessionToken,
  StaffAccess,
  StaffCaller,
  StaffIdentity,
  StaffInPerson,
  UserAccess,
  VisitorAccess,
  WhileLooking,
  WithinWebsite,
} from "#domain/api/Access";
import { proofHeader } from "#domain/Captcha";
import { Forbidden, NotFound, Unauthorized, Unconfirmed } from "#domain/Errors";
import { grants, type Need, onlyLooks } from "#domain/Permission";
import type { Person } from "#domain/Person";

import { inPerson } from "../Actor.ts";
import * as Captcha from "../Captcha.ts";
import type { Database } from "../database/Database.ts";
import { OwnSession } from "../Logins.ts";
import type { Http } from "../modules/Http.ts";
import * as Reach from "../Reach.ts";
import type { Vault } from "../security/Vault.ts";
import * as Sessions from "../Sessions.ts";
import { Site } from "../Site.ts";
import * as Staff from "../Staff.ts";
import type { Tallies } from "../Tallies.ts";
import { byStranger, once } from "./Once.ts";
import { address } from "./Whence.ts";

const changesNothing = ["GET", "HEAD", "OPTIONS"];

interface Called {
  readonly endpoint: HttpApiEndpoint.Top;
  readonly group: HttpApiGroup.Top;
}

/** What an endpoint says of itself comes before what its group says of all. */
const annotationsOf = ({ endpoint, group }: Called) => Context.merge(group.annotations, endpoint.annotations);

/** Nobody has the empty credential, which stands for none. */
const given = <A, E, R>(credential: Redacted.Redacted, find: Effect.Effect<Option.Option<A>, E, R>) =>
  Redacted.value(credential) === "" ? Effect.succeedNone : find;

/** Runs effects in the middlewares, which must not need anything, with what they need. */
const withServices = Effect.map(
  Effect.context<Database | Digest.Digest>(),
  (services) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.provideContext(effect, services),
);

const staffIdentity = Layer.effect(
  StaffIdentity,
  Effect.map(withServices, (supplied) =>
    StaffIdentity.of({
      staffSession: (httpEffect, { credential: token }) =>
        Effect.gen(function* () {
          const ip = yield* address;
          const found = yield* supplied(given(token, Sessions.staffOf(token, ip)));
          if (Option.isNone(found)) return yield* new Unauthorized();
          const call = { session: found.value, token, program: null, ip };
          return yield* Effect.provideService(httpEffect, StaffCaller, call);
        }),
      key: (httpEffect, { credential: key }) =>
        Effect.gen(function* () {
          if (Redacted.value(key) === "") return yield* new Unauthorized();
          const ip = yield* address;
          const known = yield* supplied(Staff.ofKey(key, ip));
          return yield* Effect.provideService(httpEffect, StaffCaller, { ...known, token: null, ip });
        }),
    }),
  ),
);

/** One and the same caller has this for all calls: the token of the session, or the ID of the key. */
const callerOf = ({ program, token }: StaffCaller["Service"]) =>
  program === null ? token : Redacted.make(program.keyId);

const staffAccess = Layer.effect(
  StaffAccess,
  Effect.map(
    once,
    (onlyOnce) => (httpEffect, called) =>
      Effect.gen(function* () {
        const call = yield* StaffCaller;
        const { id, looksAs, needsSecondStep, permissions } = call.session;
        const annotations = annotationsOf(called);
        const onlyReads = Array.contains(changesNothing, called.endpoint.method);
        const need = Option.getOrElse(needOfStaff(called.endpoint.method, annotations), () => []);
        // Who has to set up a second step does nothing else before.
        if (need !== "self" && needsSecondStep) return yield* new Forbidden({ why: "second_step" });
        if (need !== "self" && need !== "any" && !Array.some(need, (each) => grants(permissions, each)))
          return yield* new Forbidden({ why: "permission", needs: need });
        // What everybody may do for themselves needs no permission, but it changes something all the same.
        const isIdle = call.program !== null && onlyLooks(call.program.permissions);
        if (isIdle && !onlyReads) return yield* new Forbidden({ why: "read_only" });
        if (looksAs !== null && !onlyReads && !Context.get(annotations, WhileLooking))
          return yield* new Forbidden({ why: "looks_as_role" });
        return yield* onlyOnce(callerOf(call), httpEffect).pipe(
          Effect.provideService(CurrentStaff, call),
          Effect.provideService(SessionToken, call.token),
          Effect.provideService(OwnSession, call.token),
          Effect.provideService(Actor, {
            _tag: "Admin",
            id,
            ip: call.ip,
            program: call.program,
            looksAsId: looksAs?.id ?? null,
            errand: null,
          }),
        );
      }),
  ),
);

/** Who the log says did it: an administrator who is there for a customer stays one. */
const actorOf = (session: CustomerSession, ip: string): ActorKind => {
  const { as, errand } = session;
  const contactId = as._tag === "Contact" ? as.id : null;
  if (errand === null) return { _tag: "User", id: personIn(session), contactId, ip };
  const { id, mayChange, staff } = errand;
  return { ...inPerson(staff.id, ip), errand: { id, contactId, mayChange } };
};

/**
 * Makes sure that staff who only look change nothing in the account of a customer. What concerns nobody's account, such
 * as signing out, says so by itself.
 */
const mayLook = ({ errand }: CustomerSession, called: Called) =>
  errand === null ||
  errand.mayChange ||
  Array.contains(changesNothing, called.endpoint.method) ||
  Context.get(annotationsOf(called), WhileLooking)
    ? Effect.void
    : new Forbidden({ why: "looks_only" });

/** Makes sure that whoever is in an account may do there what needs `need`. */
export const admitted = (session: CustomerSession, need: CustomerNeed) =>
  mayAccess(session, need)
    ? Effect.void
    : need === "self"
      ? new Forbidden({ why: "in_person" })
      : need === "owner"
        ? new Forbidden({ why: "owner" })
        : new Forbidden({ why: "permission", ...(need === "whole" ? {} : { needs: [need] }) });

/** How far somebody gets, if that is not all of the account. */
const limitOf = ({ as, website }: CustomerSession) =>
  as._tag === "Contact" && website !== null ? { website, contactId: as.id } : null;

/** Makes sure that what a call is about belongs to the website that somebody is limited to, if they are. */
const withinWebsite = Effect.fnUntraced(function* (session: CustomerSession, called: Called) {
  if (session.website === null) return undefined;
  const way = Context.getOption(annotationsOf(called), WithinWebsite);
  if (Option.isNone(way)) return yield* new Forbidden({ why: "permission" });
  if (way.value === "itself") return undefined;
  const isTheirs = yield* Reach.holds(session.id, way.value, yield* HttpRouter.params).pipe(
    Effect.provideService(Reach.OnlyWebsite, limitOf(session)),
  );
  return isTheirs ? undefined : yield* new NotFound();
});

const customerAccess = Layer.effect(
  CustomerAccess,
  Effect.map(Effect.all([withServices, once]), ([supplied, onlyOnce]) =>
    CustomerAccess.of({
      customerSession: (httpEffect, { credential: token, ...called }) =>
        Effect.gen(function* () {
          const ip = yield* address;
          const found = yield* supplied(given(token, Sessions.customerOf(token, ip)));
          if (Option.isNone(found)) return yield* new Unauthorized();
          const session = found.value;
          const need = Option.getOrNull(needOfCustomer(called.endpoint.method, annotationsOf(called)));
          if (Predicate.isNull(need)) return yield* new Forbidden({ why: "permission" });
          yield* admitted(session, need);
          yield* mayLook(session, called);
          // Nobody gets in or out because of staff who are there for a customer, nor may do more or less.
          if (session.errand !== null && need === "contacts" && !Array.contains(changesNothing, called.endpoint.method))
            return yield* new Forbidden({ why: "in_person" });
          const actor = actorOf(session, ip);
          yield* supplied(withinWebsite(session, called)).pipe(Effect.provideService(Actor, actor));
          return yield* onlyOnce(token, httpEffect).pipe(
            Effect.provideService(CurrentCustomer, { session, token, ip }),
            Effect.provideService(SessionToken, token),
            Effect.provideService(OwnSession, token),
            Effect.provideService(Actor, actor),
            Effect.provideService(Reach.OnlyWebsite, limitOf(session)),
          );
        }),
    }),
  ),
);

const visitorAccess = Layer.effect(
  VisitorAccess,
  Effect.map(
    Effect.all([withServices, once]),
    ([supplied, onlyOnce]) =>
      (httpEffect, called) =>
        Effect.gen(function* () {
          const token = yield* HttpApiBuilder.securityDecode(customerCookie);
          const ip = yield* address;
          const customer = Option.getOrNull(yield* supplied(given(token, Sessions.customerOf(token, ip))));
          yield* Predicate.isNull(customer) ? byStranger : mayLook(customer, called);
          return yield* (Predicate.isNull(customer) ? httpEffect : onlyOnce(token, httpEffect)).pipe(
            Effect.provideService(CurrentVisitor, { customer, ip }),
            Effect.provideService(OwnSession, Predicate.isNull(customer) ? null : token),
            Effect.provideService(Actor, Predicate.isNull(customer) ? { _tag: "Guest", ip } : actorOf(customer, ip)),
            Effect.provideService(Reach.OnlyWebsite, Predicate.isNull(customer) ? null : limitOf(customer)),
          );
        }),
  ),
);

const staffInPerson = Layer.succeed(StaffInPerson, (httpEffect) =>
  Effect.gen(function* () {
    const { session, token } = yield* CurrentStaff;
    if (Predicate.isNull(token)) return yield* new Forbidden({ why: "in_person" });
    return yield* Effect.provideService(httpEffect, CurrentPerson, {
      person: { _tag: "Admin", id: session.id },
      token,
    });
  }),
);

const customerInPerson = Layer.succeed(CustomerInPerson, (httpEffect) =>
  Effect.gen(function* () {
    const { session, token } = yield* CurrentCustomer;
    if (session.errand !== null) return yield* new Forbidden({ why: "in_person" });
    const person: Person = { _tag: "User", id: personIn(session) };
    return yield* Effect.provideService(httpEffect, CurrentPerson, { person, token });
  }),
);

const userAccess = Layer.effect(
  UserAccess,
  Effect.map(Effect.all([withServices, once]), ([supplied, onlyOnce]) =>
    UserAccess.of({
      customerSession: (httpEffect, { credential: token }) =>
        Effect.gen(function* () {
          const found = yield* supplied(given(token, Sessions.userOf(token)));
          if (Option.isNone(found)) return yield* new Unauthorized();
          const session = found.value;
          const { id } = session;
          const ip = yield* address;
          return yield* onlyOnce(token, httpEffect).pipe(
            Effect.provideService(CurrentUser, { session, token, ip }),
            Effect.provideService(SessionToken, token),
            Effect.provideService(OwnSession, token),
            Effect.provideService(CurrentPerson, { person: { _tag: "User", id }, token }),
            Effect.provideService(Actor, { _tag: "User", id, contactId: null, ip }),
          );
        }),
    }),
  ),
);

const confirmed = Layer.effect(
  Confirmed,
  Effect.map(
    withServices,
    (supplied) => (httpEffect) =>
      Effect.gen(function* () {
        const token = yield* SessionToken;
        const actor = yield* Actor;
        // Staff are not the customer for whom they are there, whatever they show.
        if (actor._tag === "Admin" && actor.errand !== null) return yield* new Forbidden({ why: "in_person" });
        // Whoever made the key of a program has shown who they are for that.
        const isShown = Predicate.isNull(token) || (yield* supplied(Sessions.isConfirmed(token)));
        return isShown ? yield* httpEffect : yield* new Unconfirmed();
      }),
  ),
);

/**
 * Browsers tell from where a request comes. One that does not tell is no
 * browser or an old one, and without cookies there is nothing to abuse.
 */
const isOwn = ({ headers, method }: HttpServerRequest.HttpServerRequest, origin: string): boolean => {
  if (Array.contains(changesNothing, method)) return true;
  const site = headers["sec-fetch-site"];
  if (site !== undefined) return site === "same-origin";
  const from = headers["origin"];
  return from === undefined ? headers["cookie"] === undefined : from === origin;
};

const sameOrigin = Layer.effect(
  SameOrigin,
  Effect.map(
    Site,
    ({ url }) =>
      (httpEffect) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          return isOwn(request, url.origin) ? yield* httpEffect : yield* new Forbidden({ why: "other_site" });
        }),
  ),
);

/** Lets through where a person has to show that they are one, if they have. */
const humanCheck = Layer.effect(
  HumanCheck,
  Effect.map(
    Effect.context<Database | Digest.Digest | Vault | Http | RateLimiter.RateLimiter | Tallies>(),
    (services) => (httpEffect, called) =>
      Effect.gen(function* () {
        const places = Context.getOption(annotationsOf(called), ProvenHuman);
        if (Option.isSome(places)) {
          const { headers } = yield* HttpServerRequest.HttpServerRequest;
          const actor = yield* Actor;
          yield* Effect.provideContext(Captcha.check(places.value, actor, headers[proofHeader]), services);
        }
        return yield* httpEffect;
      }),
  ),
);

/** Makes sure that an administrator may do what they ask for, where that needs more than the call by itself. */
export const permitted = Effect.fnUntraced(function* (...needs: ReadonlyArray<Need>) {
  const { session } = yield* CurrentStaff;
  const lacking = Array.findFirst(needs, (needed) => !grants(session.permissions, needed));
  if (Option.isSome(lacking)) return yield* new Forbidden({ why: "permission", needs: [lacking.value] });
  return session;
});

export const layer = Layer.mergeAll(
  staffIdentity,
  staffAccess,
  staffInPerson,
  customerAccess,
  customerInPerson,
  userAccess,
  confirmed,
  visitorAccess,
  sameOrigin,
  humanCheck,
);
