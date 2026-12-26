/**
 * What customers and staff write to each other about a quote. A customer can ask for a change, or for the same offer once
 * more. Neither changes the quote, which staff do.
 */
import { eq } from "drizzle-orm";
import { Array, Effect, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { CustomerId, QuoteFileId, QuoteId } from "#domain/Ids";
import type { QuoteChange, QuoteMessageInput, QuoteWish } from "#domain/Quotes";

import { Actor, actingAdmin, contactId } from "./Actor.ts";
import { sending, type StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { quoteFiles, quoteItems, quoteMessages, quotes } from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import { mailCustomer, mailStaff } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, asked, audit, first, known, Office } from "./Operation.ts";
import * as Quotes from "./Quotes.ts";

interface Written extends QuoteMessageInput {
  readonly isStaff: boolean;
  readonly wish?: QuoteWish;
  readonly files?: ReadonlyArray<StoredFile>;
}

const add = Effect.fnUntraced(function* (
  { id: quoteId }: Quotes.Quote,
  { files = [], isStaff, message, wish }: Written,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id: messageId } = yield* known(
    first(
      writer
        .insert(quoteMessages)
        .values({
          quoteId,
          isStaff,
          adminId: yield* actingAdmin,
          contactId: contactId(yield* Actor),
          message,
          wish: wish ?? null,
          createdAt: now,
        })
        .returning({ id: quoteMessages.id }),
    ),
  );
  if (Array.isReadonlyArrayNonEmpty(files)) {
    yield* writer.insert(quoteFiles).values(Array.map(files, (file) => ({ ...file, messageId })));
  }
  return messageId;
});

const wished = { Change: "QuoteChangeRequested", Again: "QuoteRenewalRequested" } as const;

/** Writes for the customer, who waits for an answer since the first message that has none. */
const ask = Effect.fnUntraced(function* (quote: Quotes.Quote, written: Omit<Written, "isStaff">) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const messageId = yield* add(quote, { ...written, isStaff: false });
  yield* writer
    .update(quotes)
    .set({ askedAt: quote.askedAt ?? now })
    .where(eq(quotes.id, quote.id));
  yield* mailStaff({ _tag: "StaffQuoteMessage", messageId });
  const { wish } = written;
  yield* audit(
    { _tag: wish === undefined ? "QuoteMessaged" : wished[wish._tag], ...Quotes.nameOf(quote) },
    quote.customerId,
  );
});

/** Writes to the staff about a quote, whatever has become of it. */
export const post = Effect.fn("QuoteMessages.post")(function* (id: QuoteId, input: QuoteMessageInput) {
  yield* ask(yield* Quotes.received(id), input);
});

/** Asks for a change of a quote, which can still be accepted as it is. */
export const askForChange = Effect.fn("QuoteMessages.askForChange")(function* (
  id: QuoteId,
  { line, message, on, quantity, version }: QuoteChange,
  files: ReadonlyArray<StoredFile>,
) {
  const writer = yield* Writer;
  const quote = yield* Quotes.acceptable(id, { version });
  yield* Quotes.unlessOrder(id);
  const items = yield* writer
    .select({ description: quoteItems.description })
    .from(quoteItems)
    .where(eq(quoteItems.quoteId, id))
    .orderBy(quoteItems.id);
  const { description } = yield* Array.get(items, line).pipe(
    Effect.fromOption,
    Effect.mapError(() => new NotFound()),
  );
  return yield* ask(quote, { message, wish: { _tag: "Change", description, quantity, on }, files });
});

/** Asks for the same offer once more, as nobody can accept this one any longer. */
export const askAgain = Effect.fn("QuoteMessages.askAgain")(function* (id: QuoteId) {
  const { today } = yield* Office;
  const quote = yield* Quotes.received(id);
  yield* Quotes.unlessAccepted(quote);
  yield* Quotes.unlessOrder(id);
  const isOpen = quote.stage === "delivered" && !CalendarDate.isBefore(quote.validUntil, today);
  // Asking twice does not bring it sooner.
  if (isOpen || quote.askedAt !== null) return yield* Ledger.refuse(isOpen ? "quote_open" : "quote_asked");
  return yield* ask(quote, { message: "", wish: { _tag: "Again" } });
});

/** Answers a customer about a quote. */
export const answer = Effect.fn("QuoteMessages.answer")((id: QuoteId, input: QuoteMessageInput) =>
  Quotes.withQuote(
    id,
    Effect.fnUntraced(function* (quote) {
      const { customerId, stage } = quote;
      if (Predicate.isNull(customerId)) return yield* Ledger.refuse("quote_without_account");
      if (stage === "draft") return yield* Ledger.refuse("quote_not_sent");
      const writer = yield* Writer;
      const messageId = yield* add(quote, { ...input, isStaff: true });
      yield* writer.update(quotes).set({ askedAt: null }).where(eq(quotes.id, id));
      yield* mailCustomer(customerId, { _tag: "QuoteMessage", messageId });
      return yield* audit({ _tag: "QuoteMessaged", ...Quotes.nameOf(quote) }, customerId);
    }),
  ),
);

/** A file that came with a message about a quote, of the given customer or of any. */
export const download = Effect.fn("QuoteMessages.download")(function* (
  quoteId: QuoteId,
  id: QuoteFileId,
  customerId?: CustomerId,
) {
  const { read } = yield* Database;
  const file = yield* asked(
    read.query.quoteFiles.findFirst({
      where: { id, message: { quoteId, quote: { customerId: given(customerId) } } },
    }),
  );
  return yield* sending(file);
});

/** The same for the account. */
export const ownFile = (quoteId: QuoteId, id: QuoteFileId) =>
  Effect.flatMap(Account, ({ customer }) => download(quoteId, id, customer.id));
