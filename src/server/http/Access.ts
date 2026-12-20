/** Finds out who calls the API, and lets them do what they may. */
import { Array, Context, Effect, Layer, Option, Predicate, Redacted } from "effect";
import type { Digest } from "effect/crypto";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder, type HttpApiEndpoint, type HttpApiGroup } from "effect/http-api";

import { type CustomerSession, grants, mayAccess } from "#domain/Access";
import { Actor, type ActorKind } from "#domain/Actor";
import {
  CurrentCustomer,
  CurrentPerson,
  CurrentStaff,
  CurrentVisitor,
  customerCookie,
  CustomerAccess,
  CustomerInPerson,
  NeedsOfCustomer,
  NeedsOfStaff,
  SameOrigin,
  StaffAccess,
  StaffCaller,
  StaffIdentity,
  StaffInPerson,
  VisitorAccess,
} from "#domain/api/Access";
import { Forbidden, Unauthorized } from "#domain/Errors";
import type { Person } from "#domain/Person";

import type { Database } from "../database/Database.ts";
import * as Sessions from "../Sessions.ts";
import { Site } from "../Site.ts";
import * as Staff from "../Staff.ts";

interface Called {
  readonly endpoint: HttpApiEndpoint.Top;
  readonly group: HttpApiGroup.Top;
}

const needOf = <I, S>(need: Context.Key<I, S>, { endpoint, group }: Called): Option.Option<S> =>
  Option.orElse(Context.getOption(endpoint.annotations, need), () => Context.getOption(group.annotations, need));

const address = Effect.map(HttpServerRequest.HttpServerRequest, ({ remoteAddress }) =>
  Option.getOrElse(remoteAddress, () => ""),
);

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
          const found = yield* supplied(given(token, Sessions.staffOf(token)));
          if (Option.isNone(found)) return yield* new Unauthorized();
          const call = { session: found.value, token, ip: yield* address };
          return yield* Effect.provideService(httpEffect, StaffCaller, call);
        }),
      key: (httpEffect, { credential: key }) =>
        Effect.gen(function* () {
          const ip = yield* address;
          const found = yield* supplied(given(key, Staff.ofKey(key, ip)));
          if (Option.isNone(found)) return yield* new Unauthorized();
          return yield* Effect.provideService(httpEffect, StaffCaller, { session: found.value, token: null, ip });
        }),
    }),
  ),
);

const staffAccess = Layer.succeed(StaffAccess, (httpEffect, called) =>
  Effect.gen(function* () {
    const call = yield* StaffCaller;
    const { id, permissions } = call.session;
    const isAllowed = Option.exists(
      needOf(NeedsOfStaff, called),
      (need) =>
        need === "any" ||
        (Predicate.isString(need)
          ? grants(permissions, need)
          : Array.some(need.oneOf, (each) => grants(permissions, each))),
    );
    if (!isAllowed) return yield* new Forbidden();
    return yield* httpEffect.pipe(
      Effect.provideService(CurrentStaff, call),
      Effect.provideService(Actor, { _tag: "Admin", id, ip: call.ip }),
    );
  }),
);

/** Who the log says did it: an administrator who acts for a customer stays one. */
const actorOf = ({ as, id }: CustomerSession, ip: string): ActorKind =>
  as._tag === "Staff"
    ? { _tag: "Admin", id: as.id, ip }
    : { _tag: "Customer", id, contactId: as._tag === "Contact" ? as.id : null, ip };

const customerAccess = Layer.effect(
  CustomerAccess,
  Effect.map(withServices, (supplied) =>
    CustomerAccess.of({
      customerSession: (httpEffect, { credential: token, ...called }) =>
        Effect.gen(function* () {
          const found = yield* supplied(given(token, Sessions.customerOf(token)));
          if (Option.isNone(found)) return yield* new Unauthorized();
          const session = found.value;
          const isAllowed = Option.exists(needOf(NeedsOfCustomer, called), (need) => mayAccess(session, need));
          if (!isAllowed) return yield* new Forbidden();
          const ip = yield* address;
          return yield* httpEffect.pipe(
            Effect.provideService(CurrentCustomer, { session, token, ip }),
            Effect.provideService(Actor, actorOf(session, ip)),
          );
        }),
    }),
  ),
);

const visitorAccess = Layer.effect(
  VisitorAccess,
  Effect.map(
    withServices,
    (supplied) => (httpEffect) =>
      Effect.gen(function* () {
        const token = yield* HttpApiBuilder.securityDecode(customerCookie);
        const ip = yield* address;
        const customer = Option.getOrNull(yield* supplied(given(token, Sessions.customerOf(token))));
        return yield* httpEffect.pipe(
          Effect.provideService(CurrentVisitor, { customer, ip }),
          Effect.provideService(Actor, Predicate.isNull(customer) ? { _tag: "Guest", ip } : actorOf(customer, ip)),
        );
      }),
  ),
);

const staffInPerson = Layer.succeed(StaffInPerson, (httpEffect) =>
  Effect.gen(function* () {
    const { session, token } = yield* CurrentStaff;
    if (Predicate.isNull(token)) return yield* new Forbidden();
    return yield* Effect.provideService(httpEffect, CurrentPerson, {
      person: { _tag: "Admin", id: session.id },
      token,
    });
  }),
);

const customerInPerson = Layer.succeed(CustomerInPerson, (httpEffect) =>
  Effect.gen(function* () {
    const {
      session: { as, id },
      token,
    } = yield* CurrentCustomer;
    if (as._tag === "Staff") return yield* new Forbidden();
    const person: Person =
      as._tag === "Contact" ? { _tag: "Contact", id: as.id, customerId: id } : { _tag: "Customer", id };
    return yield* Effect.provideService(httpEffect, CurrentPerson, { person, token });
  }),
);

const changesNothing = ["GET", "HEAD", "OPTIONS"];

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
          return isOwn(request, url.origin) ? yield* httpEffect : yield* new Forbidden();
        }),
  ),
);

export const layer = Layer.mergeAll(
  staffIdentity,
  staffAccess,
  staffInPerson,
  customerAccess,
  customerInPerson,
  visitorAccess,
  sameOrigin,
);
