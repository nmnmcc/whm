/** The account of a customer, for whoever works in it. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  AccountView,
  ContactDetails,
  ContactView,
  HandoverOffer,
  HandoverView,
  Invitation,
  MailChoice,
  Members,
  PayerChoice,
  ProfileChange,
  Recipients,
} from "../Accounts.ts";
import { ClosingView } from "../Closing.ts";
import { AnsweredRequest, OwnRights, PermissionRequest, Rights } from "../ContactRights.ts";
import { EmailChange } from "../Credentials.ts";
import { OwnErrand, OwnErrands } from "../Errands.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { HistoryEntry, HistoryOfOwn, MemberDeed, MemberDeeds } from "../History.ts";
import { HoldingsRefusals } from "../Holdings.ts";
import { ContactId } from "../Ids.ts";
import { NewsInput } from "../News.ts";
import {
  AutomaticRenewals,
  OwnProduct,
  OwnProductFilter,
  OwnProductSelection,
  OwnProductSummary,
} from "../OwnProducts.ts";
import { Page } from "../Page.ts";
import { Outlook, OutlookFilter } from "../Renewals.ts";
import { Residence, TaxComparison } from "../Residence.ts";
import {
  AreaOfCustomer,
  Confirmed,
  CustomerAccess,
  CustomerInPerson,
  NeedsOfCustomer,
  WithinWebsite,
} from "./Access.ts";

const error = [Refused, NotFound];
const csv = HttpApiSchema.StreamUint8Array({ contentType: "text/csv" });
const limited = [...error, TooMany];
const params = { id: ContactId };

export class AccountApi extends HttpApiGroup.make("account")
  .add(
    /** The account: who it belongs to, what may be changed in it, and what it has in credit. */
    HttpApiEndpoint.get("get", "/account", { success: AccountView, error }).annotate(NeedsOfCustomer, "profile"),
    /**
     * All that the account has and had: services, each with its add-ons, and domains. What goes on stands before what has
     * ended, and the newest first. It holds what whoever asks may see.
     */
    HttpApiEndpoint.get("products", "/account/products", {
      query: OwnProductFilter,
      success: Page(OwnProduct),
      error,
    })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /** How much is in each part of that list, and by what it can be narrowed down. */
    HttpApiEndpoint.get("productSummary", "/account/products/summary", { success: OwnProductSummary, error })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /** The same list for a spreadsheet, with a row for each cycle in which something is paid. */
    HttpApiEndpoint.get("productsFile", "/account/products/file", {
      query: OwnProductSelection,
      success: csv,
      error,
    })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /**
     * What is paid for again and again: when it is due, by what it is paid, and what is due for it within a year. It
     * holds the services and the domains that whoever asks may see.
     */
    HttpApiEndpoint.get("renewals", "/account/renewals", { query: OutlookFilter, success: Outlook, error })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /** The same for a spreadsheet, with a row for each service and each domain. */
    HttpApiEndpoint.get("renewalsFile", "/account/renewals/file", { success: csv, error })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /** What happened to the account, or to one of its services, domains, orders or invoices, the latest first. */
    HttpApiEndpoint.get("history", "/account/history", {
      query: HistoryOfOwn,
      success: Page(HistoryEntry),
      error,
    })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /**
     * Switches on or off that several services and domains renew themselves, each by itself, and says which were left as
     * they were. Off means for a service that its cancellation is requested for the end of what is paid for, and on that
     * this request is withdrawn.
     */
    HttpApiEndpoint.put("chooseRenewals", "/account/renewals/automatic", {
      payload: AutomaticRenewals,
      success: HoldingsRefusals,
      error,
    })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /**
     * Changes what the account says of the customer, and how invoices, credit notes and debit notes arrive. It is refused
     * if it would change a field that the operator has locked.
     */
    HttpApiEndpoint.put("edit", "/account", { payload: ProfileChange, error }).annotate(NeedsOfCustomer, "profile"),
    /** Says how many mails with news and offers the account wants. The log keeps when that was, and to which words. */
    HttpApiEndpoint.put("chooseNews", "/account/news", {
      payload: NewsInput,
      error,
    }).annotate(NeedsOfCustomer, "profile"),
    /**
     * What the account pays each month for what renews itself, with its taxes: as it is now, and if its customer were
     * somewhere else or had another tax ID. Nothing is changed.
     */
    HttpApiEndpoint.get("taxes", "/account/taxes", { query: Residence, success: TaxComparison, error }).annotate(
      NeedsOfCustomer,
      "profile",
    ),
    /** Everyone besides the owner who gets into the account or gets mails about it. */
    HttpApiEndpoint.get("contacts", "/account/contacts", { success: Schema.Array(ContactView), error }),
    /** Who gets which mails: the address of the account, and its contacts. */
    HttpApiEndpoint.get("recipients", "/account/recipients", { success: Recipients, error }),
    /** Adds somebody who gets copies of mails, or to whom invoices are written. */
    HttpApiEndpoint.post("addContact", "/account/contacts", {
      payload: ContactDetails,
      success: ContactId,
      error: limited,
    })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    /** Changes who a contact is and which mails they get. What they may do in the account stays. */
    HttpApiEndpoint.put("editContact", "/account/contacts/:id", { params, payload: ContactDetails, error: limited })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    /** Says whether a contact gets copies of the mails of a kind, which is all about them that changes. */
    HttpApiEndpoint.put("chooseCopies", "/account/contacts/:id/copies", { params, payload: MailChoice, error })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    /** Removes a contact, who gets no further into the account. */
    HttpApiEndpoint.delete("removeContact", "/account/contacts/:id", { params, error }).annotate(
      NeedsOfCustomer,
      "contacts",
    ),
    /** Sends the contact another invitation. The one before works no more. */
    HttpApiEndpoint.post("inviteContact", "/account/contacts/:id/invitation", { params, error: limited })
      .annotate(NeedsOfCustomer, "contacts")
      .middleware(Confirmed),
    /** Who gets into the account: its owner, and those who were let in with what they may do, how far and until when. */
    HttpApiEndpoint.get("members", "/account/members", { success: Members, error }),
    /**
     * Lets somebody in who follows the invitation within 7 days. Nobody gives more than they have themselves, and nobody
     * for longer. A contact with this address who has only got mails until now is let in as the same.
     */
    HttpApiEndpoint.post("inviteMember", "/account/members", {
      payload: Invitation,
      success: ContactId,
      error: limited,
    })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    /** Changes what somebody may do in the account, how far they get in it and until when. That holds from their next click on. */
    HttpApiEndpoint.put("editMember", "/account/members/:id", { params, payload: Rights, error: limited })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    /**
     * Lets a member do what they have asked for, for as long as they have asked. Nobody lets them do more than they may do
     * themselves. It answers the request that was asked at the given moment: if the member has asked for something else
     * since, it is not found, and nothing is allowed.
     */
    HttpApiEndpoint.post("grantRequest", "/account/members/:id/request", { params, payload: AnsweredRequest, error })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    /** Declines the request that a member made at the given moment. They are told, and may ask again. */
    HttpApiEndpoint.delete("declineRequest", "/account/members/:id/request", {
      params,
      query: AnsweredRequest,
      error,
    }).annotate(NeedsOfCustomer, "contacts"),
    /** Ends at once what a member may do for a while. What they may do anyway stays. */
    HttpApiEndpoint.delete("endGrants", "/account/members/:id/grants", { params, error }).annotate(
      NeedsOfCustomer,
      "contacts",
    ),
    /** Who owns the account, and what of it that whoever asks may do there ends by itself or was asked for. */
    HttpApiEndpoint.get("rights", "/account/rights", { success: OwnRights, error })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /**
     * Asks the owner to let whoever asks do more in the account. What they asked for before and nobody has answered is
     * asked for with it, for the same time. The request counts no more after 7 days.
     */
    HttpApiEndpoint.put("requestPermissions", "/account/rights/request", { payload: PermissionRequest, error: limited })
      .middleware(CustomerInPerson)
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "any"),
    /** What somebody who was let in has done in the account, the latest first, as far as whoever asks may see it. */
    HttpApiEndpoint.get("memberDeeds", "/account/members/:id/deeds", {
      params,
      query: MemberDeeds,
      success: Page(MemberDeed),
      error,
    }),
    /** When staff were in the account, the latest first: who, why, and what they changed. */
    HttpApiEndpoint.get("errands", "/account/errands", { query: OwnErrands, success: Page(OwnErrand), error }),
    /** Says to whom invoices are written from now on. Their mails still go to the account. */
    HttpApiEndpoint.put("choosePayer", "/account/payer", { payload: PayerChoice, error }).annotate(
      NeedsOfCustomer,
      "profile",
    ),
  )
  .annotate(AreaOfCustomer, "contacts")
  .middleware(CustomerAccess) {}

