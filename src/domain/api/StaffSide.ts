/** What staff can do. */
import { HttpApi, HttpApiMiddleware } from "effect/http-api";

import { SameOrigin } from "./Access.ts";
import { CatalogApi } from "./Catalog.ts";
import { CustomersApi } from "./Customers.ts";
import { StaffDocumentsApi } from "./Documents.ts";
import { EntranceApi } from "./Entrance.ts";
import { HoldingsApi } from "./Holdings.ts";
import { LogsApi, OverviewApi } from "./Logs.ts";
import { PlacesApi } from "./Places.ts";
import { PriceChangesApi } from "./PriceChanges.ts";
import { ReportsApi } from "./Reports.ts";
import { SellingApi } from "./Selling.ts";
import { SetupApi } from "./Setup.ts";
import { AdminsApi, StaffSelfApi, StaffSignInApi } from "./Staff.ts";
import { StaffAffiliatesApi } from "./StaffAffiliates.ts";
import { StaffBillingApi } from "./StaffBilling.ts";
import { StaffContentApi } from "./StaffContent.ts";
import { StaffDomainsApi } from "./StaffDomains.ts";
import { MailingsApi, MailLogApi, MailTemplatesApi } from "./StaffMails.ts";
import { StaffOrdersApi } from "./StaffOrders.ts";
import { StaffQuotesApi } from "./StaffQuotes.ts";
import { StaffServicesApi } from "./StaffServices.ts";
import { DeskApi, StaffTicketsApi } from "./StaffTickets.ts";

/** Describes everything that programs can call, for those who write them. */
export const openapiPath = "/api/openapi.json";

export class StaffSide extends HttpApi.make("staff")
  .add(
    StaffDocumentsApi,
    StaffQuotesApi,
    ReportsApi,
    EntranceApi,
    PlacesApi,
    StaffSelfApi,
    StaffSignInApi,
    AdminsApi,
    CustomersApi,
    MailTemplatesApi,
    MailingsApi,
    MailLogApi,
    StaffTicketsApi,
    DeskApi,
    StaffContentApi,
  )
  .add(StaffBillingApi, StaffAffiliatesApi, LogsApi, OverviewApi)
  .add(
    StaffOrdersApi,
    StaffServicesApi,
    StaffDomainsApi,
    PriceChangesApi,
    SellingApi,
    HoldingsApi,
    CatalogApi,
    SetupApi,
  )
  .middleware(SameOrigin)
  .middleware(HttpApiMiddleware.ProblemDetails)
  .prefix("/api") {}
