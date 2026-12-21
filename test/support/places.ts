/** Places for tests, as wsctl keeps them. */
import { Effect } from "effect";

import type { Address } from "#domain/Address";
import type { Registrant } from "#domain/Registrant";
import { CountryCode } from "#domain/Text";
import { type KnownCountry, type Placed, type PlacedRegistrant, verifyArea } from "#server/Places";

/** An address in a country, without an area. */
export const addressIn = (country: string): Address => ({
  country: CountryCode.make(country),
  area: "",
  locality: "Town",
  district: "",
  postcode: "1010",
  sortingCode: "",
  lines: ["Main street 1"],
});

/** An address as it is kept. One whose area its country does not have stops the test. */
export const placed = (address: Address): Placed<Address> => Effect.runSync(verifyArea(address));

export const placedRegistrant = (registrant: Registrant): PlacedRegistrant => ({
  ...registrant,
  address: placed(registrant.address),
});

/** A country as a tax rule for all of it keeps it. */
export const wholeCountry = (country: string): KnownCountry => placed({ ...addressIn(country), area: "" }).country;
