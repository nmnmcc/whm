/** What a mail or a file of an account is about, with how that stands now. */
import { Schema } from "effect";

import { ProjectId, QuoteId, TicketId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { ProjectStatus } from "./Projects.ts";
import { DomainName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";
import { TicketStatus } from "./TicketStatus.ts";
import { type ContactPermission, DomainStatus, OwnOrderStatus, QuoteStage, ServiceStatus } from "./Vocabulary.ts";

export const OwnMatter = Schema.TaggedUnion({
  Invoice: { ...InvoiceName.fields, total: Money },
  Order: { ...OrderName.fields, status: OwnOrderStatus },
  Quote: { id: QuoteId, number: Schema.String, stage: QuoteStage },
  Service: { ...ServiceName.fields, status: ServiceStatus },
  Domain: { ...DomainName.fields, status: DomainStatus },
  Ticket: { id: TicketId, number: TicketNumber, subject: Schema.String, status: TicketStatus },
  Project: { id: ProjectId, title: Schema.String, status: ProjectStatus },
});
export type OwnMatter = typeof OwnMatter.Type;

/** What somebody may see in an account who learns there how such a thing stands. */
export const needsOfMatter = {
  Invoice: "billing",
  Order: "orders",
  Quote: "quotes",
  Service: "services",
  Domain: "domains",
  Ticket: "support",
  Project: "projects",
} as const satisfies Readonly<Record<OwnMatter["_tag"], ContactPermission>>;