/** What the owner alone does with the account, in person. */
export class OwnershipApi extends HttpApiGroup.make("ownership")
  .add(
    /** Changes where everything about the account is sent. */
    HttpApiEndpoint.put("changeEmail", "/account/email", { payload: EmailChange, error }).middleware(Confirmed),
    /** To whom the account can be handed over, what follows from that, and to whom it is offered now. */
    HttpApiEndpoint.get("handover", "/account/handover", { success: HandoverView, error }),
    /**
     * Offers the account to a member, in place of an offer from before. They are its owner once they accept. The one until
     * then stays as a member, and their payment methods are deleted.
     */
    HttpApiEndpoint.put("offer", "/account/handover", { payload: HandoverOffer, error }).middleware(Confirmed),
    /** Takes the offer back. The account stays with its owner. */
    HttpApiEndpoint.delete("withdraw", "/account/handover", { error }),
    /** What has to be over before the account can be closed, and what follows from it. */
    HttpApiEndpoint.get("closing", "/account/closing", { success: ClosingView, error }),
    /**
     * Closes the account. It is refused as long as something runs in it, is owed or is held for its customer. Nobody gets
     * into it any more, and only staff can open it again.
     */
    HttpApiEndpoint.post("close", "/account/closing", { error }).middleware(Confirmed),
    /**
     * Says whether the mails of a kind go to the address of the account, if the operator leaves that to customers. What
     * nobody else gets goes there all the same.
     */
    HttpApiEndpoint.put("chooseMails", "/account/mail-kinds", { payload: MailChoice, error }).middleware(Confirmed),
    /** Says whether programs of the operator may have links that sign in here. */
    HttpApiEndpoint.put("allowEntryLinks", "/account/entry-links", {
      payload: Schema.Struct({ allowed: Schema.Boolean }),
      error,
    }).middleware(Confirmed),
  )
  .annotate(NeedsOfCustomer, "owner")
  .middleware(CustomerInPerson)
  .middleware(CustomerAccess) {}
