/** New prices for the services and domains of many customers at once. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Refused } from "../Errors.ts";
import { PriceChange, PriceChangeChoices, PriceChangeOrder, PriceChangePreview } from "../PriceChanges.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = Refused;

export class PriceChangesApi extends HttpApiGroup.make("priceChanges")
  .add(
    HttpApiEndpoint.get("choices", "/price-change-choices", { success: PriceChangeChoices, error }),
    /** What a change would do. Nothing is changed. */
    HttpApiEndpoint.post("preview", "/price-changes/preview", {
      payload: PriceChange,
      success: PriceChangePreview,
      error,
    }),
    /** Changes the prices. They count from the next invoice on, and cannot be set back. */
    HttpApiEndpoint.post("make", "/price-changes", {
      payload: PriceChangeOrder,
      success: Schema.Struct({ count: Schema.Int }),
      error,
    }),
  )
  .annotate(NeedsOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
