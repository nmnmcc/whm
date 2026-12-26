/**
 * Mails that come back, or are answered. A mail server that cannot deliver a mail writes a
 * report to its sender (RFC 3464), with the headers of the mail. The ID among
 * them says which mail it was, and who did not get it. Nobody knows that ID
 * but wsctl, its reader and the servers in between, so no stranger can say
 * of a mail that it came back.
 */
import { and, eq, gt, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate, Result, Schema, String, Struct } from "effect";
import { Base64Url } from "effect/encoding";
import type { Email as Mail } from "postal-mime";

import { MailId } from "#domain/Ids";
import type { Email } from "#domain/Text";

import { Database, Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import { mailStaff } from "../Jobs.ts";
import { audit, Office } from "../Operation.ts";
import * as Notices from "./Notices.ts";

const { campaignRecipients, emailLogs } = tables;

/** The ID of a mail to one reader. It is the same when the mail is sent again. */
export const idOf = (mailId: MailId, reader: Email): string => `${mailId}.${Base64Url.encode(reader)}`;

const written = new RegExp(`(${Notices.uuid})\\.([\\w-]+)@`, "g");

/** The mails and their readers in headers, where anyone can write anything. */
const readersIn = (headers: ReadonlyArray<string>) =>
  pipe(
    headers,
    Array.flatMap((header) => Array.fromIterable(String.matchAll(written)(header))),
    Array.take(20),
    Array.flatMap(([, mailId, reader = ""]) =>
      Option.toArray(
        Option.all({
          mailId: Schema.decodeUnknownOption(MailId)(mailId),
          reader: Result.getSuccess(Base64Url.decodeString(reader)),
        }),
      ),
    ),
  );

/** A mail that came back. */
export interface Returned {
  /** The headers that name it. */
  readonly names: ReadonlyArray<string>;
  /** Why, in the words of the mail server. */
  readonly reason: string;
}

/** The beginning of a part of a mail. What a report says is short. In bytes. */
const mostRead = 64 * 1024;

const textOf = (content: ArrayBuffer | Uint8Array | string): string =>
  Predicate.isString(content)
    ? String.takeLeft(mostRead)(content)
    : new TextDecoder().decode(content.slice(0, mostRead));

/** The headers of each block, where a header that goes on in the next line is one line. */
const blocksOf = (text: string): ReadonlyArray<string> =>
  pipe(text, String.replace(/\r\n?/g, "\n"), String.replace(/\n[ \t]+/g, " "), String.split(/\n{2,}/));

const fieldOf = (block: string, name: string): Option.Option<string> =>
  pipe(
    String.split("\n")(block),
    Array.findFirst((line) => String.startsWith(`${name}:`)(String.toLowerCase(line))),
    Option.map((line) => String.trim(String.slice(name.length + 1)(line))),
    Option.filter(String.isNonEmpty),
  );

const longestReason = 1000;

/** Without the kind of words in front, such as `smtp;`, and in one line of a length that people read. */
const reasonOf = (diagnosis: string): string =>
  pipe(
    diagnosis,
    String.replace(/^[\w-]+\s*;\s*/, ""),
    String.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " "),
    String.takeLeft(longestReason),
    String.toWellFormed,
    String.trim,
  );

const named = ["message/rfc822", "message/global", "text/rfc822-headers", "message/global-headers"];

/** What a message says of a mail that came back, if it is a report of one. That a mail is only late is none. */
export const returnedIn = ({ attachments, headers }: Mail): Option.Option<Returned> => {
  const isReport = Array.some(
    headers,
    ({ key, value }) => key === "content-type" && /^\s*multipart\/report\b/i.test(value),
  );
  if (!isReport) return Option.none();
  const textsOf = (...types: ReadonlyArray<string>) =>
    Array.flatMap(attachments, ({ content, mimeType }) => (Array.contains(types, mimeType) ? [textOf(content)] : []));
  const names = [
    ...Array.flatMap(headers, ({ key, value }) => (key === "in-reply-to" || key === "references" ? [value] : [])),
    ...Array.flatMap(textsOf(...named), (text) =>
      Array.flatMap(Array.take(blocksOf(text), 1), (block) =>
        Array.getSomes([fieldOf(block, "message-id"), fieldOf(block, "references")]),
      ),
    ),
  ];
  return pipe(
    textsOf("message/delivery-status", "message/global-delivery-status"),
    Array.flatMap(blocksOf),
    Array.findFirst((block) => Option.exists(fieldOf(block, "action"), (action) => /^failed\b/i.test(action))),
    Option.flatMap((block) => Option.orElse(fieldOf(block, "diagnostic-code"), () => fieldOf(block, "status"))),
    Option.map((diagnosis) => ({ names, reason: reasonOf(diagnosis) })),
  );
};

