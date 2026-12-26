/**
 * Waiting for a product that is sold out. What arrives goes to whoever has
 * waited longest, and is kept for them for a day, in which nobody else can
 * order it.
 */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Choices } from "./Choice.ts";
import { ProductId, StockWaitId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Email, Slug } from "./Text.ts";

/** How long something is kept for whoever has waited for it. */
export const keptHours = 24;

/** How many of a product one can wait for. */
export const mostAwaited = 10;

/** What somebody waits for. */
export const Awaited = Schema.Struct({
  quantity: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: mostAwaited })),
  /** What they would choose for its options. */
  choices: Choices,
});
export type Awaited = typeof Awaited.Type;

/** The same of somebody without an account, who leaves an address. */
export const StrangerWait = Schema.Struct({
  ...Awaited.fields,
  /** The link that shows whose address it is has room for so many. */
  choices: Choices.check(Schema.isMaxLength(20)),
  email: Email,
  language: Language,
});
export type StrangerWait = typeof StrangerWait.Type;

/** What is known of a product that is sold out. */
export const Arrival = Schema.Struct({
  /** The day on which there will be more of it, if that is known. */
  on: Schema.NullOr(CalendarDate),
  /** How many wait for it already. */
  waiting: Schema.Int,
});
export type Arrival = typeof Arrival.Type;

/** A place among those who wait for a product. */
export const WaitPlace = Schema.Struct({
  group: Slug,
  product: Slug,
  /** The first is the next for whom something is kept. */
  place: Schema.Int,
});
export type WaitPlace = typeof WaitPlace.Type;

/** What is kept for whoever has waited longest. An order that names its ID can have it. */
export const KeptStock = Schema.Struct({
  id: StockWaitId,
  productId: ProductId,
  quantity: Schema.Int,
  choices: Choices,
  until: Schema.DateTimeUtc,
});
export type KeptStock = typeof KeptStock.Type;

/** What an account waits for, or what is kept for it. */
export const OwnWait = Schema.TaggedUnion({
  Waiting: { quantity: Schema.Int, place: Schema.Int },
  Kept: KeptStock.fields,
});
export type OwnWait = typeof OwnWait.Type;
