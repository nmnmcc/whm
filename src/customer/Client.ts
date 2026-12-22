import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { Everything } from "#components/Everything";
import { CustomerSide } from "#domain/api/CustomerSide";

export class CustomerClient extends Context.Service<CustomerClient, HttpApiClient.ForApi<typeof CustomerSide>>()(
  "wsctl/customer/Client",
) {
  static readonly layer = Layer.effect(this, HttpApiClient.make(CustomerSide));
}

/** What the queries of the pages for customers have in common. */
export const queries = {
  api: CustomerSide,
  client: CustomerClient,
  tags: [Everything],
  staleTime: "10 seconds",
} as const;

/**
 * The same for what a panel or a registrar has to be asked. It may take a
 * while or fail, and no page waits for it: the browser asks once the page is
 * there.
 */
export const outside = { ...queries, server: false } as const;

/** What the commands have in common. One that changes nothing, such as a preview, has `invalidates: () => []`. */
export const commands = { api: CustomerSide, client: CustomerClient, invalidates: () => [Everything] } as const;

/**
 * The addresses of what the API has for people to open and to keep, such as documents. Such a link is `rel="external"`, and
 * says `download` for what is only kept, as whoever has entered something on the page does not leave it then.
 */
export const addresses = HttpApiClient.urlBuilder(CustomerSide);
