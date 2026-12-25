/** Two accounts that may belong to the same customer, as something of them is alike. */
import { Schema } from "effect";

import { CustomerCountsFilter, HeldProducts } from "./Accounts.ts";
import { CustomerId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Phone } from "./Phone.ts";
import { CustomerName } from "./Reference.ts";
import { CurrencyCode, Email } from "./Text.ts";
import { CustomerStatus } from "./Vocabulary.ts";

/** By what they are found, whatever spaces and capitals an address has. */
export const DuplicateTrait = Schema.Literals(["email", "phone", "address"]);
export type DuplicateTrait = typeof DuplicateTrait.Type;

/** What more accounts than this have in common, such as the number of an agency, says nothing about any two of them. */
export const mostAlike = 10;

/** What can be alike or not. */
export const ComparedTrait = Schema.Literals(["name", ...DuplicateTrait.literals, "currency"]);

const Side = Schema.Struct({
  ...CustomerName.fields,
  company: Schema.String,
  status: CustomerStatus,
  email: Email,
  phone: Schema.NullOr(Phone),
  /** The lines of the address in the order of its country, as on a letter. */
  postal: Schema.Array(Schema.String),
  /** For whoever may see services. */
  holdings: Schema.optionalKey(
    Schema.Struct({
      products: HeldProducts,
      /** How many domains they have. */
      domains: Schema.Int,
    }),
  ),
  currency: CurrencyCode,
  /** For whoever may see billing. */
  credit: Schema.optionalKey(Money),
  createdAt: Schema.DateTimeUtc,
  /** When the owner or a contact last came in. */
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
});

export const DuplicateEntry = Schema.Struct({
  /** The account that was there first. */
  older: Side,
  newer: Side,
  /** By what they were found. */
  found: Schema.Array(DuplicateTrait),
  /** What of them is the same. */
  alike: Schema.Array(ComparedTrait),
  /** Who has said that they are not the same customer, unless that is somebody who is gone, and when. */
  ignored: Schema.NullOr(Schema.Struct({ by: Schema.NullOr(Schema.String), at: Schema.DateTimeUtc })),
});
export type DuplicateEntry = typeof DuplicateEntry.Type;

/** The older and the newer of the two after which the next part of the list begins. */
export const DuplicatePlace = Schema.TemplateLiteralParser([CustomerId, "~", CustomerId]);

export const DuplicateFilter = Schema.Struct({
  search: CustomerCountsFilter.fields.search,
  country: CustomerCountsFilter.fields.country,
  /** Those of which this is alike. */
  trait: Schema.optionalKey(DuplicateTrait),
  /** Those that staff ignore, in place of all others. */
  state: Schema.optionalKey(Schema.Literal("ignored")),
  before: Schema.optionalKey(DuplicatePlace),
});
export type DuplicateFilter = typeof DuplicateFilter.Type;

export const DuplicatePage = Schema.Struct({
  entries: Schema.Array(DuplicateEntry),
  next: Schema.NullOr(DuplicatePlace),
});
