/**
 * Who may call which part of the API. Each endpoint, or else its group, names
 * what it needs. One that does not is closed to everyone.
 */
import { Array, Context, Option, Predicate, type Redacted } from "effect";
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";

import type { CustomerNeed, CustomerSession, StaffSession, UserSession } from "../Access.ts";
import type { Actor, ActorKind } from "../Actor.ts";
import type { CaptchaPlace } from "../Captcha.ts";
import { Forbidden, Unauthorized, Unproven } from "../Errors.ts";
import { type Need, neededTo, Permission } from "../Permission.ts";
import type { Person } from "../Person.ts";
import { ContactPermission } from "../Vocabulary.ts";

/**
 * What an administrator needs to call an endpoint, as `neededTo` reads it.
 * What is `self` is about themselves, and the first that they get to.
 */
export class NeedsOfStaff extends Context.Service<
  NeedsOfStaff,
  Need | { readonly oneOf: ReadonlyArray<Permission> } | "any" | "self"
>()("wsctl/api/NeedsOfStaff") {}

/** Says of a call that it changes nothing, though its method lets one think so as it is sent much to look at. */
export const isHarmless = Context.Reference<boolean>("wsctl/api/isHarmless", { defaultValue: () => false });

/**
 * What a call needs of an administrator, by its method and the annotations that
 * apply to it. One of several is enough.
 */
export const needOfStaff = (
  method: string,
  annotations: Context.Context<never>,
): Option.Option<ReadonlyArray<Need> | "any" | "self"> =>
  Option.map(Context.getOption(annotations, NeedsOfStaff), (needs) =>
    needs === "any" || needs === "self"
      ? needs
      : Array.map(Predicate.isString(needs) ? [needs] : needs.oneOf, (area) =>
          neededTo<Need>(Permission.literals, Context.get(annotations, isHarmless) ? "GET" : method, area),
        ),
  );

/**
 * What someone who is signed in needs to call an endpoint, as `neededTo`
 * reads it. Administrators who act for the customer count as the owner.
 */
export class NeedsOfCustomer extends Context.Service<NeedsOfCustomer, CustomerNeed>()("wsctl/api/NeedsOfCustomer") {}

/** What a call needs of whoever is signed in to an account, by its method and the annotations that apply to it. */
export const needOfCustomer = (method: string, annotations: Context.Context<never>): Option.Option<CustomerNeed> =>
  Option.map(Context.getOption(annotations, NeedsOfCustomer), (area) =>
    neededTo<CustomerNeed>(ContactPermission.literals, method, area),
  );

/** Browsers take these cookies only over an encrypted connection, and only for this host. */
export const customerCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-customer" });
export const staffCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-staff" });
/** What a browser keeps while it signs in at another service. */
export const elsewhereCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-elsewhere" });
/** What a browser keeps while a payment method is given at a payment provider. */
export const keepingCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-keeping" });

interface Call {
  /** The address that the call comes from. */
  readonly ip: string;
}

interface StaffCall extends Call {
  readonly session: StaffSession;
  /** The token of the session, unless a program calls for the administrator. */
  readonly token: Redacted.Redacted | null;
  readonly program: Extract<ActorKind, { readonly _tag: "Admin" }>["program"];
}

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

/** Someone who calls in person: neither a program, nor an administrator in the place of a customer. */
export class CurrentPerson extends Context.Service<
  CurrentPerson,
  { readonly person: Person; readonly token: Redacted.Redacted }
>()("wsctl/api/CurrentPerson") {}

/**
 * Finds out which administrator calls.
 *
 * @effect-expect-leaking HttpServerRequest | ParsedSearchParams | RouteContext
 */
export class StaffIdentity extends HttpApiMiddleware.Service<StaffIdentity, { provides: StaffCaller }>()(
  "wsctl/api/StaffIdentity",
  { error: Unauthorized, security: { staffSession: staffCookie, key: HttpApiSecurity.bearer } },
) {}

/** Lets administrators call what their role grants. */
export class StaffAccess extends HttpApiMiddleware.Service<
  StaffAccess,
  { requires: StaffCaller; provides: Actor | CurrentStaff }
>()("wsctl/api/StaffAccess", { error: Forbidden }) {}

/** Lets in who is signed in to an account, and may do it there. */
export class CustomerAccess extends HttpApiMiddleware.Service<CustomerAccess, { provides: Actor | CurrentCustomer }>()(
  "wsctl/api/CustomerAccess",
  { error: [Unauthorized, Forbidden], security: { customerSession: customerCookie } },
) {}

/** Lets in everyone. */
export class VisitorAccess extends HttpApiMiddleware.Service<VisitorAccess, { provides: Actor | CurrentVisitor }>()(
  "wsctl/api/VisitorAccess",
) {}

/** Nobody else may change how an administrator signs in. */
export class StaffInPerson extends HttpApiMiddleware.Service<
  StaffInPerson,
  { requires: CurrentStaff; provides: CurrentPerson }
>()("wsctl/api/StaffInPerson", { error: Forbidden }) {}

/** Nobody else may do what the owner of an account shows the password for. */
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
  { provides: Actor | CurrentPerson | CurrentUser }
>()("wsctl/api/UserAccess", { error: Unauthorized, security: { customerSession: customerCookie } }) {}

/** Where a person has to show that they are one, if the operator wants it there. */
export class ProvenHuman extends Context.Service<ProvenHuman, CaptchaPlace>()("wsctl/api/ProvenHuman") {}

/** Asks for the proof where an endpoint says so. Answers with a puzzle, which the browser solves and sends again. */
export class HumanCheck extends HttpApiMiddleware.Service<HumanCheck, { requires: Actor }>()("wsctl/api/HumanCheck", {
  error: Unproven,
}) {}

/** Refuses what the page of another site has a browser do with the cookies of this one. */
export class SameOrigin extends HttpApiMiddleware.Service<SameOrigin>()("wsctl/api/SameOrigin", {
  error: Forbidden,
}) {}
