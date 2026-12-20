/** The templates of the mails, in which operators replace the words of whm by their own. */
import { Schema, Struct } from "effect";

import { WelcomeTemplateId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Draft, type MessageName, TranslatedDraft } from "./Message.ts";
import { Line } from "./Text.ts";
import { MailKind } from "./Vocabulary.ts";

/** The names by which a template refers to facts. A name means the same in every message that has it. */
export const Variable = Schema.Literals([
  "amount",
  "balance",
  "changes",
  "company",
  "customer",
  "day",
  "details",
  "domain",
  "dueOn",
  "email",
  "end",
  "event",
  "expiresOn",
  "failures",
  "greeting",
  "invoice",
  "ip",
  "items",
  "link",
  "message",
  "name",
  "nameservers",
  "order",
  "password",
  "product",
  "quote",
  "reason",
  "server",
  "signature",
  "subject",
  "task",
  "ticket",
  "todo",
  "total",
  "username",
  "validUntil",
]);
export type Variable = typeof Variable.Type;

/** What every template can say: who writes, and who reads. */
export const common = ["company", "greeting", "name", "signature"] as const satisfies ReadonlyArray<Variable>;

/**
 * What the template of each message can say besides. What a message may lack,
 * such as the domain of a service, is empty then. `Custom` has no template,
 * because it is written for the occasion.
 */
export const facts = {
  Welcome: ["email", "link"],
  VerifyEmail: ["link"],
  ResetPassword: ["link"],
  Invitation: ["email", "link"],
  EmailChanged: ["email"],
  OrderConfirmation: ["order", "items", "total", "link"],
  InvoiceCreated: ["invoice", "items", "total", "balance", "dueOn", "link"],
  InvoiceReminder: ["invoice", "balance", "dueOn", "link"],
  InvoiceOverdue: ["invoice", "balance", "dueOn", "link"],
  InvoicePaid: ["invoice", "total", "link"],
  PaymentFailed: ["invoice", "balance", "dueOn", "link"],
  ServiceWelcome: ["product", "domain", "server", "ip", "nameservers", "username", "password", "link"],
  ServiceSuspended: ["product", "domain", "reason", "link"],
  ServiceUnsuspended: ["product", "domain", "link"],
  DomainRegistered: ["domain", "expiresOn", "link"],
  DomainTransferred: ["domain", "expiresOn", "link"],
  DomainRenewed: ["domain", "expiresOn", "link"],
  TicketOpened: ["ticket", "subject", "link"],
  TicketReplied: ["ticket", "subject", "message", "link"],
  QuoteDelivered: ["quote", "subject", "items", "total", "validUntil", "link"],
  CommissionPaid: ["amount"],
  StaffNewOrder: ["order", "customer", "items", "total", "link"],
  StaffTicket: ["ticket", "customer", "subject", "message", "link"],
  StaffAssignment: ["ticket", "customer", "subject", "message", "link"],
  StaffCancellation: ["customer", "product", "domain", "end", "reason", "link"],
  StaffProfile: ["customer", "changes", "link"],
  StaffFailure: ["task", "subject", "reason", "link"],
  StaffTodo: ["todo", "details", "dueOn", "link"],
  StaffSummary: ["day", "details", "failures", "link"],
  StaffEvent: ["event", "details", "link"],
} as const satisfies Record<Exclude<MessageName, "Custom">, ReadonlyArray<Variable>>;

/** A message that has a template. */
export const TemplateName = Schema.Literals(Struct.keys(facts));
export type TemplateName = typeof TemplateName.Type;

/** The variables that a message has besides the common ones. */
export type VariableOf<Name extends TemplateName> = (typeof facts)[Name][number];

/** Everything that the text of a message can refer to. */
export const variablesOf = (name: MessageName): ReadonlyArray<Variable> =>
  name === "Custom" ? common : [...common, ...facts[name]];

/** A template in the list of them. */
export const TemplateEntry = Schema.Struct({
  message: TemplateName,
  kind: MailKind,
  /** The languages in which the operator replaced the words of whm. */
  replaced: Schema.Array(Language),
  /** The message is not sent. */
  disabled: Schema.Boolean,
});
export type TemplateEntry = typeof TemplateEntry.Type;

/** A template as it is used in each language. */
export const TemplateView = Schema.Struct({
  ...TemplateEntry.fields,
  variables: Schema.Array(Variable),
  drafts: Schema.Record(Language, Draft),
});
export type TemplateView = typeof TemplateView.Type;

/** Whether a message is sent at all. */
export const TemplateState = TemplateView.mapFields(Struct.pick(["disabled"]));

/** Words to look at before they are used. */
export const Attempt = Schema.Struct({ language: Language, draft: Draft });
export type Attempt = typeof Attempt.Type;

/** A welcome of its own for some products. */
export const WelcomeTemplateInput = Schema.Struct({ name: Line, drafts: TranslatedDraft });
export type WelcomeTemplateInput = typeof WelcomeTemplateInput.Type;

export const WelcomeTemplateView = Schema.Struct({ ...WelcomeTemplateInput.fields, id: WelcomeTemplateId });
export type WelcomeTemplateView = typeof WelcomeTemplateView.Type;

/** A mail as it arrives. The text and the HTML say the same. */
export const Rendition = Schema.Struct({ subject: Schema.String, text: Schema.String, html: Schema.String });
export type Rendition = typeof Rendition.Type;
