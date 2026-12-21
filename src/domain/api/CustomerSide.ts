/** What customers and visitors can do. Their browsers load only this part of the API. */
import { HttpApi, HttpApiMiddleware } from "effect/http-api";

import { SameOrigin } from "./Access.ts";
import { AccountApi, CustomerSignInApi } from "./Account.ts";
import { AffiliateApi, AffiliateLinksApi } from "./Affiliates.ts";
import { BillingApi, GatewaysApi } from "./Billing.ts";
import { ContentApi } from "./Content.ts";
import { DocumentsApi } from "./Documents.ts";
import { DomainsApi } from "./Domains.ts";
import { EntranceApi } from "./Entrance.ts";
import { HostedApi } from "./Hosted.ts";
import { NewsApi, OwnMailsApi } from "./Mails.ts";
import { OrdersApi } from "./Orders.ts";
import { PlacesApi } from "./Places.ts";
import { OwnProjectsApi } from "./Projects.ts";
import { QuotesApi } from "./Quotes.ts";
import { ServicesApi } from "./Services.ts";
import { StatementsApi } from "./Statements.ts";
import { StoreApi } from "./Store.ts";
import { GuestTicketsApi, TicketsApi } from "./Tickets.ts";

export class CustomerSide extends HttpApi.make("customer")
  .add(
    DocumentsApi,
    QuotesApi,
    EntranceApi,
    PlacesApi,
    AccountApi,
    CustomerSignInApi,
    OwnMailsApi,
    NewsApi,
    TicketsApi,
    GuestTicketsApi,
    ContentApi,
    BillingApi,
    GatewaysApi,
    AffiliateApi,
    AffiliateLinksApi,
  )
  .add(StoreApi, OrdersApi, ServicesApi, DomainsApi, HostedApi)
  .add(StatementsApi, OwnProjectsApi)
  .middleware(SameOrigin)
  .middleware(HttpApiMiddleware.ProblemDetails)
  .prefix("/api") {}
