/** The states of things, each in the colour that says whether someone has to care. */
import type { Html } from "effect/ui/html";

import type { DisputeState } from "#domain/Disputes";
import type { FeeStanding } from "#domain/Fees";
import type { HoldKind } from "#domain/Hold";
import type { CertificateState, Leading } from "#domain/Hosted";
import type { PayoutState } from "#domain/Payouts";
import type { DeliveryState } from "#domain/Peppol";
import type { ProjectStatus } from "#domain/Projects";
import { type TicketTurn, turnOf } from "#domain/Support";
import type { TicketStatus } from "#domain/TicketStatus";
import type {
  ContactState,
  CustomerStatus,
  DomainStatus,
  FileStanding,
  InvoiceStatus,
  IssueStatus,
  OrderStatus,
  OwnOrderStatus,
  ProjectMeaning,
  QuoteStage,
  ServiceStatus,
  TaskState,
  TicketMeaning,
} from "#domain/Vocabulary";
import { projectStatusName, statusName } from "#localization/Statuses";

import { Status, type Mood, Tag } from "./Show.ts";
import type { Wording } from "./Words.ts";

type Vocabulary = Wording["messages"]["vocabulary"];

const badge =
  <State extends string>(
    names: (vocabulary: Vocabulary) => Readonly<Record<State, string>>,
    moods: Readonly<Record<State, Mood>>,
  ) =>
  <M>(h: Html.H<M>, { messages: { vocabulary } }: Wording, state: State) =>
    Status(h, moods[state], names(vocabulary)[state]);

export const CustomerBadge = badge<CustomerStatus>((names) => names.customerStatus, {
  active: "good",
  inactive: "quiet",
  closed: "quiet",
});

export const ContactBadge = badge<ContactState>((names) => names.contactState, {
  member: "good",
  over: "quiet",
  invited: "warn",
  missed: "bad",
  copies: "quiet",
});

export const InvoiceBadge = badge<InvoiceStatus>((names) => names.invoiceStatus, {
  draft: "quiet",
  unpaid: "warn",
  paid: "good",
  cancelled: "quiet",
  refunded: "quiet",
});

/** One that waits has not reached the access point, which may need staff. */
export const DeliveryBadge = badge<DeliveryState>((names) => names.deliveryState, {
  waiting: "warn",
  transit: "quiet",
  delivered: "good",
  failed: "bad",
});

export const DisputeBadge = badge<DisputeState>((names) => names.disputeState, {
  answer: "bad",
  waits: "warn",
  won: "good",
  lost: "quiet",
});

export const FileBadge = badge<FileStanding>((names) => names.fileStanding, {
  internal: "quiet",
  shared: "quiet",
  to_sign: "warn",
  signed: "good",
});

export const PayoutBadge = badge<PayoutState>((names) => names.payoutState, {
  waiting: "warn",
  paid: "good",
  declined: "quiet",
  withdrawn: "quiet",
});

export const FeeBadge = badge<FeeStanding>((names) => names.feeStanding, {
  offered: "warn",
  accepted: "good",
  declined: "quiet",
  withdrawn: "quiet",
  expired: "quiet",
});

export const HoldBadge = badge<HoldKind>((names) => names.hold, {
  Payment: "quiet",
  Transfer: "quiet",
  Promise: "quiet",
  Postponed: "quiet",
  Objection: "quiet",
  Collections: "bad",
});

export const QuoteBadge = badge<QuoteStage>((names) => names.quoteStage, {
  draft: "quiet",
  delivered: "warn",
  on_hold: "quiet",
  accepted: "good",
  lost: "quiet",
  withdrawn: "quiet",
});

export const OwnOrderBadge = badge<OwnOrderStatus>((names) => names.ownOrderStatus, {
  pending: "warn",
  active: "good",
  cancelled: "quiet",
});

export const OrderBadge = badge<OrderStatus>((names) => names.orderStatus, {
  pending: "warn",
  active: "good",
  cancelled: "quiet",
  fraud: "bad",
});

export const ServiceBadge = badge<ServiceStatus>((names) => names.serviceStatus, {
  pending: "warn",
  active: "good",
  completed: "good",
  suspended: "bad",
  terminated: "quiet",
  cancelled: "quiet",
  fraud: "bad",
});

export const DomainBadge = badge<DomainStatus>((names) => names.domainStatus, {
  pending: "warn",
  pending_registration: "warn",
  pending_transfer: "warn",
  active: "good",
  grace: "bad",
  redemption: "bad",
  expired: "bad",
  cancelled: "quiet",
  transferred_away: "quiet",
  fraud: "bad",
});

const moodOf: Readonly<Record<TicketMeaning, Mood>> = {
  waiting: "warn",
  held: "quiet",
  resting: "good",
  done: "quiet",
};

/** The status of a ticket, in the colour that the operator chose, or else the one of its meaning. */
export const TicketBadge = <M>(h: Html.H<M>, words: Wording, status: TicketStatus) =>
  status.hue === null
    ? Status(h, moodOf[status.meaning], statusName(words, status))
    : Tag(h, status.hue, statusName(words, status));

const moodOfTurn: Readonly<Record<TicketTurn, Mood>> = { yours: "warn", open: "info", closed: "quiet" };

/** The same for whoever asked, who has to know whose turn it is and nothing else. */
export const OwnTicketBadge = <M>(h: Html.H<M>, { messages: { vocabulary } }: Wording, status: TicketStatus) => {
  const turn = turnOf(status);
  return Status(h, moodOfTurn[turn], vocabulary.ticketTurn[turn]);
};

export const TaskBadge = badge<TaskState>((names) => names.taskState, {
  open: "quiet",
  begun: "info",
  waiting: "warn",
  done: "good",
});

/** A project that is done needs nobody any more. */
const projectMoods: Readonly<Record<ProjectMeaning, Mood>> = { open: "info", done: "quiet" };

/** The status of a project, in the colour that the operator chose, or else the one of its meaning. */
export const ProjectBadge = <M>(h: Html.H<M>, words: Wording, status: ProjectStatus) =>
  status.hue === null
    ? Status(h, projectMoods[status.meaning], projectStatusName(words, status))
    : Tag(h, status.hue, projectStatusName(words, status));

/** A domain that leads elsewhere may do so on purpose, as its websites are elsewhere. */
export const LeadingBadge = badge<Leading>((names) => names.leading, {
  here: "good",
  elsewhere: "warn",
  nowhere: "bad",
  unknown: "quiet",
});

export const CertificateBadge = badge<CertificateState>((names) => names.certificateState, {
  valid: "good",
  expiring: "warn",
  invalid: "bad",
  missing: "bad",
});

export const IssueBadge = badge<IssueStatus>((names) => names.issueStatus, {
  reported: "bad",
  investigating: "bad",
  identified: "warn",
  in_progress: "warn",
  scheduled: "quiet",
  resolved: "good",
});
