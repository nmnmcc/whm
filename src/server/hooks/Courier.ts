/**
 * Brings an event to where its hook leads, and notes what came back. A hook
 * through which nothing gets any more is told to the staff once, and not
 * with each event that is given up.
 */
import { and, eq, isNull } from "drizzle-orm";
import { Array, DateTime, Effect, pipe, Result, Schema, String } from "effect";

import type { NotFound, Refused } from "#domain/Errors";
import { type Attempt, Event } from "#domain/Hooks";
import { type HookDeliveryId, MailId } from "#domain/Ids";
import { companyCountry } from "#domain/Settings";

import { Database, Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import * as Modules from "../Modules.ts";
import * as Channels from "../modules/Channels.ts";
import type { ModuleError } from "../modules/ModuleError.ts";
import { asked, inquiry, Office, operation } from "../Operation.ts";
import { Postman } from "../Postman.ts";
import { wordingFor } from "../Wording.ts";
import { destinationOf, secretsOf } from "./Hooks.ts";
import { tellingOf } from "./Telling.ts";

const { hookDeliveries, hooks } = tables;

const jsonOf = Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(Event)));

/** In characters. Whoever looks for a mistake needs the beginning of an answer. */
const longest = 2000;

/** Text of another system as the database can hold it. */
const readable = (text: string): string =>
  pipe(text, String.replaceAll("\0", ""), String.slice(0, longest)).toWellFormed();

export const find = Effect.fnUntraced(function* (id: HookDeliveryId) {
  const { read } = yield* Database;
  return yield* asked(read.query.hookDeliveries.findFirst({ where: { id }, with: { hook: true } }));
});
type Found = Effect.Success<ReturnType<typeof find>>;

interface Sent {
  readonly status: number | null;
  readonly answer: string;
  /** Whether it has arrived. */
  readonly verdict: Result.Result<void, ModuleError | NotFound | Refused>;
}

const unanswered = ({ verdict }: Pick<Sent, "verdict">): Sent => ({
  status: null,
  answer: Result.isFailure(verdict) && verdict.failure._tag === "ModuleError" ? verdict.failure.detail : "",
  verdict,
});

/** Sends it once, and answers with what came back. */
const send = Effect.fnUntraced(function* ({ event, hook, id }: Found) {
  const destination = yield* destinationOf(hook);
  if (destination._tag === "Mail") {
    const postman = yield* Postman;
    const recipient = { _tag: "Addresses", customerId: null, to: destination.to } as const;
    const message = { _tag: "StaffEvent", deliveryId: id } as const;
    // The mail has the ID of the delivery, so that nobody gets it twice when only some of the addresses were refused.
    return unanswered({
      verdict: yield* Effect.result(postman.deliver({ id: MailId.make(id), recipient, message })),
    });
  }
  const { settings } = yield* Office;
  const wording = wordingFor({ language: hook.language, region: companyCountry(settings), timeZone: null }, settings);
  const result = yield* Effect.result(
    Channels.send(destination, {
      id: event.id,
      json: yield* Effect.orDie(jsonOf(event)),
      secrets: yield* secretsOf(hook.id),
      telling: tellingOf(event, wording, yield* Modules.named),
    }),
  );
  if (Result.isFailure(result)) return unanswered({ verdict: Result.fail(result.failure) });
  const { status, text } = result.success;
  const sent: Sent = {
    status,
    answer: text,
    verdict: yield* Effect.result(Channels.judge(destination, result.success)),
  };
  return sent;
});

/** Brings it to where the hook leads, unless it has arrived already. Each try is noted. */
export const deliver = Effect.fn("Courier.deliver")(function* (id: HookDeliveryId) {
  const delivery = yield* inquiry(find(id));
  if (delivery.status === "delivered") return;
  const at = yield* DateTime.now;
  const { answer, status, verdict } = yield* inquiry(send(delivery));
  const attempt: Attempt = { at, status, answer: readable(answer) };
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer
        .update(hookDeliveries)
        .set({
          attempts: [...delivery.attempts, attempt],
          ...(Result.isSuccess(verdict) ? { status: "delivered" as const } : {}),
        })
        .where(eq(hookDeliveries.id, id));
      if (Result.isSuccess(verdict))
        yield* writer.update(hooks).set({ failingSince: null }).where(eq(hooks.id, delivery.hook.id));
    }),
  );
  yield* Effect.fromResult(verdict);
});

/** Notes that it is not tried any more. Answers whether it is the first that does not get through its hook. */
export const giveUp = Effect.fn("Courier.giveUp")(function* (id: HookDeliveryId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const [delivery] = yield* writer
    .update(hookDeliveries)
    .set({ status: "failed" })
    .where(eq(hookDeliveries.id, id))
    .returning({ hookId: hookDeliveries.hookId });
  if (delivery === undefined) return false;
  const failing = yield* writer
    .update(hooks)
    .set({ failingSince: now })
    .where(and(eq(hooks.id, delivery.hookId), isNull(hooks.failingSince)))
    .returning({ id: hooks.id });
  return Array.isReadonlyArrayNonEmpty(failing);
});
