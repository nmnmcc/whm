/** The services of the account, and what their customer does with them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { ServiceIssue } from "../Content.ts";
import { DownloadEntry } from "../Downloads.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ServiceId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { Page } from "../Page.ts";
import { NewPassword } from "../Password.ts";
import { InvoiceName } from "../Reference.ts";
import { RenewalFilter, RenewalOffer } from "../Renewals.ts";
import { Cancellation, PanelAbilities, ServiceEntry, ServiceFilter, ServiceView, Usage } from "../Services.ts";
import { AddonOffer, ChangeQuote, ServiceChange, ServiceOption, UpgradeEntry, UpgradeFilter } from "../Upgrades.ts";
import { CustomerAccess, NeedsOfCustomer } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: ServiceId };

export class ServicesApi extends HttpApiGroup.make("services")
  .add(
    HttpApiEndpoint.get("list", "/services", { query: ServiceFilter, success: Page(ServiceEntry), error }),
    HttpApiEndpoint.get("get", "/services/:id", { params, success: ServiceView, error }),
    /** What is wrong with the servers of services, or soon will be. */
    HttpApiEndpoint.get("issues", "/service-issues", {
      query: { language: Language },
      success: Schema.Array(ServiceIssue),
      error,
    }),
    /** The files that come with it as long as it is active. */
    HttpApiEndpoint.get("downloads", "/services/:id/downloads", {
      params,
      query: { language: Language },
      success: Schema.Array(DownloadEntry),
      error,
    }),
    /** Only who may change domains can stop the renewal of one with it. */
    HttpApiEndpoint.post("cancel", "/services/:id/cancellation", { params, payload: Cancellation, error }),
    /** The services that can be renewed before they are invoiced. They are ordered in a cart that names them. */
    HttpApiEndpoint.get("renewals", "/renewals", {
      query: RenewalFilter,
      success: Schema.Array(RenewalOffer),
      error,
    }).annotate(NeedsOfCustomer, "orders"),

    HttpApiEndpoint.get("abilities", "/services/:id/abilities", { params, success: PanelAbilities, error }),
    HttpApiEndpoint.get("usage", "/services/:id/usage", { params, success: Usage, error }),
    /** Answers with a link that signs the customer in to the panel, once. */
    HttpApiEndpoint.post("signIn", "/services/:id/sign-ins", { params, success: Schema.URLFromString, error }).annotate(
      NeedsOfCustomer,
      "services.access",
    ),
    HttpApiEndpoint.put("setPassword", "/services/:id/password", {
      params,
      payload: Schema.Struct({ password: NewPassword }),
      error,
    }),

    HttpApiEndpoint.get("upgrades", "/upgrades", { query: UpgradeFilter, success: Page(UpgradeEntry), error }),
    /** What the service can be changed to as it is, with what each change costs. */
    HttpApiEndpoint.get("changes", "/services/:id/changes", {
      params,
      success: Schema.Array(ChangeQuote),
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** The options that its plan has in its cycle. */
    HttpApiEndpoint.get("options", "/services/:id/options", {
      params,
      success: Schema.Array(ServiceOption),
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** What a change costs. Nothing is ordered. */
    HttpApiEndpoint.post("quoteChange", "/services/:id/quotes", {
      params,
      payload: ServiceChange,
      success: ChangeQuote,
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** Answers with the invoice after whose payment it is made, or with nothing if it is made already. */
    HttpApiEndpoint.post("change", "/services/:id/changes", {
      params,
      payload: ServiceChange,
      success: Schema.NullOr(InvoiceName),
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** The add-ons that it can still get. They are ordered in a cart that names it. */
    HttpApiEndpoint.get("addons", "/services/:id/addons", {
      params,
      success: Schema.Array(AddonOffer),
      error,
    }).annotate(NeedsOfCustomer, "orders"),
  )
  .annotate(NeedsOfCustomer, "services")
  .middleware(CustomerAccess) {}
