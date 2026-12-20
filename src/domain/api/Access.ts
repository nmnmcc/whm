/**
 * Who may call which part of the API. Each endpoint, or else its group, names
 * what it needs. One that does not is closed to everyone.
 */
import { Context, type Redacted } from "effect";
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";

import type { CustomerSession, StaffSession } from "../Access.ts";
import type { Actor } from "../Actor.ts";
import { Forbidden, Unauthorized } from "../Errors.ts";
import type { Person } from "../Person.ts";
import type { ContactPermission, Permission } from "../Vocabulary.ts";

/** What an administrator needs to call an endpoint. */
export class NeedsOfStaff extends Context.Service<
  NeedsOfStaff,
  Permission | { readonly oneOf: ReadonlyArray<Permission> } | "any"
>()("wsctl/api/NeedsOfStaff") {}

/**
 * What someone who is signed in to an account needs to call an endpoint.
 * Administrators who act for the customer count as the owner.
 */
export class NeedsOfCustomer extends Context.Service<NeedsOfCustomer, ContactPermission | "any" | "owner">()(
  "wsctl/api/NeedsOfCustomer",
) {}

/** Browsers take these cookies only over an encrypted connection, and only for this host. */
export const customerCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-customer" });
export const staffCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "__Host-wsctl-staff" });

interface Call {
  /** The address that the call comes from. */
  readonly ip: string;
}

interface StaffCall extends Call {
  readonly session: StaffSession;
  /** The token of the session, unless a program calls for the administrator. */
  readonly token: Redacted.Redacted | null;
}

/** The administrator who calls, whatever they may do. */
export class StaffCaller extends Context.Service<StaffCaller, StaffCall>()("wsctl/api/StaffCaller") {}

/** The administrator who calls, and may. */
export class CurrentStaff extends Context.Service<CurrentStaff, StaffCall>()("wsctl/api/CurrentStaff") {}

export class CurrentCustomer extends Context.Service<
  CurrentCustomer,
  Call & { readonly session: CustomerSession; readonly token: Redacted.Redacted }
>()("wsctl/api/CurrentCustomer") {}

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

/** Nobody else may change how a customer or a contact signs in. */
export class CustomerInPerson extends HttpApiMiddleware.Service<
  CustomerInPerson,
  { requires: CurrentCustomer; provides: CurrentPerson }
>()("wsctl/api/CustomerInPerson", { error: Forbidden }) {}

/** Refuses what the page of another site has a browser do with the cookies of this one. */
export class SameOrigin extends HttpApiMiddleware.Service<SameOrigin>()("wsctl/api/SameOrigin", {
  error: Forbidden,
}) {}
