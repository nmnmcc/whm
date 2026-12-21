/** The API with everything that answers it. */
import { Layer } from "effect";
import { HttpApiBuilder, HttpApiMiddleware } from "effect/http-api";

import { Api } from "#domain/api/Api";
import { openapiPath } from "#domain/api/StaffSide";

import * as Access from "./Access.ts";
import { AccountLive, CustomerSignInLive } from "./Account.ts";
import { AffiliateLinksLive, AffiliateLive, StaffAffiliatesLive } from "./Affiliates.ts";
import { BillingLive, GatewaysLive, StaffBillingLive } from "./Billing.ts";
import { CatalogLive } from "./Catalog.ts";
import { ContentLive, StaffContentLive } from "./Content.ts";
import { CustomerDataLive } from "./CustomerData.ts";
import { CustomersLive } from "./Customers.ts";
import { DocumentsLive, StaffDocumentsLive } from "./Documents.ts";
import { DomainsLive, HostedLive, StaffDomainsLive, StaffHostedLive } from "./Domains.ts";
import { EntranceLive } from "./Entrance.ts";
import * as Files from "./Files.ts";
import { LogsLive, OverviewLive } from "./Logs.ts";
import { LookLive } from "./Looks.ts";
import { MailingsLive, MailLogLive, MailTemplatesLive, NewsLive, OwnMailsLive } from "./Mails.ts";
import { OrdersLive, StaffOrdersLive } from "./Orders.ts";
import { PlacesLive } from "./Places.ts";
import { OwnProjectsLive, ProjectSetupLive, ProjectsLive } from "./Projects.ts";
import { QuotesLive, StaffQuotesLive } from "./Quotes.ts";
import { ReportsLive } from "./Reports.ts";
import { ServicesLive, StaffServicesLive } from "./Services.ts";
import { SetupLive } from "./Setup.ts";
import { AdminsLive, StaffSelfLive, StaffSignInLive } from "./Staff.ts";
import { StaffStatementsLive, StatementsLive } from "./Statements.ts";
import { StoreLive } from "./Store.ts";
import { DeskLive, GuestTicketsLive, StaffTicketsLive, TicketsLive } from "./Support.ts";

export const layer = HttpApiBuilder.layer(Api, { openapiPath }).pipe(
  Layer.provide([
    EntranceLive,
    PlacesLive,
    DocumentsLive,
    StaffDocumentsLive,
    QuotesLive,
    StaffQuotesLive,
    ReportsLive,
    AccountLive,
    CustomerSignInLive,
    StaffSelfLive,
    StaffSignInLive,
    AdminsLive,
    CustomersLive,
    MailTemplatesLive,
    MailingsLive,
    MailLogLive,
    OwnMailsLive,
    NewsLive,
    TicketsLive,
    GuestTicketsLive,
    StaffTicketsLive,
    DeskLive,
    ContentLive,
    StaffContentLive,
    BillingLive,
    GatewaysLive,
    StaffBillingLive,
    AffiliateLive,
    AffiliateLinksLive,
    StaffAffiliatesLive,
    LogsLive,
    OverviewLive,
    StoreLive,
    OrdersLive,
    StaffOrdersLive,
    ServicesLive,
    StaffServicesLive,
    DomainsLive,
    StaffDomainsLive,
    HostedLive,
    StaffHostedLive,
    CatalogLive,
    SetupLive,
    StatementsLive,
    StaffStatementsLive,
    CustomerDataLive,
    LookLive,
    ProjectsLive,
    ProjectSetupLive,
    OwnProjectsLive,
  ]),
  Layer.provide([Access.layer, Files.layer, HttpApiMiddleware.layerProblemDetails({ includeDetails: true })]),
);
