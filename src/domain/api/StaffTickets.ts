/** Tickets, for the staff who answer them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { ActivityId, AttachmentId, CannedReplyId, CustomerId, DepartmentId, TicketId, TicketReplyId } from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  CannedReplyInput,
  CannedReplyView,
  DepartmentInput,
  DepartmentView,
  GuestTicketInput,
  OpenedTicket,
  ReplyInput,
  StaffReplyInput,
  StaffTicketEntry,
  StaffTicketView,
  TicketCount,
  TicketEditInput,
  TicketFilter,
  TicketInput,
  TicketMerger,
  TicketOwner,
  TicketSplit,
} from "../Support.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: TicketId };
const reply = { ...params, replyId: TicketReplyId };
/** The last thing that has happened to a ticket now, for whoever goes on with it. */
const latest = Schema.NullOr(ActivityId);
const department = { id: DepartmentId };
const cannedReply = { id: CannedReplyId };

export class StaffTicketsApi extends HttpApiGroup.make("staffTickets")
  .add(
    HttpApiEndpoint.get("list", "/tickets", { query: TicketFilter, success: Page(StaffTicketEntry), error }),
    /** The ticket that has waited longest for an answer, if one does. */
    HttpApiEndpoint.get("nextWaiting", "/waiting-ticket", { success: Schema.NullOr(TicketId), error }),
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
    HttpApiEndpoint.put("edit", "/tickets/:id", { params, payload: TicketEditInput, success: latest, error }),
    HttpApiEndpoint.put("move", "/tickets/:id/requester", { params, payload: TicketOwner, success: latest, error }),
    HttpApiEndpoint.delete("remove", "/tickets/:id", { params, error }).annotate(NeedsOfStaff, "support.delete"),
    /** Makes one ticket of several, and answers which one it is. */
    HttpApiEndpoint.post("merge", "/ticket-mergers", { payload: TicketMerger, success: TicketId, error }),
    /** Makes a ticket of some messages of another one. */
    HttpApiEndpoint.post("split", "/tickets/:id/splits", {
      params,
      payload: TicketSplit,
      success: OpenedTicket,
      error,
    }),
    HttpApiEndpoint.post("answer", "/tickets/:id/replies", {
      params,
      payload: withFiles(StaffReplyInput),
      success: latest,
      error,
    }).middleware(UploadLimit),
    HttpApiEndpoint.put("editReply", "/tickets/:id/replies/:replyId", {
      params: reply,
      payload: ReplyInput,
      success: latest,
      error,
    }),
    HttpApiEndpoint.delete("removeReply", "/tickets/:id/replies/:replyId", {
      params: reply,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    HttpApiEndpoint.get("download", "/attachments/:id", { params: { id: AttachmentId }, success: Download, error }),
  )
  .annotate(NeedsOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** The departments, and the answers that are ready to be inserted. */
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
  )
  .annotate(NeedsOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
