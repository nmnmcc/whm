/** Mails that go out by themselves some days before or after something, once for each time that it happens. */
import { Schema } from "effect";

import { CustomerConditions, ServiceConditions } from "./Conditions.ts";
import { FollowUpId } from "./Ids.ts";
import { type Topic, TranslatedDraft } from "./Message.ts";
import { Line } from "./Text.ts";

const days = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));

/** The day on which a mail goes out, and for which services. */
export const Moment = Schema.TaggedUnion({
  /** Days after someone has become a customer. */
  Registered: { days },
  /** Days after an order that was accepted. */
  Ordered: { days, of: ServiceConditions },
  /** Days before the next period of a running service begins. */
  Renewal: { days, of: ServiceConditions },
  /** Days after a service has ended. */
  Ended: { days, of: ServiceConditions },
});
export type Moment = typeof Moment.Type;

/** What a mail at such a moment is about, and so what its text can name. An order can have many services. */
export const topics: Readonly<Record<Moment["_tag"], Topic>> = {
  Registered: "Customer",
  Ordered: "Customer",
  Renewal: "Service",
  Ended: "Service",
};

/** When it goes out, and to whom. */
export const FollowUpConditions = Schema.Struct({ moment: Moment, customers: CustomerConditions });

export const FollowUpInput = Schema.Struct({
  /** For the staff alone. */
  name: Line,
  /** What has come while it is off is not made up for. */
  enabled: Schema.Boolean,
  conditions: FollowUpConditions,
  draft: TranslatedDraft,
  /** News and offers, which only those get who want them. */
  isMarketing: Schema.Boolean,
});
export type FollowUpInput = typeof FollowUpInput.Type;

export const FollowUpEntry = Schema.Struct({
  id: FollowUpId,
  name: Schema.String,
  enabled: Schema.Boolean,
  moment: Moment,
  /** Which customers get it at that moment. */
  conditions: CustomerConditions,
  /** How often it was sent, and when for the last time. */
  sent: Schema.Int,
  lastSentAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type FollowUpEntry = typeof FollowUpEntry.Type;

export const FollowUpView = Schema.Struct({ ...FollowUpInput.fields, id: FollowUpId });
export type FollowUpView = typeof FollowUpView.Type;
