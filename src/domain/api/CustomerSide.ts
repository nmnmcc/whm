/** What customers and visitors can do. Their browsers load only this part of the API. */
import { HttpApi } from "effect/http-api";

import { AccountApi, OwnershipApi } from "./Account.ts";
import { AffiliateApi, AffiliateLinksApi } from "./Affiliates.ts";
import { ConsentsApi } from "./Applications.ts";
import { BillingApi } from "./Billing.ts";
import { ContentApi } from "./Content.ts";
import { OwnFilesApi } from "./CustomerFiles.ts";
import { DocumentsApi } from "./Documents.ts";
import { DomainsApi } from "./Domains.ts";
import { EntranceApi } from "./Entrance.ts";
import { ForwardConsentsApi } from "./ForwardConsents.ts";
import { ElsewhereApi, OwnIdentitiesApi } from "./Identities.ts";
import { FollowingApi, NewsApi, OwnMailsApi } from "./Mails.ts";
import { MethodLinksApi } from "./MethodLinks.ts";
import { OrdersApi } from "./Orders.ts";
import { PaymentLinksApi } from "./PaymentLinks.ts";
import { PlacesApi } from "./Places.ts";
import { OwnProjectsApi } from "./Projects.ts";
import { QuotesApi } from "./Quotes.ts";
import { PassesApi, PasswordLinksApi, ServicesApi } from "./Services.ts";
import { type GroupsOf, inside, type Inside } from "./Side.ts";
import { StatementsApi } from "./Statements.ts";
import { StoreApi } from "./Store.ts";
import { GuestTicketsApi, TicketsApi } from "./Tickets.ts";
import { InvitationsApi, SelfApi } from "./Users.ts";

const customer = HttpApi.make("customer")
  .add(
    DocumentsApi,
    QuotesApi,
    EntranceApi,
    PlacesApi,
    AccountApi,
    OwnershipApi,
    SelfApi,
    InvitationsApi,
    OwnMailsApi,
    FollowingApi,
    NewsApi,
    TicketsApi,
    GuestTicketsApi,
    ContentApi,
    BillingApi,
    PaymentLinksApi,
    MethodLinksApi,
    AffiliateApi,
    AffiliateLinksApi,
  )
  .add(
    StoreApi,
    OrdersApi,
    ServicesApi,
    PassesApi,
    ForwardConsentsApi,
    PasswordLinksApi,
    DomainsApi,
    ElsewhereApi,
    OwnIdentitiesApi,
    ConsentsApi,
  )
  .add(StatementsApi, OwnProjectsApi, OwnFilesApi);

const side: Inside<"customer", GroupsOf<typeof customer>> = inside(customer);

export class CustomerSide extends side {}
