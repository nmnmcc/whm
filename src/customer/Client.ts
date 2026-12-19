import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { CustomerSide } from "#domain/api/CustomerSide";

export class CustomerClient extends Context.Service<CustomerClient, HttpApiClient.ForApi<typeof CustomerSide>>()(
  "whm/customer/Client",
) {
  static readonly layer = Layer.effect(this, HttpApiClient.make(CustomerSide));
}

/** Where the queries and commands of the pages for customers find it. */
export const customer = { api: CustomerSide, client: CustomerClient } as const;
