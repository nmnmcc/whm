/** The API with everything that answers it. */
import { Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Access from "./Access.ts";
import { AccountLive, OwnershipLive } from "./Account.ts";
import { AffiliateLinksLive, AffiliateLive, StaffAffiliatesLive } from "./Affiliates.ts";
import { ApplicationsLive, ConsentsLive } from "./Applications.ts";
import { BackupsLive } from "./Backups.ts";
import { BankLive } from "./Bank.ts";
import { BillingLive, StaffBillingLive } from "./Billing.ts";
import { CampaignsLive, FollowUpsLive } from "./Campaigns.ts";
import { CatalogLive } from "./Catalog.ts";
import { ComparisonLive } from "./Comparison.ts";
import { ConnectionsLive } from "./Connections.ts";
import { ContentLive, StaffContentLive } from "./Content.ts";
import { CustomerDataLive } from "./CustomerData.ts";
import { CustomerFilesLive, OwnFilesLive } from "./CustomerFiles.ts";
import { CustomerNotesLive } from "./CustomerNotes.ts";
import { CustomersLive } from "./Customers.ts";
import { DocumentsLive, StaffDocumentsLive } from "./Documents.ts";
import { DomainsLive, StaffDomainsLive, StaffHostedLive } from "./Domains.ts";
import { EntranceLive } from "./Entrance.ts";
import { FieldsLive } from "./Fields.ts";
import * as Files from "./Files.ts";
import { ForwardConsentsLive } from "./ForwardConsents.ts";
import { HoldingsLive } from "./Holdings.ts";
import { HooksLive } from "./Hooks.ts";
import { ElsewhereLive, IdentityProvidersLive, OwnIdentitiesLive } from "./Identities.ts";
import { ImportsLive } from "./Imports.ts";
import { LogsLive, OverviewLive } from "./Logs.ts";
import { LookLive } from "./Looks.ts";
import { FollowingLive, MailingsLive, MailLogLive, MailTemplatesLive, NewsLive, OwnMailsLive } from "./Mails.ts";
import { MethodLinksLive } from "./MethodLinks.ts";
import { OrdersLive, StaffOrdersLive } from "./Orders.ts";
import { PackagesLive } from "./Packages.ts";
import { PaymentLinksLive } from "./PaymentLinks.ts";
import { PlacesLive } from "./Places.ts";
import { CalendarProgramsLive, PlanningLive } from "./Planning.ts";
import { PriceChangesLive } from "./PriceChanges.ts";
import { OwnProjectsLive, ProjectSetupLive, ProjectsLive } from "./Projects.ts";
import * as Protocol from "./Protocol.ts";
import { QuotesLive, StaffQuotesLive } from "./Quotes.ts";
import { ReleasesLive } from "./Releases.ts";
import { ReportsLive } from "./Reports.ts";
import { SellingLive } from "./Selling.ts";
import { PassesLive, PasswordLinksLive, ServicesLive, StaffServicesLive } from "./Services.ts";
import { SetupLive } from "./Setup.ts";
import { AdminsLive, StaffSelfLive, StaffSignInLive } from "./Staff.ts";
import { StaffStatementsLive, StatementsLive } from "./Statements.ts";
import { StoreLive } from "./Store.ts";
import { StoresLive } from "./Stores.ts";
import { DeskLive, GuestTicketsLive, StaffTicketsLive, TicketsLive } from "./Support.ts";
import { TrialsLive } from "./Trials.ts";
import { InvitationsLive, SelfLive, UsersLive } from "./Users.ts";

export const layer = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([
    EntranceLive,
    PlacesLive,
    DocumentsLive,
    StaffDocumentsLive,
    QuotesLive,
    StaffQuotesLive,
    ReportsLive,
    AccountLive,
    OwnershipLive,
    SelfLive,
    InvitationsLive,
    StaffSelfLive,
    StaffSignInLive,
    AdminsLive,
    CustomersLive,
    UsersLive,
    MailTemplatesLive,
    MailingsLive,
    CampaignsLive,
    FollowUpsLive,
    MailLogLive,
    OwnMailsLive,
    FollowingLive,
    NewsLive,
    TicketsLive,
    GuestTicketsLive,
    StaffTicketsLive,
    DeskLive,
    FieldsLive,
    ContentLive,
    StaffContentLive,
    BillingLive,
    PaymentLinksLive,
    MethodLinksLive,
    StaffBillingLive,
    AffiliateLive,
    AffiliateLinksLive,
    StaffAffiliatesLive,
    LogsLive,
    OverviewLive,
    HooksLive,
    PlanningLive,
    CalendarProgramsLive,
    StoreLive,
    OrdersLive,
    StaffOrdersLive,
    ServicesLive,
    PassesLive,
    ForwardConsentsLive,
    PasswordLinksLive,
    StaffServicesLive,
    DomainsLive,
    StaffDomainsLive,
    PriceChangesLive,
    ConnectionsLive,
    SellingLive,
    HoldingsLive,
    StaffHostedLive,
    CatalogLive,
    SetupLive,
    ComparisonLive,
    PackagesLive,
    TrialsLive,
    StatementsLive,
    StaffStatementsLive,
    CustomerDataLive,
    LookLive,
    StoresLive,
    BackupsLive,
    ImportsLive,
    BankLive,
    ReleasesLive,
    ProjectsLive,
    ProjectSetupLive,
    OwnProjectsLive,
    ElsewhereLive,
    OwnIdentitiesLive,
    IdentityProvidersLive,
    ConsentsLive,
    ApplicationsLive,
    CustomerNotesLive,
    CustomerFilesLive,
    OwnFilesLive,
  ]),
  Layer.provide([Access.layer, Files.layer, Protocol.layer]),
);
