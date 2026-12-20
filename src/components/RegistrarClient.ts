import { Context, Layer } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { RegistrarSide } from "#domain/api/RegistrarSide";

import { Everything } from "./Everything.ts";

/** Where a side has its API. An installation may be below a path, which comes before. */
const below = (path: string) =>
  HttpApiClient.make(RegistrarSide, {
    transformClient: HttpClient.mapRequestInput(HttpClientRequest.prependUrl(path)),
  });

/** Has something done at the registrar of a domain, for the customer whose it is or for staff. */
export class RegistrarClient extends Context.Service<RegistrarClient, HttpApiClient.ForApi<typeof RegistrarSide>>()(
  "wsctl/components/RegistrarClient",
) {
  static readonly forCustomers = Layer.effect(this, below("/api"));
  static readonly forStaff = Layer.effect(this, below("/api/staff"));
}

const registrar = { api: RegistrarSide, client: RegistrarClient, group: "registrar" } as const;

/** What the queries have in common. A registrar may take a while or fail, so the browser asks once the page is there. */
export const asked = { ...registrar, tags: [Everything], staleTime: "10 seconds", server: false } as const;

/** What the commands have in common. */
export const told = { ...registrar, invalidates: () => [Everything] } as const;
