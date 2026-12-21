/** The keys that let guests read their tickets, derived when needed rather than stored. */
import { Effect, Option, Redacted, Result } from "effect";
import { Base64Url } from "effect/encoding";

import type { TicketId } from "#domain/Ids";

import { Vault } from "./security/Vault.ts";

/** A key is a mark of the ticket, so a copy of the database alone cannot make one. */
export const forTicket = (id: TicketId) =>
  Effect.map(
    Vault.use((vault) => vault.mark("ticket", id)),
    (mark) => Redacted.make(Base64Url.encode(mark)),
  );

/** Whether a presented key is the one derived for this ticket by any key still kept. */
export const matches = (id: TicketId, given: Redacted.Redacted) =>
  Effect.suspend(() => {
    const mark = Result.getSuccess(Base64Url.decode(Redacted.value(given)));
    return Option.isNone(mark) ? Effect.succeed(false) : Vault.use((vault) => vault.isMark("ticket", id, mark.value));
  });
