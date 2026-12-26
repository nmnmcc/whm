/** Tickets, for the staff who answer them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { TicketPlanInput } from "../Automation.ts";
import { Payer } from "../Billables.ts";
import { Consequences } from "../Consequences.ts";
import { DraftInput, DraftOwner, Drafts, DraftView, Present, PresentInTicket, Sending } from "../Drafts.ts";
import { Forbidden, NotFound, Refused, TooMany } from "../Errors.ts";
import { TicketBill } from "../Fees.ts";
import {
  AttachmentId,
  CannedReplyId,
  CustomerId,
  DepartmentId,
  FieldId,
  IncomingMailId,
  MailFilterId,
  OwnTicketStatusId,
  TicketFeeId,
  TicketId,
  TicketPlanId,
  TicketReplyId,
  TicketRuleId,
} from "../Ids.ts";
import { TicketFromMail } from "../Incoming.ts";
import { Page } from "../Page.ts";
import { ShownPassword } from "../Password.ts";
import { Redaction } from "../Redaction.ts";
import { ReplyTimesInput, ReplyTimesView } from "../ReplyTimes.ts";
import {
  Admission,
  CannedReplyInput,
  CannedReplyView,
  ColleagueView,
  DepartmentCount,
  DepartmentDetail,
  DepartmentInput,
  DepartmentMember,
  DepartmentView,
  FieldPlaceholder,
  MadeTicket,
  MailFilterInput,
  MailFilterView,
  ReadyFilter,
  ReadyTexts,
  StaffFieldsInput,
  SomeTickets,
  StaffReplyInput,
  StaffTicketEntry,
  StaffTicketView,
  TicketCounts,
  TicketEditInput,
  TicketFilter,
  TicketForCustomerInput,
  TicketForGuestInput,
  TicketHandover,
  TicketMerger,
  TicketOwner,
  TicketPeople,
  TicketRemoval,
  TicketsEdit,
  TicketsHandover,
  TicketSplit,
} from "../Support.ts";
import { Tag } from "../Text.ts";
import { DeskOfColleague, TicketDesk, TicketTakers } from "../TicketDesk.ts";
import { TicketRuleHits, TicketRuleInput, TicketRuleTrial, TicketRuleView } from "../TicketRules.ts";
import {
  TicketStatus,
  TicketStatusCount,
  TicketStatusEdit,
  TicketStatusId,
  TicketStatusInput,
} from "../TicketStatus.ts";
import { DepartmentUses, Uses } from "../Uses.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { orderOf } from "./Catalog.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: TicketId };
const reply = { ...params, replyId: TicketReplyId };
/** A mail whose sender has no part in the ticket. */
const held = { ...params, reply: TicketReplyId };
const department = { id: DepartmentId };
const cannedReply = { id: CannedReplyId };
const mailFilter = { id: MailFilterId };

