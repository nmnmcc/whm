/** Tickets, for the staff who answer them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import {
  AttachmentId,
  CannedReplyId,
  CustomerId,
  DepartmentId,
  MailFilterId,
  TicketId,
  TicketReplyId,
} from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  Admission,
  CannedReplyInput,
  CannedReplyView,
  DepartmentInput,
  DepartmentView,
  GuestTicketInput,
  MailFilterInput,
  MailFilterView,
  OpenedTicket,
  StaffReplyInput,
  StaffTicketEntry,
  StaffTicketView,
  TicketCount,
  TicketEdit,
  TicketFilter,
  TicketInput,
} from "../Support.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: TicketId };
/** A mail whose sender has no part in the ticket. */
const held = { ...params, reply: TicketReplyId };
const department = { id: DepartmentId };
const cannedReply = { id: CannedReplyId };
const mailFilter = { id: MailFilterId };

export class StaffTicketsApi extends HttpApiGroup.make("staffTickets")
  .add(
    HttpApiEndpoint.get("list", "/tickets", { query: TicketFilter, success: Page(StaffTicketEntry), error }),
    HttpApiEndpoint.get("counts", "/ticket-counts", { success: Schema.Array(TicketCount), error }),
    HttpApiEndpoint.post("openFor", "/customers/:id/tickets", {
      params: { id: CustomerId },
      payload: withFiles(TicketInput),
      success: OpenedTicket,
      error,
    }).middleware(UploadLimit),
    HttpApiEndpoint.post("openForGuest", "/tickets", {
      payload: withFiles(GuestTicketInput),
      success: OpenedTicket,
      error,
    }).middleware(UploadLimit),
    HttpApiEndpoint.get("get", "/tickets/:id", { params, success: StaffTicketView, error }),
    HttpApiEndpoint.put("edit", "/tickets/:id", { params, payload: TicketEdit, error }),
    HttpApiEndpoint.post("answer", "/tickets/:id/replies", {
      params,
      payload: withFiles(StaffReplyInput),
      error,
    }).middleware(UploadLimit),
    HttpApiEndpoint.post("admit", "/tickets/:id/held-mails/:reply", { params: held, payload: Admission, error }),
    HttpApiEndpoint.delete("dismissMail", "/tickets/:id/held-mails/:reply", { params: held, error }),
    HttpApiEndpoint.get("download", "/attachments/:id", { params: { id: AttachmentId }, success: Download, error }),
  )
  .annotate(NeedsOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** The departments, the answers that are ready to be inserted, and the mails that nobody wants. */
export class DeskApi extends HttpApiGroup.make("desk")
  .add(
    // Whoever edits the staff or the departments needs the list as well as whoever answers tickets.
    HttpApiEndpoint.get("departments", "/departments", { success: Schema.Array(DepartmentView), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    HttpApiEndpoint.post("addDepartment", "/departments", {
      payload: DepartmentInput,
      success: DepartmentId,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    HttpApiEndpoint.put("editDepartment", "/departments/:id", {
      params: department,
      payload: DepartmentInput,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    HttpApiEndpoint.delete("removeDepartment", "/departments/:id", { params: department, error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
    HttpApiEndpoint.get("cannedReplies", "/canned-replies", { success: Schema.Array(CannedReplyView), error }),
    HttpApiEndpoint.post("addCannedReply", "/canned-replies", {
      payload: CannedReplyInput,
      success: CannedReplyId,
      error,
    }),
    HttpApiEndpoint.put("editCannedReply", "/canned-replies/:id", {
      params: cannedReply,
      payload: CannedReplyInput,
      error,
    }),
    HttpApiEndpoint.delete("removeCannedReply", "/canned-replies/:id", { params: cannedReply, error }),
    HttpApiEndpoint.get("mailFilters", "/mail-filters", { success: Schema.Array(MailFilterView), error }),
    HttpApiEndpoint.post("addMailFilter", "/mail-filters", {
      payload: MailFilterInput,
      success: MailFilterId,
      error,
    }),
    HttpApiEndpoint.delete("removeMailFilter", "/mail-filters/:id", { params: mailFilter, error }),
  )
  .annotate(NeedsOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
