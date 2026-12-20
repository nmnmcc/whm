import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { SharedSide } from "#domain/api/SharedSide";

/** Calls what customers and staff alike need: to sign in, and to write addresses. */
export class SharedClient extends Context.Service<SharedClient, HttpApiClient.ForApi<typeof SharedSide>>()(
  "wsctl/components/SharedClient",
) {
  static readonly layer = Layer.effect(this, HttpApiClient.make(SharedSide));
}

/** Where the queries and commands find it. */
export const shared = { api: SharedSide, client: SharedClient } as const;
