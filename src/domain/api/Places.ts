/** Countries with their address forms, and time zones. They are no secret, and every form with an address needs them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Language } from "../Language.ts";
import { Place, PlaceList } from "../Places.ts";
import { CountryCode } from "../Text.ts";

export class PlacesApi extends HttpApiGroup.make("places").add(
  HttpApiEndpoint.get("list", "/places", { success: PlaceList }),
  HttpApiEndpoint.get("get", "/places/:country", {
    params: { country: CountryCode },
    query: { language: Language },
    success: Place,
  }),
) {}