/** The mail that somebody answers. Its ID is unknown to others, but a header can as well name one that never was. */
export const answered = Effect.fn("Returns.answered")(function* (names: ReadonlyArray<string>) {
  const { read } = yield* Database;
  const ids = Array.map(readersIn(names), Struct.get("mailId"));
  const sent = yield* read.query.emailLogs.findMany({
    columns: { mailId: true },
    where: { mailId: { in: ids }, sentAt: { isNotNull: true } },
  });
  return Option.getOrNull(Array.findFirst(ids, (id) => Array.some(sent, ({ mailId }) => mailId === id)));
});

/** Whoever knows that an address is dead need not be told of every mail to it. */
const quiet = Duration.days(30);

type Known = Pick<typeof emailLogs.$inferSelect, "customerId" | "id" | "kind" | "mailId" | "recipient">;

/** Whether the staff know nothing yet of an address, and will not see it at the campaign that wrote to it. */
const isNews = Effect.fnUntraced(function* ({ id, mailId, recipient }: Known) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const others = yield* read.$count(
    emailLogs,
    and(
      eq(emailLogs.recipient, recipient),
      ne(emailLogs.id, id),
      isNotNull(emailLogs.returned),
      gt(emailLogs.sentAt, DateTime.subtractDuration(now, quiet)),
    ),
  );
  return others === 0 && (yield* read.$count(campaignRecipients, eq(campaignRecipients.mailId, mailId))) === 0;
});

/**
 * Notes at a mail that it came back, and tells the staff. Of a mail to themselves they are not told, as that would come
 * back as well. Answers whether wsctl has sent such a mail.
 */
export const note = Effect.fn("Returns.note")(function* ({ names, reason }: Returned) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const readers = readersIn(names);
  const marks = Notices.marksIn(names);
  const sent = yield* read.query.emailLogs.findMany({
    columns: { id: true, customerId: true, kind: true, mailId: true, recipient: true },
    where: { mailId: { in: Array.map([...readers, ...marks], ({ mailId }) => mailId) }, sentAt: { isNotNull: true } },
  });
  const meant = yield* Effect.filter(sent, (mail) =>
    Array.some(readers, ({ mailId, reader }) => mailId === mail.mailId && reader === mail.recipient)
      ? Effect.succeed(true)
      : Effect.map(
          Effect.forEach(
            Array.filter(marks, ({ mailId }) => mailId === mail.mailId),
            (mark) => Notices.isGenuine(mark, mail.recipient, now),
          ),
          Array.some((isGenuine) => isGenuine),
        ),
  );
  const noted = yield* writer
    .update(emailLogs)
    .set({ returned: reason })
    .where(
      and(
        inArray(
          emailLogs.id,
          Array.map(meant, ({ id }) => id),
        ),
        isNull(emailLogs.returned),
      ),
    )
    .returning({ id: emailLogs.id });
  yield* Effect.forEach(
    Array.filter(meant, ({ id, kind }) => kind !== "staff" && Array.some(noted, (one) => one.id === id)),
    Effect.fnUntraced(function* (mail) {
      const { customerId, id, recipient } = mail;
      yield* audit({ _tag: "MailReturned", recipient, reason }, customerId);
      if (yield* isNews(mail)) yield* mailStaff({ _tag: "StaffMailReturned", logId: id });
    }),
    { discard: true },
  );
  return Array.isReadonlyArrayNonEmpty(meant);
});
