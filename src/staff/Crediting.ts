/** Who has changed the credit of a customer, as the lists of its changes say it. */
import type { Wording } from "#components/Words";
import { CreditReason } from "#domain/Credit";

/** What customers do themselves if no administrator has done it. */
const isTheirs = CreditReason.isAnyOf(["FundsAdded", "PayoutRequested", "PayoutReturned"]);

export const changerOf = (
  { messages }: Wording,
  { admin, reason }: { readonly admin: string | null; readonly reason: CreditReason },
  customer: string,
) => admin ?? (isTheirs(reason) ? customer : messages.vocabulary.actorKind.system);
