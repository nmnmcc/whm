/** What staff sell to a customer, and what they enter that the customer has already. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Cycle } from "../Cycle.ts";
import { NewDomain } from "../Domains.ts";
import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { CustomerId, DomainId, ProductId, ServiceId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { Assortment, Choosable, Sale, Sold, SoldCart } from "../Selling.ts";
import { NewService } from "../Services.ts";
import { CartQuote } from "../Store.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: CustomerId };
const sellers = { oneOf: ["orders", "services"] } as const;

export class SellingApi extends HttpApiGroup.make("selling")
  .add(
    /** The products and domain extensions that staff can sell, hidden ones included, at the prices of the customer. */
    HttpApiEndpoint.get("assortment", "/customers/:id/assortment", {
      params,
      success: Assortment,
      error,
    }).annotate(NeedsOfStaff, sellers),
    /** What can be chosen for a product when staff order it for a customer. */
    HttpApiEndpoint.get("choosable", "/customers/:id/assortment/:productId", {
      params: { ...params, productId: ProductId },
      query: { cycle: Cycle },
      success: Choosable,
      error,
    }).annotate(NeedsOfStaff, sellers),
    /**
     * What an order would cost, in the language of whoever asks. Its invoice is written in that of the customer. Nothing
     * is ordered. A product that needs a domain has a price before it has one.
     */
    HttpApiEndpoint.post("quote", "/customers/:id/order-quotes", {
      params,
      query: { language: Language },
      payload: SoldCart,
      success: CartQuote,
      error,
    }).annotate(NeedsOfStaff, "orders.change"),
    /** Orders something for a customer, as staff do on the phone. */
    HttpApiEndpoint.post("sell", "/customers/:id/orders", {
      params,
      payload: Sale,
      success: Sold,
      error,
    }).annotate(NeedsOfStaff, "orders.change"),

    /**
     * Enters a service that runs already. Nothing is done at its panel, and there is no order. With an account at a server
     * it needs `services.passwords` too, as the customer gets into that.
     */
    HttpApiEndpoint.post("enterService", "/customers/:id/services", {
      params,
      payload: NewService,
      success: ServiceId,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "services.change"),
    /** Enters a domain that is registered already. The registrar is told nothing. */
    HttpApiEndpoint.post("enterDomain", "/customers/:id/domains", {
      params,
      payload: NewDomain,
      success: DomainId,
      error,
    }).annotate(NeedsOfStaff, "services.change"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
