/** The tickets of an import with what was written in them. */
import { Array, DateTime, Effect, Option, Order, Result, Schema, String } from "effect";

import { TicketId, TicketReplyId } from "#domain/Ids";
import type { RowOf } from "#domain/Imports";
import { TicketNumber } from "#domain/Support";

import type * as tables from "../database/schema/index.ts";
import { Office } from "../Operation.ts";
import * as Support from "../Support.ts";
import type { Ground } from "./Ground.ts";
import { ofOwner, type Services } from "./Holdings.ts";
import { all, type Candidate, candidates, finder, judging, pass, repeats, unless, wherePossible } from "./Passing.ts";
import type { Customers } from "./People.ts";
import { readIn, type Tables } from "./Reading.ts";

type NewTicket = typeof tables.tickets.$inferInsert & { readonly id: TicketId };
type NewReply = typeof tables.ticketReplies.$inferInsert & { readonly id: TicketReplyId };

/** A message that both sides see, as far as it tells who waits for whom. */
type Said = Pick<RowOf<"messages">, "author" | "writtenAt">;

const latestFirst = Order.flip(Order.mapInput(DateTime.Order, ({ writtenAt }: Said) => writtenAt));

/** A number by which somebody can name a ticket here. */
const numberOf = (text: string) => Schema.decodeOption(TicketNumber)(String.toUpperCase(text));

export const tickets = Effect.fn("Tickets.tickets")(function* (
  ground: Ground,
  files: Tables,
  owners: Customers,
  services: Services,
) {
  const { settings } = yield* Office;
  const { catalog, taken } = ground;
  const messagesOf = Array.groupBy(
    Array.filter(readIn(files.messages), ({ internal }) => internal !== true),
    ({ ticket }) => ticket,
  );
  const numbers = new Set(Array.map([...taken.tickets, ...taken.aliases], ({ name }) => name));
  const isRepeated = repeats(readIn(files.tickets), ({ number = "" }) => Option.getOrNull(numberOf(number)));

  const judgeTicket = (record: RowOf<"tickets">, { recordId, row }: Candidate<"tickets">) => {
    const { given, may, must, problem } = judging("tickets", row.line);
    const said = Array.map(Array.sort(messagesOf[record.id] ?? [], latestFirst), ({ author, writtenAt }) => ({
      author,
      createdAt: writtenAt,
    }));
    const number = wherePossible("number", record.number, (text) =>
      Option.filter(numberOf(text), (own) => !numbers.has(own) && !isRepeated(record)),
    );
    return Result.gen(function* () {
      const owner = yield* may("customer", record.customer, owners.find);
      const { department, guestEmail, service, status } = yield* all({
        department: must("department", catalog.department(record.department)),
        status: must("status", catalog.status(record.status)),
        guestEmail: owner === null ? given("guestEmail", record.guestEmail) : Result.succeed(null),
        service:
          owner === null
            ? Result.succeed(null)
            : may("service", record.service, ofOwner(owner, "services", services.find)),
      });
      if (!Array.isArrayNonEmpty(said)) return yield* Result.fail([problem(null, { _tag: "Silent" })]);
      const ticket = {
        id: TicketId.make(recordId),
        departmentId: department.id,
        customerId: owner?.id ?? null,
        serviceId: service?.id ?? null,
        guestEmail,
        guestName: guestEmail === null ? null : (record.guestName ?? guestEmail),
        copies: [],
        // The other system does not say how somebody asked. Whom staff wrote to first did not ask at all.
        source: Array.lastNonEmpty(said).author === "staff" ? "staff" : "web",
        language: record.language ?? owner?.language ?? settings.language,
        subject: record.subject,
        status: status.id,
        priority: record.priority ?? "medium",
        ...Support.waiting(said),
        createdAt: Array.lastNonEmpty(said).createdAt,
      } satisfies Omit<NewTicket, "accessKey" | "number">;
      return { value: { ticket, number: number.value }, remarks: number.remarks };
    });
  };

  const passed = pass("tickets", yield* candidates(ground, "tickets", files.tickets, () => ""), judgeTicket);
  const find = finder(
    ground,
    "tickets",
    passed,
    ({ ticket }): Pick<NewTicket, "customerId" | "id"> => ticket,
    ({ recordId }) => ground.tickets.get(recordId),
  );

  const judgeMessage = (record: RowOf<"messages">, { recordId, row }: Candidate<"messages">) => {
    const { must, problem } = judging("messages", row.line);
    const isStaff = record.author === "staff";
    const admin = isStaff
      ? wherePossible("admin", record.admin, (name) => Result.getSuccess(catalog.admin(name)))
      : { value: null, remarks: [] };
    return Result.map(
      all({
        ticket: must("ticket", find(record.ticket)),
        isOfStaff: unless(record.internal === true && !isStaff, () =>
          problem("internal", { _tag: "Field", problem: { _tag: "Unknown" } }),
        ),
      }),
      ({ ticket }) => {
        const reply: NewReply = {
          id: TicketReplyId.make(recordId),
          ticketId: ticket.id,
          // Who asked is the customer or a guest, as the ticket is.
          author: isStaff ? "staff" : ticket.customerId === null ? "guest" : "customer",
          adminId: admin.value?.id ?? null,
          message: record.message,
          notation: record.markdown === true ? "markdown" : "plain",
          internal: record.internal ?? false,
          createdAt: record.writtenAt,
        };
        return { value: { reply, customerId: ticket.customerId ?? null }, remarks: admin.remarks };
      },
    );
  };

  const messages = pass(
    "messages",
    yield* candidates(ground, "messages", files.messages, ({ writtenAt }) => DateTime.formatIso(writtenAt)),
    judgeMessage,
  );
  return { tickets: passed, messages };
});
export type Conversations = Effect.Success<ReturnType<typeof tickets>>;
