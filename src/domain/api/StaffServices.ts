/** The services of customers, for staff: their records, and what is done at their panels. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { Handover } from "../Holdings.ts";
import { ServiceId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { NewPassword } from "../Password.ts";
import { InvoiceName } from "../Reference.ts";
import {
  Cancellation,
  CancelRequestEntry,
  CancelRequestFilter,
  PanelAbilities,
  PanelWork,
  ServiceEdit,
  ServicePlaces,
  StaffServiceEntry,
  StaffServiceFilter,
  StaffServiceView,
  Usage,
} from "../Services.ts";
import { ChangeQuote, ServiceChange, ServiceOption, StaffUpgradeEntry, StaffUpgradeFilter } from "../Upgrades.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: ServiceId };
const password = Schema.Struct({ password: NewPassword });

export class StaffServicesApi extends HttpApiGroup.make("staffServices")
  .add(
    HttpApiEndpoint.get("list", "/services", { query: StaffServiceFilter, success: Page(StaffServiceEntry), error }),
    HttpApiEndpoint.get("get", "/services/:id", { params, success: StaffServiceView, error }),
    /** Changes the record, and nothing at the panel. */
    HttpApiEndpoint.put("edit", "/services/:id", { params, payload: ServiceEdit, error }),
    /** Gives it to another customer, with its add-ons and the time that is paid for. */
    HttpApiEndpoint.put("handOver", "/services/:id/customer", { params, payload: Handover, error }),
    /** Deletes the record of one that has ended, if no invoice was paid for it or is to be. */
    HttpApiEndpoint.delete("remove", "/services/:id", { params, error }),
    HttpApiEndpoint.get("places", "/service-places", { success: ServicePlaces, error }).annotate(NeedsOfStaff, {
      oneOf: ["orders", "services"],
    }),

    HttpApiEndpoint.post("work", "/services/:id/work", { params, payload: PanelWork, error }),
    HttpApiEndpoint.get("abilities", "/services/:id/abilities", { params, success: PanelAbilities, error }),
    HttpApiEndpoint.get("usage", "/services/:id/usage", { params, success: Usage, error }),
    /** Answers with a link that signs in to the panel, once. */
    HttpApiEndpoint.post("signIn", "/services/:id/sign-ins", { params, success: Schema.URLFromString, error }),
    /** Changes the password at the panel. */
    HttpApiEndpoint.put("setPassword", "/services/:id/password", { params, payload: password, error }),
    /** Answers with the password. The log keeps who has seen it. */
    HttpApiEndpoint.post("showPassword", "/services/:id/password", {
      params,
      success: Schema.Struct({ password: Schema.Redacted(Schema.String) }),
      error,
    }),

    HttpApiEndpoint.get("cancelRequests", "/cancel-requests", {
      query: CancelRequestFilter,
      success: Page(CancelRequestEntry),
      error,
    }),
    HttpApiEndpoint.post("cancel", "/services/:id/cancellation", { params, payload: Cancellation, error }),
    /** Lets the service go on. */
    HttpApiEndpoint.delete("dismissCancellation", "/services/:id/cancellation", { params, error }),

    /** What the service can be changed to as it is, with what each change costs. */
    HttpApiEndpoint.get("changes", "/services/:id/changes", { params, success: Schema.Array(ChangeQuote), error }),
    /** The options that its plan has in its cycle. */
    HttpApiEndpoint.get("options", "/services/:id/options", { params, success: Schema.Array(ServiceOption), error }),
    /** What a change costs. Nothing is changed. */
    HttpApiEndpoint.post("quoteChange", "/services/:id/quotes", {
      params,
      payload: ServiceChange,
      success: ChangeQuote,
      error,
    }),
    /** Answers with the invoice after whose payment it is made, or with nothing if it is made already. */
    HttpApiEndpoint.post("change", "/services/:id/changes", {
      params,
      payload: ServiceChange,
      success: Schema.NullOr(InvoiceName),
      error,
    }),
    HttpApiEndpoint.get("upgrades", "/upgrades", {
      query: StaffUpgradeFilter,
      success: Page(StaffUpgradeEntry),
      error,
    }),
  )
  .annotate(NeedsOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
