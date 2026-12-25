import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { countries, currencies, placeOf } from "../Places.ts";

/** The time zones that browsers and servers know by name, with the one that has no place. */
const timeZones = Array.dedupe(["UTC", ...Intl.supportedValuesOf("timeZone")]);

export const PlacesLive = HttpApiBuilder.group(Api, "places", (handlers) =>
  handlers.handleAll({
    list: () => Effect.succeed({ countries, currencies, timeZones }),
    get: ({ params: { country } }) => Effect.succeed(placeOf(country)),
  }),
);
