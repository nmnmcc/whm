import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { Everything } from "#components/Everything";
import { StaffSide } from "#domain/api/StaffSide";

export class StaffClient extends Context.Service<StaffClient, HttpApiClient.ForApi<typeof StaffSide>>()(
  "whm/staff/Client",
) {
  static readonly layer = Layer.effect(this, HttpApiClient.make(StaffSide));
}

/** What the queries of the pages for staff have in common. */
export const queries = { api: StaffSide, client: StaffClient, tags: [Everything], staleTime: "10 seconds" } as const;

/** What the commands have in common. One that changes nothing, such as a preview, has `invalidates: () => []`. */
export const commands = { api: StaffSide, client: StaffClient, invalidates: () => [Everything] } as const;

/** The addresses of what the API has for people to open and to keep, such as documents. Such a link is `rel="external"`. */
export const addresses = HttpApiClient.urlBuilder(StaffSide);
