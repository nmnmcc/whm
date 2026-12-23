/**
 * Lets administrators answer tickets by mail. Anyone can put any sender on a
 * mail, so whoever answers is known by a mark in the headers of the notice,
 * which programs repeat in those of an answer. Only wsctl can make it, for one
 * administrator and one ticket, so that a colleague who got the same notice
 * cannot speak for another.
 */
import { Array, DateTime, Duration, Effect, Number, Option, pipe, Result, Schema, String } from "effect";
import { Base64Url } from "effect/encoding";

import { MailId, TicketId } from "#domain/Ids";
import type { Email } from "#domain/Text";

import { Vault } from "../security/Vault.ts";

export interface Mark {
  readonly ticketId: TicketId;
  readonly mailId: MailId;
  readonly mark: Uint8Array;
}

/** Whoever forwards a notice gives its headers away, so they do not serve for ever. */
const lasting = Duration.days(30);

/** More than that nobody quotes, and a stranger can write what they like into headers. */
const mostMarks = 20;

/** An ID in a text. */
export const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const written = new RegExp(`(${uuid})\\.(${uuid})\\.([\\w-]+)@`, "g");

const textOf = ({ mailId, ticketId }: Pick<Mark, "mailId" | "ticketId">, reader: Email) =>
  Array.join([ticketId, mailId, reader], "\n");

/** The ID of a notice, which has the mark in it. It is the same when the notice is sent again. */
export const idOf = Effect.fnUntraced(function* (ticketId: TicketId, mailId: MailId, reader: Email) {
  const vault = yield* Vault;
  const mark = yield* vault.mark("answer", textOf({ ticketId, mailId }, reader));
  return Array.join([ticketId, mailId, Base64Url.encode(mark)], ".");
});

/** By what programs know that mails are about the same ticket. */
export const threadOf = (ticketId: TicketId): string => `ticket.${ticketId}`;

/** The ticket that headers name, for an answer whose subject does not. */
export const threadIn = (headers: ReadonlyArray<string>): Option.Option<TicketId> =>
  pipe(
    headers,
    Array.findFirst(String.match(new RegExp(`\\bticket\\.(${uuid})@`))),
    Option.flatMap(([, ticketId]) => Schema.decodeUnknownOption(TicketId)(ticketId)),
  );

/** The marks in headers such as `In-Reply-To` and `References`, where anyone can write anything. */
export const marksIn = (headers: ReadonlyArray<string>): ReadonlyArray<Mark> =>
  pipe(
    headers,
    Array.flatMap((header) => Array.fromIterable(String.matchAll(written)(header))),
    Array.take(mostMarks),
    Array.flatMap(([, ticketId, mailId, mark = ""]) =>
      Option.toArray(
        Option.all({
          ticketId: Schema.decodeUnknownOption(TicketId)(ticketId),
          mailId: Schema.decodeUnknownOption(MailId)(mailId),
          mark: Result.getSuccess(Base64Url.decode(mark)),
        }),
      ),
    ),
  );

/** When a mail was ordered, which its ID begins with. */
const orderedAt = (id: MailId) =>
  pipe(
    Number.parse(`0x${String.takeLeft(12)(String.replaceAll("-", "")(id))}`),
    Option.flatMap((millis) => DateTime.make(millis)),
  );

/** Whether wsctl has sent the notice with this mark to this reader, not too long ago. */
export const isGenuine = Effect.fnUntraced(function* (mark: Mark, reader: Email, now: DateTime.Utc) {
  const vault = yield* Vault;
  const isRecent = Option.exists(orderedAt(mark.mailId), (then) =>
    DateTime.isGreaterThan(DateTime.addDuration(then, lasting), now),
  );
  return isRecent && (yield* vault.isMark("answer", textOf(mark, reader), mark.mark));
});
