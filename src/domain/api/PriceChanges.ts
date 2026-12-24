/** New prices, for the store and for the services and domains of many customers at once. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { PriceChangeId } from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  PriceChangeChoices,
  PriceChangeCounts,
  PriceChangeEntry,
  PriceChangeOrder,
  PriceChangePreview,
  PriceChangeState,
  PriceChangeTerms,
  PriceChangeView,
  RepricedEntry,
  RepricedFilter,
} from "../PriceChanges.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: PriceChangeId };

export class PriceChangesApi extends HttpApiGroup.make("priceChanges")
  .add(
    /** The changes of prices, the newest first. */
    HttpApiEndpoint.get("list", "/price-changes", {
      query: { before: Schema.optionalKey(PriceChangeId), state: Schema.optionalKey(PriceChangeState) },
      success: Page(PriceChangeEntry),
      error,
    }),
    /** How many changes of prices there are in each state. */
    HttpApiEndpoint.get("counts", "/price-change-counts", { success: PriceChangeCounts, error }),
    /** A change of prices: what becomes of which price, when it counts, and what became of the mails about it. */
    HttpApiEndpoint.get("get", "/price-changes/:id", { params, success: PriceChangeView, error }),
    /** The services and domains that a change is for, each with its price before and after. */
    HttpApiEndpoint.get("items", "/price-changes/:id/items", {
      params,
      query: RepricedFilter.fields,
      success: Page(RepricedEntry),
      error,
    }),
    /** What prices can be changed for, and how early customers are told. */
    HttpApiEndpoint.get("choices", "/price-change-choices", { success: PriceChangeChoices, error }),
    /** What a change would do, and what keeps its price for which reason. Nothing is changed. */
    HttpApiEndpoint.post("preview", "/price-changes/preview", {
      payload: PriceChangeTerms,
      success: PriceChangePreview,
      error,
    }).annotate(NeedsOfStaff, "services.change"),
    /**
     * Plans a change. Each service and domain is invoiced at the new price for every period that begins on the day of
     * the change or later, and the store has the new prices on that day.
     */
    HttpApiEndpoint.post("plan", "/price-changes", {
      payload: PriceChangeOrder,
      success: PriceChangeId,
      error,
    }).annotate(NeedsOfStaff, "services.change"),
    /** Withdraws a change that has not begun: its day has not come, and nobody was invoiced at a new price. */
    HttpApiEndpoint.post("withdraw", "/price-changes/:id/withdrawal", { params, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
