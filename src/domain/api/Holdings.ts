/** The services and domains of a customer in one list, several of them at once, and who has them, for staff. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Consequences } from "../Consequences.ts";
import {
  CustomerProduct,
  CustomerProductFilter,
  CustomerProductSelection,
  CustomerProductSummary,
} from "../CustomerProducts.ts";
import { Forbidden, NotFound, Refused, TooMany } from "../Errors.ts";
import { Belongings, Handover, HoldingsOrder, HoldingsRefusals } from "../Holdings.ts";
import { CustomerId, DomainId, ServiceId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const params = { id: CustomerId };

export class HoldingsApi extends HttpApiGroup.make("holdings")
  .add(
    /** All that a customer has and had: services, their add-ons, and domains. What goes on comes before what has ended. */
    HttpApiEndpoint.get("ofCustomer", "/customers/:id/products", {
      params,
      query: CustomerProductFilter,
      success: Page(CustomerProduct),
      error: NotFound,
    }),
    /** What a customer pays for all that renews by itself, how many products match, and where they are. */
    HttpApiEndpoint.get("summary", "/customers/:id/product-summary", {
      params,
      query: CustomerProductSelection,
      success: CustomerProductSummary,
      error: NotFound,
    }),
    /**
     * Does the same with each of them, whosever they are, and answers which ones refused it. All others are done then.
     * An amount is in the currency of their accounts, which must have the same one.
     */
    HttpApiEndpoint.post("work", "/holdings/work", {
      payload: HoldingsOrder,
      success: HoldingsRefusals,
      error: [Refused, NotFound, TooMany],
    }).annotate(NeedsOfStaff, "services.change"),
    /** What goes together with a service: what has the same domain, and the tickets about it for staff who may move them. */
    HttpApiEndpoint.get("withService", "/services/:id/belongings", {
      params: { id: ServiceId },
      success: Belongings,
      error: NotFound,
    }).annotate(NeedsOfStaff, "services.passwords"),
    /** What goes together with a domain: the services for it, and the tickets about them for staff who may move them. */
    HttpApiEndpoint.get("withDomain", "/domains/:id/belongings", {
      params: { id: DomainId },
      success: Belongings,
      error: NotFound,
    }).annotate(NeedsOfStaff, "services.passwords"),
    /**
     * Gives services with their add-ons and domains to another customer, with the time that is paid for: all of them, or
     * nothing if one cannot go. Whoever takes a service over gets into its panel. The registrar is told nothing.
     * Tickets need `support.change` as well.
     */
    HttpApiEndpoint.post("handOver", "/holdings/handover", { payload: Handover, error: [Refused, NotFound, Forbidden] })
      .annotate(NeedsOfStaff, "services.passwords")
      .middleware(Confirmed),
    /** Changes nothing. It says which invoices are withdrawn, what the new customer has to pay, and how many mails go out. */
    HttpApiEndpoint.post("foreseeHandover", "/holdings/handover/consequences", {
      payload: Handover,
      success: Consequences,
      error: [Refused, NotFound, Forbidden],
    }).annotate(NeedsOfStaff, "services.passwords"),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