export class StaffTicketsApi extends HttpApiGroup.make("staffTickets")
  .add(
    /**
     * The tickets that the administrator may see, the last written in first. If only open ones are asked for, those that
     * are pinned come first, and then those that are to be answered first.
     */
    HttpApiEndpoint.get("list", "/tickets", { query: TicketFilter, success: Page(StaffTicketEntry), error }),
    /** The ticket that has waited longest for an answer, if one does. */
    HttpApiEndpoint.get("nextWaiting", "/waiting-ticket", { success: Schema.NullOr(TicketId), error }),
    /** How many tickets that are not done the administrator sees, and how many of them wait for whom. */
    HttpApiEndpoint.get("counts", "/ticket-counts", { success: TicketCounts, error }),
    /** What waits for staff among the tickets that the one who asks sees, and for how long. */
    HttpApiEndpoint.get("desk", "/ticket-desk", { success: TicketDesk, error }),
    /** What each colleague has to do in these tickets, and has done lately. */
    HttpApiEndpoint.get("desks", "/ticket-desks", { success: Schema.Array(DeskOfColleague), error }).annotate(
      NeedsOfStaff,
      "reports.answers",
    ),
    /** To whom a ticket can be given: who is there, and how many each has to do. */
    HttpApiEndpoint.get("takers", "/ticket-takers", { success: TicketTakers, error }),
    /**
     * Opens a ticket for a customer, who gets the message by mail. If it is `internal`, it is a note, and the customer
     * hears of the ticket once staff answer in it.
     */
    HttpApiEndpoint.post("openFor", "/customers/:id/tickets", {
      params: { id: CustomerId },
      payload: withFiles(TicketForCustomerInput),
      success: MadeTicket,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    /** Opens a ticket for somebody who has no account. */
    HttpApiEndpoint.post("openForGuest", "/tickets", {
      payload: withFiles(TicketForGuestInput),
      success: MadeTicket,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    /**
     * Opens a ticket with what a mail said that nobody got to read. The answers go to its sender. That needs `logs` too,
     * and `customers.change` if the sender becomes a contact.
     */
    HttpApiEndpoint.post("openFromMail", "/incoming-mails/:id/ticket", {
      params: { id: IncomingMailId },
      payload: TicketFromMail,
      success: MadeTicket,
      error: [...error, Forbidden, TooMany],
    }).annotate(NeedsOfStaff, "support.change"),
    /** A ticket with everything that was written in it. */
    HttpApiEndpoint.get("get", "/tickets/:id", { params, success: StaffTicketView, error }),
    /** What was said in a ticket, as a PDF in the language of whoever asked. Notes and mails that wait are not in it. */
    HttpApiEndpoint.get("document", "/tickets/:id/document", {
      params,
      success: HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" }),
      error,
    }),
    /** Changes how the ticket is filed, in what is given. What is left out stays as it is. */
    HttpApiEndpoint.patch("edit", "/tickets/:id", {
      params,
      payload: TicketEditInput,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Gives the ticket to a department and to somebody there, with a note for them. */
    HttpApiEndpoint.post("handOver", "/tickets/:id/handovers", { params, payload: TicketHandover, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Changes who has to do with the ticket: whose it is, who gets copies, who watches it and who may close it. */
    HttpApiEndpoint.put("involve", "/tickets/:id/people", { params, payload: TicketPeople, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Changes nothing. It says what would come of giving the ticket to that customer or contact. */
    HttpApiEndpoint.post("foreseeMove", "/tickets/:id/people/consequences", {
      params,
      payload: TicketOwner,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Changes what is filled in for the custom fields of the ticket. Those that are left out stay as they are. */
    HttpApiEndpoint.put("fill", "/tickets/:id/fields", {
      params,
      payload: StaffFieldsInput,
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
    /** Deletes a ticket with everything that was written in it. */
    HttpApiEndpoint.delete("remove", "/tickets/:id", { params, error }).annotate(NeedsOfStaff, "support.delete"),
    /** Makes one ticket of several, and answers which one it is. */
    HttpApiEndpoint.post("merge", "/ticket-mergers", { payload: TicketMerger, success: TicketId, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Changes some tickets in the same way. Those that are gone by now are left out. */
    HttpApiEndpoint.post("editSome", "/ticket-edits", { payload: TicketsEdit, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Gives some tickets to a department and to somebody there, with a note for them in each. */
    HttpApiEndpoint.post("handOverSome", "/ticket-handovers", { payload: TicketsHandover, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Deletes some tickets with all that was said in them. */
    HttpApiEndpoint.post("removeSome", "/ticket-removals", { payload: TicketRemoval, error }).annotate(
      NeedsOfStaff,
      "support.delete",
    ),
    /** Changes nothing. It says what would be deleted with those tickets. */
    HttpApiEndpoint.post("foreseeRemoval", "/ticket-removals/consequences", {
      payload: SomeTickets,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    /** Makes a ticket of some messages of another one. */
    HttpApiEndpoint.post("split", "/tickets/:id/splits", {
      params,
      payload: TicketSplit,
      success: MadeTicket,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Answers in a ticket, also with a note to colleagues beside it, or writes nothing but such a note. */
    HttpApiEndpoint.post("answer", "/tickets/:id/replies", {
      params,
      payload: withFiles(StaffReplyInput),
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    /**
     * Has an answer sent in half a minute. Until then it can be taken back. If somebody else writes in the ticket before,
     * it is not sent, but becomes a draft again, and whoever has written it gets a mail.
     */
    HttpApiEndpoint.put("answerSoon", "/tickets/:id/sending", {
      params,
      payload: withFiles(StaffReplyInput),
      success: Sending,
      error,
    })
      .annotate(NeedsOfStaff, "support.change")
      .middleware(UploadLimit),
    /** Takes back an answer that is not sent yet. It is a draft again, without its files. */
    HttpApiEndpoint.delete("takeBack", "/tickets/:id/sending", { params, success: DraftView, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** What was begun in a ticket and is not sent yet, by the one who asks and by their colleagues. */
    HttpApiEndpoint.get("drafts", "/tickets/:id/drafts", { params, success: Drafts, error }),
    /** Keeps what the one who asks has written so far. Without any text nothing is kept. An answer takes the draft away. */
    HttpApiEndpoint.put("saveDraft", "/tickets/:id/draft", {
      params,
      payload: DraftInput,
      success: Schema.NullOr(DraftView),
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /**
     * What can be put into an answer in this ticket: canned replies, in which the placeholders are filled in already, and
     * articles of the help that whoever asked can open. Name the canned replies that you use in `canned` of the answer.
     */
    HttpApiEndpoint.get("readyTexts", "/tickets/:id/ready-texts", {
      params,
      query: ReadyFilter,
      success: ReadyTexts,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /**
     * Goes on with what a colleague has begun, who has no draft any more then. It comes below what the one who asks has
     * written, and is a note if one of the two was.
     */
    HttpApiEndpoint.post("takeDraft", "/tickets/:id/draft/takeover", {
      params,
      payload: DraftOwner,
      success: DraftView,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /**
     * Says that the one who asks has the ticket open, and answers which colleagues have, too. It holds for two minutes, so
     * a page says it again every now and then.
     */
    HttpApiEndpoint.put("arrive", "/tickets/:id/presence", { params, success: Schema.Array(Present), error }).annotate(
      NeedsOfStaff,
      "support",
    ),
    /** Says that the one who asks does not have the ticket open any more. */
    HttpApiEndpoint.delete("leave", "/tickets/:id/presence", { params, error }).annotate(NeedsOfStaff, "support"),
    /** The tickets that colleagues have open, for a list of tickets. */
    HttpApiEndpoint.get("present", "/ticket-presence", { success: Schema.Array(PresentInTicket), error }),
    /**
     * Blacks out words wherever they stand in the ticket: in its subject and its messages, in the mails that repeated
     * them, and in those that came in. It cannot be undone. Mails that others have already stay as they are.
     */
    HttpApiEndpoint.post("redact", "/tickets/:id/redactions", { params, payload: Redaction, error }).annotate(
      NeedsOfStaff,
      "support.change",
    ),
    /** Changes nothing. It says in how many messages and mails those words stand. */
    HttpApiEndpoint.post("foreseeRedaction", "/tickets/:id/redactions/consequences", {
      params,
      payload: Redaction,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Deletes a message of a ticket with its files. The last one that both sides see has to stay. */
    HttpApiEndpoint.delete("removeReply", "/tickets/:id/replies/:replyId", {
      params: reply,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    /** Who pays for work in the ticket: their taxes, and the day of their next invoice. */
    HttpApiEndpoint.get("payer", "/tickets/:id/payer", { params, success: Payer, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /**
     * Bills the customer of the ticket for work: an amount becomes a billable item, hours become a project. With an offer they get
     * a mail first. They can accept it for 14 days, and nothing is billed before.
     */
    HttpApiEndpoint.post("bill", "/tickets/:id/bills", { params, payload: TicketBill, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Takes paid work back that the customer has not answered yet. */
    HttpApiEndpoint.delete("withdrawFee", "/tickets/:id/fees/:feeId", {
      params: { ...params, feeId: TicketFeeId },
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Plans something that is done with the ticket later. */
    HttpApiEndpoint.post("plan", "/tickets/:id/plans", {
      params,
      payload: TicketPlanInput,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Does not do what was planned for a ticket. */
    HttpApiEndpoint.delete("dropPlan", "/tickets/:id/plans/:planId", {
      params: { ...params, planId: TicketPlanId },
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
    /** Takes a mail into the ticket that was held as its sender is not known there. */
    HttpApiEndpoint.post("admit", "/tickets/:id/held-mails/:reply", {
      params: held,
      payload: Admission,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Takes a mail that was held out of the ticket. The log of the mails keeps what it said. */
    HttpApiEndpoint.delete("dismissMail", "/tickets/:id/held-mails/:reply", {
      params: held,
      error,
    }).annotate(NeedsOfStaff, "support.delete"),
    /** A file of a ticket. */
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
    /** The departments that answer tickets. */
    HttpApiEndpoint.get("departments", "/departments", { success: Schema.Array(DepartmentView), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Adds a department. */
    HttpApiEndpoint.post("addDepartment", "/departments", {
      payload: DepartmentInput,
      success: DepartmentId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Changes a department. */
    HttpApiEndpoint.put("editDepartment", "/departments/:id", {
      params: department,
      payload: DepartmentInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Puts the departments in another order, in which people choose among them. */
    HttpApiEndpoint.put("arrangeDepartments", "/departments", { payload: orderOf(DepartmentId), error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** How many tickets of each department are not closed. One without any is not among them. */
    HttpApiEndpoint.get("departmentCounts", "/department-counts", {
      success: Schema.Array(DepartmentCount),
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** To which departments each administrator belongs, and how many tickets they take care of. */
    HttpApiEndpoint.get("departmentMembers", "/department-members", {
      success: Schema.Array(DepartmentMember),
      error,
    }).annotate(NeedsOfStaff, "admins"),
    /** A department, and how it did in the last 30 days: new tickets, answers in time, and what those who asked thought. */
    HttpApiEndpoint.get("department", "/departments/:id", {
      params: department,
      success: DepartmentDetail,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** What names a department, and names another one once it is removed. */
    HttpApiEndpoint.get("departmentUses", "/departments/:id/uses", {
      params: department,
      success: DepartmentUses,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /**
     * Removes a department. Another one takes its place at tickets, in rules, in plans, and in notifications and views, and
     * gets its staff, its custom fields with what was filled in, its addresses and its mailboxes.
     */
    HttpApiEndpoint.delete("removeDepartment", "/departments/:id", {
      params: department,
      query: { successor: DepartmentId },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    /** Within which time tickets are answered, when somebody is there, who is reminded, and how many answers were in time. */
    HttpApiEndpoint.get("replyTimes", "/reply-times", { success: ReplyTimesView, error }),
    /**
     * Says all of that anew. When an answer to somebody who waits already is due stays as it is. For a department that
     * is not named, the same holds as for all.
     */
    HttpApiEndpoint.put("setReplyTimes", "/reply-times", { payload: ReplyTimesInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** The administrators who can work on tickets, and the departments of each. */
    HttpApiEndpoint.get("colleagues", "/colleagues", { success: Schema.Array(ColleagueView), error }),
    /** The statuses that a ticket can have. */
    HttpApiEndpoint.get("statuses", "/ticket-statuses", { success: Schema.Array(TicketStatus), error }),
    /** How many tickets have each status. One that no ticket has is not among them. */
    HttpApiEndpoint.get("statusCounts", "/ticket-statuses/counts", {
      success: Schema.Array(TicketStatusCount),
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** What names a status, and names another one once it is removed. */
    HttpApiEndpoint.get("statusUses", "/ticket-statuses/:id/uses", {
      params: { id: OwnTicketStatusId },
      success: Uses,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** Puts the statuses of tickets in another order, in which people choose among them. */
    HttpApiEndpoint.put("arrangeStatuses", "/ticket-statuses", {
      payload: orderOf(TicketStatusId),
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Adds a status that a ticket can have. */
    HttpApiEndpoint.post("addStatus", "/ticket-statuses", {
      payload: TicketStatusInput,
      success: TicketStatusId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Changes a status that a ticket can have. */
    HttpApiEndpoint.put("editStatus", "/ticket-statuses/:id", {
      params: { id: TicketStatusId },
      payload: TicketStatusEdit,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Removes a status. Another one takes its place at tickets, in rules, in plans, and in notifications and views. */
    HttpApiEndpoint.delete("removeStatus", "/ticket-statuses/:id", {
      params: { id: OwnTicketStatusId },
      query: { successor: TicketStatusId },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    /** The rules by which wsctl does something with tickets by itself. */
    HttpApiEndpoint.get("rules", "/ticket-rules", { success: Schema.Array(TicketRuleView), error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
    /** One of the rules for tickets. */
    HttpApiEndpoint.get("rule", "/ticket-rules/:id", {
      params: { id: TicketRuleId },
      success: TicketRuleView,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** Adds a rule for tickets after all others. It is about the tickets that are opened from then on. */
    HttpApiEndpoint.post("addRule", "/ticket-rules", {
      payload: TicketRuleInput,
      success: TicketRuleId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Puts the rules in another order. Each of them looks at what the one before has left. */
    HttpApiEndpoint.put("arrangeRules", "/ticket-rules", {
      payload: orderOf(TicketRuleId),
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /**
     * Which of the tickets of the last days a rule would have been about, beside what it is about now, and how many mails
     * it would have sent. It changes nothing, and nobody gets a mail. Whoever asks sees only the tickets of their
     * departments.
     */
    HttpApiEndpoint.post("tryRule", "/ticket-rule-trials", {
      payload: TicketRuleTrial,
      success: TicketRuleHits,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings"),
    /** Changes a rule for tickets. It looks anew at those with which it was done. */
    HttpApiEndpoint.put("editRule", "/ticket-rules/:id", {
      params: { id: TicketRuleId },
      payload: TicketRuleInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Deletes a rule for tickets. */
    HttpApiEndpoint.delete("removeRule", "/ticket-rules/:id", { params: { id: TicketRuleId }, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** The answers that staff have ready. */
    HttpApiEndpoint.get("cannedReplies", "/canned-replies", { success: Schema.Array(CannedReplyView), error }),
    /** The custom fields that placeholders can name in canned replies, answers, rules and plans. */
    HttpApiEndpoint.get("placeholders", "/placeholders", { success: Schema.Array(FieldPlaceholder), error }),
    /** Adds an answer that staff have ready. */
    HttpApiEndpoint.post("addCannedReply", "/canned-replies", {
      payload: CannedReplyInput,
      success: CannedReplyId,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Changes an answer that staff have ready. */
    HttpApiEndpoint.put("editCannedReply", "/canned-replies/:id", {
      params: cannedReply,
      payload: CannedReplyInput,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Deletes an answer that staff have ready. */
    HttpApiEndpoint.delete("removeCannedReply", "/canned-replies/:id", { params: cannedReply, error }).annotate(
      NeedsOfStaff,
      "support.delete",
    ),
    /** The filters that keep mails from becoming tickets. */
    HttpApiEndpoint.get("mailFilters", "/mail-filters", { success: Schema.Array(MailFilterView), error }),
    /** Adds a filter that keeps mails from becoming tickets. */
    HttpApiEndpoint.post("addMailFilter", "/mail-filters", {
      payload: MailFilterInput,
      success: MailFilterId,
      error,
    }).annotate(NeedsOfStaff, "support.change"),
    /** Deletes a filter of mails. */
    HttpApiEndpoint.delete("removeMailFilter", "/mail-filters/:id", { params: mailFilter, error }).annotate(
      NeedsOfStaff,
      "support.delete",
    ),
  )
  .annotate(AreaOfStaff, "support")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
