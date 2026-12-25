/** Tickets, for those who ask: customers, and guests who have the key of a ticket. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { FeeView } from "../Fees.ts";
import { AttachmentId, TicketFeeId, TicketReplyId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { SupportHours } from "../ReplyTimes.ts";
import {
  CopiesInput,
  DepartmentChoice,
  GuestLinksInput,
  GuestTicketInput,
  OpenedTicket,
  OpinionInput,
  OwnTicketEntry,
  OwnTicketFilter,
  OwnTicketSearch,
  OwnTicketSummary,
  ReplyInput,
  TicketFieldsInput,
  TicketInput,
  TicketNumber,
  TicketView,
} from "../Support.ts";
import {
  AreaOfCustomer,
  CustomerAccess,
  HumanCheck,
  NeedsOfCustomer,
  ProvenHuman,
  VisitorAccess,
  WithinWebsite,
} from "./Access.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { number: TicketNumber };
const ofReply = { ...params, replyId: TicketReplyId };
const ofFile = { ...params, id: AttachmentId };
const ofFee = { ...params, id: TicketFeeId };
/** Null takes back what was said before. */
const verdict = Schema.Struct({ isUseful: Schema.NullOr(Schema.Boolean) });

export class TicketsApi extends HttpApiGroup.make("tickets")
  .add(
    /**
     * The tickets of the account, or some of them. Those that wait for an answer of the customer come first, and among
     * them and among all others the one that somebody has written in last.
     */
    HttpApiEndpoint.get("list", "/tickets", { query: OwnTicketFilter, success: Page(OwnTicketEntry), error }).annotate(
      WithinWebsite,
      "itself",
    ),
    /**
     * How many tickets of the account wait for the customer, how many are open and how many are closed, with the
     * departments, services and years that they can be looked for by.
     */
    HttpApiEndpoint.get("summary", "/tickets/summary", {
      query: OwnTicketSearch,
      success: OwnTicketSummary,
      error,
    }).annotate(WithinWebsite, "itself"),
    /** Opens a ticket. */
    HttpApiEndpoint.post("open", "/tickets", {
      payload: withFiles(TicketInput),
      success: OpenedTicket,
      error,
    })
      .annotate(WithinWebsite, "itself")
      .middleware(UploadLimit)
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["ticket"])
      .annotate(NeedsOfCustomer, "support"),
    /** A ticket with what both sides have written in it. Notes of staff are not in it. */
    HttpApiEndpoint.get("get", "/tickets/:number", { params, success: TicketView, error }),
    /** Answers in a ticket. */
    HttpApiEndpoint.post("reply", "/tickets/:number/replies", {
      params,
      payload: withFiles(ReplyInput),
      error,
    })
      .middleware(UploadLimit)
      .annotate(NeedsOfCustomer, "support"),
    /** Says whether an answer was useful. */
    HttpApiEndpoint.put("rate", "/tickets/:number/replies/:replyId/usefulness", {
      params: ofReply,
      payload: verdict,
      error,
    }).annotate(NeedsOfCustomer, "support"),
    /** Changes what is filled in for the custom fields of the ticket. Those that are left out stay as they are. */
    HttpApiEndpoint.put("fill", "/tickets/:number/fields", { params, payload: TicketFieldsInput, error }).annotate(
      NeedsOfCustomer,
      "support",
    ),
    /** Says who else gets the answers in a ticket. They can answer by mail, and find nothing else of the account. */
    HttpApiEndpoint.put("share", "/tickets/:number/copies", { params, payload: CopiesInput, error }).annotate(
      NeedsOfCustomer,
      "support",
    ),
    /** Closes a ticket. */
    HttpApiEndpoint.post("close", "/tickets/:number/closure", { params, error }).annotate(NeedsOfCustomer, "support"),
    /** Opens a closed ticket again. A new message does the same. */
    HttpApiEndpoint.post("reopen", "/tickets/:number/reopening", { params, error }).annotate(
      NeedsOfCustomer,
      "support",
    ),
    /** Says how good the help was in a ticket that is closed, if its department wants to know. */
    HttpApiEndpoint.put("judge", "/tickets/:number/opinion", { params, payload: OpinionInput, error }).annotate(
      NeedsOfCustomer,
      "support",
    ),
    /** Paid work that staff have proposed in a ticket, with what it costs and the invoice that would come of it. */
    HttpApiEndpoint.get("fee", "/tickets/:number/fees/:id", { params: ofFee, success: FeeView, error }),
    /**
     * Accepts paid work. An amount becomes a billable item, and hours become a project, on which no more is billed than was
     * accepted.
     */
    HttpApiEndpoint.post("acceptFee", "/tickets/:number/fees/:id/acceptance", { params: ofFee, error }).annotate(
      NeedsOfCustomer,
      "quotes",
    ),
    /** Declines paid work. */
    HttpApiEndpoint.post("declineFee", "/tickets/:number/fees/:id/refusal", { params: ofFee, error }).annotate(
      NeedsOfCustomer,
      "quotes",
    ),
    /** A file of a ticket. */
    HttpApiEndpoint.get("download", "/tickets/:number/attachments/:id", { params: ofFile, success: Download, error }),
  )
  .annotate(AreaOfCustomer, "support")
  .annotate(WithinWebsite, "ticket")
  .middleware(CustomerAccess) {}

