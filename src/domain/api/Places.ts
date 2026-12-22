/** Countries with their address forms, and time zones. They are no secret, and every form with an address needs them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Place, PlaceList } from "../Places.ts";
import { CountryCode } from "../Text.ts";

export class PlacesApi extends HttpApiGroup.make("places").add(
  /** The countries, by their codes, and the time zones that can be chosen. */
  HttpApiEndpoint.get("list", "/places", { success: PlaceList }),
  /** How an address is written in a country, and which areas it has. */
  HttpApiEndpoint.get("get", "/places/:country", { params: { country: CountryCode }, success: Place }),
) {}
