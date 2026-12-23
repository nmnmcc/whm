/** Domains as the internet sees them: where their names lead, and their certificates. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { DomainLook, HostedFilter, HostedLook, StaffHostedLook } from "../Hosted.ts";
import { DomainId, ServiceId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { AreaOfCustomer, AreaOfStaff, CustomerAccess, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { id: ServiceId };

/** What was seen of the domain of a service when it was looked at last. Nothing before the first look. */
const look = HttpApiEndpoint.get("look", "/services/:id/look", { params, success: Schema.NullOr(HostedLook), error });

/**
 * What was seen of a domain when it was looked at last: its name servers, where it leads, and the certificate of its
 * website, wherever that is. Nothing before the first look.
 */
export const lookOfDomain = HttpApiEndpoint.get("look", "/domains/:id/look", {
  params: { id: DomainId },
  success: Schema.NullOr(DomainLook),
  error,
});

/**
 * The domains of the services of the account as the internet sees them: where their names lead, and their
 * certificates.
 */
export class HostedApi extends HttpApiGroup.make("hosted")
  .add(look)
  .annotate(AreaOfCustomer, "services")
  .middleware(CustomerAccess) {}

/** The domains of all services as the internet sees them: where their names lead, and their certificates. */
export class StaffHostedApi extends HttpApiGroup.make("staffHosted")
  .add(
    look,
    /** The hosted domains, those of the newest services first: all, those that lead `astray`, or whose `certificates` need care. */
    HttpApiEndpoint.get("list", "/hosted-domains", { query: HostedFilter, success: Page(StaffHostedLook), error }),
    /** Has all hosted domains looked at again now, at most once an hour. */
    HttpApiEndpoint.post("lookAgain", "/hosted-domains/looks", { error: limited }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