/** It comes in the query, as in the links that are in mails. */
const query = { key: Schema.Redacted(Schema.String.check(Schema.isMaxLength(100))) };

/** Tickets of people without an account. Whoever has the key of a ticket gets to it. */
export class GuestTicketsApi extends HttpApiGroup.make("guestTickets")
  .add(
    /** The departments that whoever asks can write to, be it a customer or a guest. */
    HttpApiEndpoint.get("departments", "/departments", { success: Schema.Array(DepartmentChoice), error }),
    /** When somebody is there to answer, on which clocks, and the rest days to come. It is null if the operator does not say. */
    HttpApiEndpoint.get("hours", "/support-hours", { success: Schema.NullOr(SupportHours), error }),
    /** Opens a ticket for somebody who has no account. The answer has the key that opens it again. */
    HttpApiEndpoint.post("open", "/guest-tickets", {
      payload: withFiles(GuestTicketInput),
      success: OpenedTicket,
      error,
    })
      .middleware(UploadLimit)
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["contact"]),
    /**
     * Sends new links to tickets of somebody who has no account, each good for a day. The former ones end. The answer does
     * not tell whether there are any.
     */
    HttpApiEndpoint.post("sendLinks", "/guest-tickets/links", {
      payload: GuestLinksInput,
      error: [...error, TooMany],
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["contact"]),
    /** A ticket with what both sides have written in it, for who has its key. Notes of staff are not in it. */
    HttpApiEndpoint.get("get", "/guest-tickets/:number", { params, query, success: TicketView, error }),
    /** Answers in a ticket, for who has its key. */
    HttpApiEndpoint.post("reply", "/guest-tickets/:number/replies", {
      params,
      query,
      payload: withFiles(ReplyInput),
      error,
    }).middleware(UploadLimit),
    /** Says whether an answer was useful, for who has the key of the ticket. */
    HttpApiEndpoint.put("rate", "/guest-tickets/:number/replies/:replyId/usefulness", {
      params: ofReply,
      query,
      payload: verdict,
      error,
    }),
    /** Fills in the custom fields of a ticket, for who has its key. */
    HttpApiEndpoint.put("fill", "/guest-tickets/:number/fields", { params, query, payload: TicketFieldsInput, error }),
    /** Closes a ticket, for who has its key. */
    HttpApiEndpoint.post("close", "/guest-tickets/:number/closure", { params, query, error }),
    /** Opens a closed ticket again, for who has its key. */
    HttpApiEndpoint.post("reopen", "/guest-tickets/:number/reopening", { params, query, error }),
    /** Says how good the help was, for who has the key of the ticket. */
    HttpApiEndpoint.put("judge", "/guest-tickets/:number/opinion", { params, query, payload: OpinionInput, error }),
    /** A file of a ticket, for who has its key. */
    HttpApiEndpoint.get("download", "/guest-tickets/:number/attachments/:id", {
      params: ofFile,
      query,
      success: Download,
      error,
    }),
  )
  .middleware(VisitorAccess) {}
