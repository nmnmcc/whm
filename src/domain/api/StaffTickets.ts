/** Tickets, for the staff who answer them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { TicketPlanInput, TicketRuleInput, TicketRuleView } from "../Automation.ts";
import { TicketBill } from "../Billables.ts";
import { NotFound, Refused } from "../Errors.ts";
import {
  ActivityId,
  AttachmentId,
  CannedReplyId,
  CustomerId,
  DepartmentId,
  FieldId,
  MailFilterId,
  OwnTicketStatusId,
  TicketId,
  TicketPlanId,
  TicketReplyId,
  TicketRuleId,
} from "../Ids.ts";
import { Page } from "../Page.ts";
import { ShownPassword } from "../Password.ts";
import {
  Admission,
  CannedReplyInput,
  CannedReplyView,
  ColleagueView,
  DepartmentInput,
  DepartmentView,
  FieldPlaceholder,
  GuestTicketInput,
  MadeTicket,
  MailFilterInput,
  MailFilterView,
  ReplyInput,
  StaffFieldsInput,
  StaffReplyInput,
  StaffTicketEntry,
  StaffTicketView,
  TicketCount,
  TicketEditInput,
  TicketFilter,
  TicketInput,
  TicketMerger,
  TicketOwner,
  TicketRemoval,
  TicketsHandling,
  TicketSplit,
} from "../Support.ts";
import { Tag } from "../Text.ts";
import { TicketStatusEdit, TicketStatusId, TicketStatusInput, TicketStatusView } from "../TicketStatus.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: TicketId };
const reply = { ...params, replyId: TicketReplyId };
/** The last thing that has happened to a ticket now, for whoever goes on with it. */
const latest = Schema.NullOr(ActivityId);
/** A mail whose sender has no part in the ticket. */
const held = { ...params, reply: TicketReplyId };
const department = { id: DepartmentId };
const cannedReply = { id: CannedReplyId };
const mailFilter = { id: MailFilterId };

