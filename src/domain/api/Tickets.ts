/** Tickets, for those who ask: customers, and guests who have the key of a ticket. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { AttachmentId, TicketId, TicketReplyId } from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  DepartmentChoice,
  GuestTicketInput,
  OpenedTicket,
  OpinionInput,
  Rating,
  ReplyInput,
  TicketEntry,
  TicketFieldsInput,
  TicketInput,
  TicketNumber,
  TicketView,
} from "../Support.ts";
import { AreaOfCustomer, CustomerAccess, HumanCheck, NeedsOfCustomer, ProvenHuman, VisitorAccess } from "./Access.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { number: TicketNumber };
const ofReply = { ...params, replyId: TicketReplyId };
const ofFile = { ...params, id: AttachmentId };
const rating = Schema.Struct({ rating: Rating });

export class TicketsApi extends HttpApiGroup.make("tickets")
  .add(
    HttpApiEndpoint.get("list", "/tickets", {
      query: { before: Schema.optionalKey(TicketId) },
      success: Page(TicketEntry),
      error,
    }),
    HttpApiEndpoint.post("open", "/tickets", {
      payload: withFiles(TicketInput),
      success: OpenedTicket,
      error,
    })
      .middleware(UploadLimit)
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "ticket")
      .annotate(NeedsOfCustomer, "support"),
    HttpApiEndpoint.get("get", "/tickets/:number", { params, success: TicketView, error }),
    HttpApiEndpoint.post("reply", "/tickets/:number/replies", {
      params,
      payload: withFiles(ReplyInput),
      error,
    })
      .middleware(UploadLimit)
      .annotate(NeedsOfCustomer, "support"),
    HttpApiEndpoint.put("rate", "/tickets/:number/replies/:replyId/rating", {
      params: ofReply,
      payload: rating,
      error,
    }).annotate(NeedsOfCustomer, "support"),
    /** Changes what is filled in for the custom fields of the ticket. Those that are left out stay as they are. */
    HttpApiEndpoint.put("fill", "/tickets/:number/fields", { params, payload: TicketFieldsInput, error }).annotate(
      NeedsOfCustomer,
      "support",
    ),
    HttpApiEndpoint.post("close", "/tickets/:number/closure", { params, error }).annotate(NeedsOfCustomer, "support"),
    /** Says how good the help was in a ticket that is closed, if its department wants to know. */
    HttpApiEndpoint.put("judge", "/tickets/:number/opinion", { params, payload: OpinionInput, error }).annotate(
      NeedsOfCustomer,
      "support",
    ),
    HttpApiEndpoint.get("download", "/tickets/:number/attachments/:id", { params: ofFile, success: Download, error }),
  )
  .annotate(AreaOfCustomer, "support")
  .middleware(CustomerAccess) {}

/** It comes in the query, as in the links that are in mails. */
const query = { key: Schema.Redacted(Schema.String.check(Schema.isMaxLength(100))) };

/** The same without an account. */
export class GuestTicketsApi extends HttpApiGroup.make("guestTickets")
  .add(
    /** The departments that whoever asks can write to, be it a customer or a guest. */
    HttpApiEndpoint.get("departments", "/departments", { success: Schema.Array(DepartmentChoice), error }),
    HttpApiEndpoint.post("open", "/guest-tickets", {
      payload: withFiles(GuestTicketInput),
      success: OpenedTicket,
      error,
    })
      .middleware(UploadLimit)
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "contact"),
    HttpApiEndpoint.get("get", "/guest-tickets/:number", { params, query, success: TicketView, error }),
    HttpApiEndpoint.post("reply", "/guest-tickets/:number/replies", {
      params,
      query,
      payload: withFiles(ReplyInput),
      error,
    }).middleware(UploadLimit),
    HttpApiEndpoint.put("rate", "/guest-tickets/:number/replies/:replyId/rating", {
      params: ofReply,
      query,
      payload: rating,
      error,
    }),
    HttpApiEndpoint.put("fill", "/guest-tickets/:number/fields", { params, query, payload: TicketFieldsInput, error }),
    HttpApiEndpoint.post("close", "/guest-tickets/:number/closure", { params, query, error }),
    HttpApiEndpoint.put("judge", "/guest-tickets/:number/opinion", { params, query, payload: OpinionInput, error }),
    HttpApiEndpoint.get("download", "/guest-tickets/:number/attachments/:id", {
      params: ofFile,
      query,
      success: Download,
      error,
    }),
  )
  .middleware(VisitorAccess) {}
