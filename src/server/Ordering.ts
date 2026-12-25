/** The record of an order, whatever is ordered with it. */
import { Effect, Option } from "effect";

import type { Amount } from "#domain/Amount";
import type { PromotionId, UpgradeId } from "#domain/Ids";
import { visitorAt } from "#domain/Network";

import { Actor, type ActorKind } from "./Actor.ts";
import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Account, auditAccount, first, known, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Standing from "./Standing.ts";

/** Who places an order, and from where if it is not staff, whose address says nothing of the customer. */
const placedBy = (actor: ActorKind) => {
  if (actor._tag === "Admin") return { adminId: actor.id };
  return actor._tag === "User" ? { userId: actor.id, ip: Option.getOrNull(visitorAt(actor.ip)) } : {};
};

/** Writes down what is ordered, by whom and when. */
export const enter = Effect.fn("Ordering.enter")(function* ({
  isAccepted = false,
  ...ordered
}: {
  readonly total: Amount;
  /** Whether nobody has to look at it first. */
  readonly isAccepted?: boolean;
  readonly promotionId?: PromotionId | null;
  readonly upgradeId?: UpgradeId;
  readonly notes?: string;
  readonly toTell?: boolean;
}) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now, today } = yield* Office;
  const order = yield* known(
    first(
      writer
        .insert(tables.orders)
        .values({
          ...ordered,
          ...(isAccepted ? { status: "active", acceptedAt: now } : {}),
          customerId: customer.id,
          number: yield* Tokens.text(10, "0123456789"),
          placedOn: today,
          ...placedBy(yield* Actor),
        })
        .returning(),
    ),
  );
  // Whoever orders is there again.
  if (customer.status === "inactive") yield* Standing.mark("active");
  yield* auditAccount({ _tag: "OrderPlaced", orderId: order.id, order: order.number });
  return order;
});
