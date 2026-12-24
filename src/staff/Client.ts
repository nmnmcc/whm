import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { Everything } from "#components/Everything";
import { Removal } from "#components/GoingOn";
import { StaffSide } from "#domain/api/StaffSide";
import type { PortraitId } from "#domain/Ids";
import { addressIn, type SiteView } from "#domain/Site";

export class StaffClient extends Context.Service<StaffClient, HttpApiClient.ForApi<typeof StaffSide>>()(
  "wsctl/staff/Client",
) {
  static readonly layer = Layer.effect(this, HttpApiClient.make(StaffSide));
}

/** What the queries of the pages for staff have in common. */
export const queries = { api: StaffSide, client: StaffClient, tags: [Everything], staleTime: "10 seconds" } as const;

/**
 * The same for what a panel or a registrar has to be asked. It may take a
 * while or fail, and no page waits for it: the browser asks once the page is
 * there.
 */
export const outside = { ...queries, server: false } as const;

/** What the commands have in common. One that changes nothing, such as a preview, has `invalidates: () => []`. */
export const commands = { api: StaffSide, client: StaffClient, invalidates: () => [Everything] } as const;

/**
 * The same for what takes away the thing that its page is about. The page would ask for that once more before it goes,
 * so this does not make it old. `GoingOn` does once the page has gone, for whatever says with `backTo` where it leads.
 */
export const removals = { ...commands, invalidates: () => [Removal] } as const;

/**
 * The addresses of what the API has for people to open and to keep, such as documents. Such a link is `rel="external"`, and
 * says `download` for what is only kept, as whoever has entered something on the page does not leave it then.
 */
export const addresses = HttpApiClient.urlBuilder(StaffSide);

/** Where the picture of an administrator is. */
export const portraitAt = (site: Pick<SiteView, "url">, id: PortraitId) =>
  addressIn(site, addresses.staffSelf.picture({ params: { id } }));
