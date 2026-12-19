/** Where people reach this installation, and the addresses that go out in mails and to payment processors. */
import { Config, Context, Effect, Layer } from "effect";

import type { InvoiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";

export class Site extends Context.Service<Site, { readonly url: URL }>()("whm/server/Site") {
  /** `WHM_URL` is the address without a path, such as `https://my.example.com`. */
  static readonly layer = Layer.effect(
    this,
    Effect.map(Config.URL("WHM_URL"), (url) => Site.of({ url })),
  );
}

const link = (path: string) => Effect.map(Site, ({ url }) => new URL(path, url));

export const invoicePage = (id: InvoiceId) => link(`/invoices/${id}`);

/** Where a customer comes back to from the page of a payment processor. */
export const returnPage = (id: InvoiceId, gateway: GatewayName) => link(`/invoices/${id}/return/${gateway}`);
