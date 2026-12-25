/**
 * Who may call which part of the API. One that does not say what it needs is
 * closed to everyone.
 */
import { Context, Option, Predicate, type Redacted } from "effect";
import { HttpApiError, HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";

import type { CustomerNeed, CustomerSession, StaffSession, UserSession } from "../Access.ts";
import type { Actor, ActorKind } from "../Actor.ts";
import type { CaptchaPlace } from "../Captcha.ts";
import { Forbidden, NotFound, Refused, Reused, Unauthorized, Unconfirmed, Unproven } from "../Errors.ts";
import type { Need, Permission } from "../Permission.ts";
import type { Person } from "../Person.ts";

/** One of several is enough. What is `self` is about the administrators themselves, and the first that they get to. */
type StaffNeed = Need | { readonly oneOf: ReadonlyArray<Permission> } | "any" | "self";

/** What an administrator needs to call an endpoint. */
export class NeedsOfStaff extends Context.Service<NeedsOfStaff, StaffNeed>()("wsctl/api/NeedsOfStaff") {}

/**
 * Whether staff can call it who only look, although it is no `GET`: whoever looks at everything as another role would,
 * and whoever is in the account of a customer to look. It changes nothing that they look at.
 */
export const WhileLooking = Context.Reference<boolean>("wsctl/api/WhileLooking", { defaultValue: () => false });

/** What an administrator needs to look at what a group is about. Whatever does more than that says by itself what it needs. */
export class AreaOfStaff extends Context.Service<AreaOfStaff, StaffNeed>()("wsctl/api/AreaOfStaff") {}

/** What a call needs by the annotations that apply to it. What the whole group is about is enough only to look. */
const needOf =
  <Self, Area, Needs>(needs: Context.Key<Self, Needs>, area: Context.Key<Area, Needs>) =>
  (method: string, annotations: Context.Context<never>): Option.Option<Needs> =>
    Option.orElse(Context.getOption(annotations, needs), () =>
      method === "GET" ? Context.getOption(annotations, area) : Option.none(),
    );

const needsOfStaff = needOf(NeedsOfStaff, AreaOfStaff);

/** What a call needs of an administrator, by its method and the annotations that apply to it. */
export const needOfStaff = (
  method: string,
  annotations: Context.Context<never>,
): Option.Option<ReadonlyArray<Need> | "any" | "self"> =>
  Option.map(needsOfStaff(method, annotations), (needs) =>
    needs === "any" || needs === "self" ? needs : Predicate.isString(needs) ? [needs] : needs.oneOf,
  );

/** What someone who is signed in needs to call an endpoint. Administrators who act for the customer count as the owner. */
export class NeedsOfCustomer extends Context.Service<NeedsOfCustomer, CustomerNeed>()("wsctl/api/NeedsOfCustomer") {}

/** What someone needs to look at what a group is about. Whatever does more than that says by itself what it needs. */
export class AreaOfCustomer extends Context.Service<AreaOfCustomer, CustomerNeed>()("wsctl/api/AreaOfCustomer") {}

/** What a call needs of whoever is signed in to an account, by its method and the annotations that apply to it. */
export const needOfCustomer = needOf(NeedsOfCustomer, AreaOfCustomer);

/**
 * How a call keeps to the one website that somebody may be limited to. Its address names a record that has to belong to
 * the website, or the website itself, or the call sees to it by itself, such as one that answers with a list. One that
 * does not say how is closed to them.
 */
export class WithinWebsite extends Context.Service<
  WithinWebsite,
  "domain" | "itself" | "project" | "service" | "ticket" | "website"
>()("wsctl/api/WithinWebsite") {}

/** Browsers take these cookies only over an encrypted connection, and only for this host. */
export const customerCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-customer" });
export const staffCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-staff" });
/** What a browser keeps of who has signed in with it before. It lets nobody in. */
export const knownCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-known" });
/** What a browser keeps between the first step of signing in and the session. */
export const signInCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-sign-in" });
/** What a browser keeps while it signs in at another service. */
export const elsewhereCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-elsewhere" });
/** What a browser keeps while a payment method is given at a payment provider. */
export const keepingCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-keeping" });

/**
 * With this the pages say how many seconds ago somebody last did something in their window, as they also ask while nobody
 * is there. A call without it is one that somebody has just made.
 */
export const idleHeader = "wsctl-idle";

/**
 * With this the pages say which account they show. Somebody may have several open beside each other, and a page never
 * reads or changes anything in another one than its own. A call without it is about the account that was chosen last.
 */
export const accountHeader = "wsctl-account";
/** The part of an address that says the same: that of a page, or of what a page loads or a mail leads to. */
export const accountInAddress = "account";

interface Call {
  /** The address that the call comes from. */
  readonly ip: string;
}

type Program = NonNullable<Extract<ActorKind, { readonly _tag: "Admin" }>["program"]>;

/** An administrator calls with the token of their session, or a program does for them with its key. */
type StaffCall = Call & { readonly session: StaffSession } & (
    | { readonly token: Redacted.Redacted; readonly program: null }
    | { readonly token: null; readonly program: Program }
  );

/** The administrator who calls, whatever they may do. */
export class StaffCaller extends Context.Service<StaffCaller, StaffCall>()("wsctl/api/StaffCaller") {}

/** The administrator who calls, and may. */
export class CurrentStaff extends Context.Service<CurrentStaff, StaffCall>()("wsctl/api/CurrentStaff") {}

export class CurrentCustomer extends Context.Service<
  CurrentCustomer,
  Call & { readonly session: CustomerSession; readonly token: Redacted.Redacted }
>()("wsctl/api/CurrentCustomer") {}

/** Someone who is signed in on the side of customers, whether or not they have chosen an account. */
export class CurrentUser extends Context.Service<
  CurrentUser,
  Call & { readonly session: UserSession; readonly token: Redacted.Redacted }
>()("wsctl/api/CurrentUser") {}

/** Whoever looks at the site, and their session if they are signed in to an account. */
export class CurrentVisitor extends Context.Service<
  CurrentVisitor,
  Call & { readonly customer: CustomerSession | null }
>()("wsctl/api/CurrentVisitor") {}

/** The token of the session that a call comes with. A program has none, and shows its key each time. */
export class SessionToken extends Context.Service<SessionToken, Redacted.Redacted | null>()("wsctl/api/SessionToken") {}

/** Someone who calls in person: neither a program, nor an administrator in the place of a customer. */
export class CurrentPerson extends Context.Service<
  CurrentPerson,
  { readonly person: Person; readonly token: Redacted.Redacted }
>()("wsctl/api/CurrentPerson") {}

/**
 * How a call is refused that has a key of its own, by which wsctl does once
 * what a program asks for several times: another with the key is still being
 * worked on, or was for something else, or wsctl cannot tell whose the key is.
 */
const repeated = [Refused, Reused, HttpApiError.BadRequestProblem];

/**
 * Finds out which administrator calls.
 *
 * @effect-expect-leaking HttpServerRequest | ParsedSearchParams | RouteContext
 */
export class StaffIdentity extends HttpApiMiddleware.Service<StaffIdentity, { provides: StaffCaller }>()(
  "wsctl/api/StaffIdentity",
  { error: [Unauthorized, Forbidden], security: { staffSession: staffCookie, key: HttpApiSecurity.bearer } },
) {}

/** Lets administrators call what their role grants. */
export class StaffAccess extends HttpApiMiddleware.Service<
  StaffAccess,
  { requires: StaffCaller; provides: Actor | CurrentStaff | SessionToken }
>()("wsctl/api/StaffAccess", { error: [Forbidden, ...repeated] }) {}

/** Lets in who is signed in to an account, and may do it there. What is beyond the website that they are limited to is not there. */
export class CustomerAccess extends HttpApiMiddleware.Service<
  CustomerAccess,
  { provides: Actor | CurrentCustomer | SessionToken }
>()("wsctl/api/CustomerAccess", {
  error: [Unauthorized, Forbidden, NotFound, ...repeated],
  security: { customerSession: customerCookie },
}) {}

/** Lets in everyone. */
export class VisitorAccess extends HttpApiMiddleware.Service<VisitorAccess, { provides: Actor | CurrentVisitor }>()(
  "wsctl/api/VisitorAccess",
  { error: [Forbidden, ...repeated] },
) {}

/** Nobody else may change how an administrator signs in. */
export class StaffInPerson extends HttpApiMiddleware.Service<
  StaffInPerson,
  { requires: CurrentStaff; provides: CurrentPerson }
>()("wsctl/api/StaffInPerson", { error: Forbidden }) {}

/** Nobody else may do what is for the owner of an account in person. */
export class CustomerInPerson extends HttpApiMiddleware.Service<
  CustomerInPerson,
  { requires: CurrentCustomer; provides: CurrentPerson }
>()("wsctl/api/CustomerInPerson", { error: Forbidden }) {}

/**
 * Lets in who is signed in, for what concerns them and no account. Staff who act
 * for a customer are not that person.
 */
export class UserAccess extends HttpApiMiddleware.Service<
  UserAccess,
  { provides: Actor | CurrentPerson | CurrentUser | SessionToken }
>()("wsctl/api/UserAccess", {
  error: [Unauthorized, ...repeated],
  security: { customerSession: customerCookie },
}) {}

/**
 * Whoever sits at the screen shows again that it is them, unless they did a few
 * minutes ago. It stands at whatever gives somebody access or takes it from
 * them, and at what decides where secrets, money and everything wsctl keeps go.
 * Someone who only got hold of a session gets no further than that, and staff in the account of a customer not at all.
 */
export class Confirmed extends HttpApiMiddleware.Service<Confirmed, { requires: Actor | SessionToken }>()(
  "wsctl/api/Confirmed",
  { error: [Forbidden, Unconfirmed] },
) {}

/** Where a person has to show that they are one, if the operator wants it in one of these places. */
export class ProvenHuman extends Context.Service<ProvenHuman, ReadonlyArray<CaptchaPlace>>()("wsctl/api/ProvenHuman") {}

/** Asks for the proof where an endpoint says so. Answers with a puzzle, which the browser solves and sends again. */
export class HumanCheck extends HttpApiMiddleware.Service<HumanCheck, { requires: Actor }>()("wsctl/api/HumanCheck", {
  error: Unproven,
}) {}

/** Refuses what the page of another site has a browser do with the cookies of this one. */
export class SameOrigin extends HttpApiMiddleware.Service<SameOrigin>()("wsctl/api/SameOrigin", {
  error: Forbidden,
}) {}
