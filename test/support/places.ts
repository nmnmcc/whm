/** Addresses for tests, with their areas known as wsctl keeps them. */
import { Effect } from "effect";

import type { Address } from "#domain/Address";
import type { Registrant } from "#domain/Registrant";
import { type Placed, type PlacedRegistrant, verifyArea } from "#server/Places";

/** An address as it is kept. One whose area its country does not have stops the test. */
export const placed = (address: Address): Placed<Address> => Effect.runSync(verifyArea(address));

export const placedRegistrant = (registrant: Registrant): PlacedRegistrant => ({
  ...registrant,
  address: placed(registrant.address),
});