export class StaffTicketsApi extends HttpApiGroup.make("staffTickets")
  .add(
    HttpApiEndpoint.get("list", "/tickets", { query: TicketFilter, success: Page(StaffTicketEntry), error }),
    /** The ticket that has waited longest for an answer, if one does. */
    HttpApiEndpoint.get("nextWaiting", "/waiting-ticket", { success: Schema.NullOr(TicketId), error }),
    HttpApiEndpoint.get("counts", "/ticket-counts", { success: Schema.Array(TicketCount), error }),
    HttpApiEndpoint.post("openFor", "/customers/:id/tickets", {
      params: { id: CustomerId },
      payload: withFiles(TicketInput),
      success: MadeTicket,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    HttpApiEndpoint.post("openForGuest", "/tickets", {
      payload: withFiles(GuestTicketInput),
      success: MadeTicket,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    HttpApiEndpoint.get("get", "/tickets/:id", { params, success: StaffTicketView, error }),
    HttpApiEndpoint.put("edit", "/tickets/:id", { params, payload: TicketEditInput, success: latest, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    HttpApiEndpoint.put("move", "/tickets/:id/requester", {
      params,
      payload: TicketOwner,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Changes what is filled in for the custom fields of the ticket. Those that are left out stay as they are. */
    HttpApiEndpoint.put("fill", "/tickets/:id/fields", {
      params,
      payload: StaffFieldsInput,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Answers with a password that was filled in for a custom field. The log keeps who has seen it. */
    HttpApiEndpoint.post("showPassword", "/tickets/:id/fields/:field/password", {
      params: { ...params, field: FieldId },
      success: ShownPassword,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(Confirmed),
    HttpApiEndpoint.delete("remove", "/tickets/:id", { params, error }).annotate(NeedsOfStaff, "support.delete"),
    /** Makes one ticket of several, and answers which one it is. */
    HttpApiEndpoint.post("merge", "/ticket-mergers", { payload: TicketMerger, success: TicketId, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Does something with some tickets at once. Those that are gone by now are left out. */
    HttpApiEndpoint.post("handle", "/ticket-handlings", { payload: TicketsHandling, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Deletes some tickets with all that was said in them. */
    HttpApiEndpoint.post("removeSome", "/ticket-removals", { payload: TicketRemoval, error }).annotate(
      NeedsOfStaff,
      "support.delete",
    ),
    /** Makes a ticket of some messages of another one. */
    HttpApiEndpoint.post("split", "/tickets/:id/splits", {
      params,
      payload: TicketSplit,
      success: MadeTicket,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.post("answer", "/tickets/:id/replies", {
      params,
      payload: withFiles(StaffReplyInput),
      success: latest,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    HttpApiEndpoint.put("editReply", "/tickets/:id/replies/:replyId", {
      params: reply,
      payload: ReplyInput,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.delete("removeReply", "/tickets/:id/replies/:replyId", {
      params: reply,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    /** Bills the customer of the ticket for something, which becomes a billable item. */
    HttpApiEndpoint.post("bill", "/tickets/:id/bills", {
      params,
      payload: TicketBill,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Plans something that is done with the ticket later. */
    HttpApiEndpoint.post("plan", "/tickets/:id/plans", {
      params,
      payload: TicketPlanInput,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.delete("dropPlan", "/tickets/:id/plans/:planId", {
      params: { ...params, planId: TicketPlanId },
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    /** Says whether one gets a mail about everything that happens to the ticket. */
    HttpApiEndpoint.put("watch", "/tickets/:id/watch", {
      params,
      payload: Schema.Struct({ watches: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** The words by which tickets can be found, the most frequent first. */
    HttpApiEndpoint.get("tags", "/ticket-tags", { success: Schema.Array(Tag), error }),
    HttpApiEndpoint.post("admit", "/tickets/:id/held-mails/:reply", {
      params: held,
      payload: Admission,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.delete("dismissMail", "/tickets/:id/held-mails/:reply", {
      params: held,
      success: latest,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    HttpApiEndpoint.get("download", "/attachments/:id", { params: { id: AttachmentId }, success: Download, error }),
  )
  .annotate(AreaOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** How tickets are worked on: departments, statuses, rules, answers that are ready to be inserted, and unwanted mails. */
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
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("editDepartment", "/departments/:id", {
      params: department,
      payload: DepartmentInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Without a successor, the department can only be removed if nothing names it. */
    HttpApiEndpoint.delete("removeDepartment", "/departments/:id", {
      params: department,
      query: { successor: Schema.optionalKey(DepartmentId) },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    HttpApiEndpoint.get("colleagues", "/colleagues", { success: Schema.Array(ColleagueView), error }),
    HttpApiEndpoint.get("statuses", "/ticket-statuses", { success: Schema.Array(TicketStatusView), error }),
    HttpApiEndpoint.post("addStatus", "/ticket-statuses", {
      payload: TicketStatusInput,
      success: TicketStatusId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("editStatus", "/ticket-statuses/:id", {
      params: { id: TicketStatusId },
      payload: TicketStatusEdit,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Without a successor, the status can only be removed if nothing names it. */
    HttpApiEndpoint.delete("removeStatus", "/ticket-statuses/:id", {
      params: { id: OwnTicketStatusId },
      query: { successor: Schema.optionalKey(TicketStatusId) },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    HttpApiEndpoint.get("rules", "/ticket-rules", { success: Schema.Array(TicketRuleView), error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
    HttpApiEndpoint.post("addRule", "/ticket-rules", {
      payload: TicketRuleInput,
      success: TicketRuleId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("editRule", "/ticket-rules/:id", {
      params: { id: TicketRuleId },
      payload: TicketRuleInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.delete("removeRule", "/ticket-rules/:id", { params: { id: TicketRuleId }, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    HttpApiEndpoint.get("cannedReplies", "/canned-replies", { success: Schema.Array(CannedReplyView), error }),
    /** The custom fields that placeholders can name in canned replies, answers, rules and plans. */
    HttpApiEndpoint.get("placeholders", "/placeholders", { success: Schema.Array(FieldPlaceholder), error }),
    HttpApiEndpoint.post("addCannedReply", "/canned-replies", {
      payload: CannedReplyInput,
      success: CannedReplyId,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.put("editCannedReply", "/canned-replies/:id", {
      params: cannedReply,
      payload: CannedReplyInput,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.delete("removeCannedReply", "/canned-replies/:id", { params: cannedReply, error }).annotate(
      NeedsOfStaff,
      "support.delete",
    ),
    HttpApiEndpoint.get("mailFilters", "/mail-filters", { success: Schema.Array(MailFilterView), error }),
    HttpApiEndpoint.post("addMailFilter", "/mail-filters", {
      payload: MailFilterInput,
      success: MailFilterId,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    HttpApiEndpoint.delete("removeMailFilter", "/mail-filters/:id", { params: mailFilter, error }).annotate(
      NeedsOfStaff,
      "support.delete",
    ),
  )
  .annotate(AreaOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
