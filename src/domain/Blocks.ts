/** Who is kept out, by where they come from or where they get their mail, and from what. */
import { Schema } from "effect";

import { BlockId, TrustedNetworkId } from "./Ids.ts";
import { Network } from "./Network.ts";
import { CustomerName } from "./Reference.ts";
import { Email, HostName, Line, OptionalLine } from "./Text.ts";

/** What can be closed to a network. */
export const BlockedArea = Schema.Literals([
  /** All pages and the whole API. */
  "everything",
  /** Making an account, and ordering something. */
  "accounts",
  /** Signing in as a customer. */
  "customers",
  /** Signing in as staff. */
  "staff",
]);
export type BlockedArea = typeof BlockedArea.Type;

/** Whom a block concerns. */
export const BlockedSubject = Schema.TaggedUnion({
  /** Whoever comes from there. */
  Network: { at: Network, areas: Schema.Array(BlockedArea).check(Schema.isMinLength(1)) },
  /** Whoever has an address there or below it: nobody makes an account with one, or changes theirs to it. */
  MailDomain: { at: HostName },
});
export type BlockedSubject = typeof BlockedSubject.Type;

export const BlockInput = Schema.Struct({
  subject: BlockedSubject,
  /** Why, for colleagues. Who is kept out does not learn it. */
  reason: OptionalLine,
  /** When it ends. Without that it lasts until someone removes it. */
  until: Schema.NullOr(Schema.DateTimeUtc),
});
export type BlockInput = typeof BlockInput.Type;

/** For how many days it is told how often somebody was turned away. */
export const toldDays = 30;

export const BlockView = Schema.Struct({
  ...BlockInput.fields,
  id: BlockId,
  /**
   * wsctl made it itself after too many failed attempts. It only keeps from signing in as staff with a password, so that a
   * passkey still works.
   */
  isAutomatic: Schema.Boolean,
  /** The colleague who made it or changed it last, as long as they are there. */
  by: Schema.NullOr(Schema.String),
  createdAt: Schema.DateTimeUtc,
  /** How often somebody was turned away because of it in the last 30 days. */
  hits: Schema.Int,
  lastHitAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type BlockView = typeof BlockView.Type;

/** An address or a network, or a mail address or its domain, as somebody types it to see what is closed to it. */
export const TriedAddress = Schema.Union([Network, Email, HostName]);
export type TriedAddress = typeof TriedAddress.Type;

/** Why something is closed to an address. */
export const BlockedBy = Schema.TaggedUnion({
  Block: { id: BlockId },
  /** Staff sign in from certain networks only, and this is none of them. */
  Elsewhere: {},
});
export type BlockedBy = typeof BlockedBy.Type;

/** What is closed to an address now. */
export const BlockTrial = Schema.Struct({
  /** Whether it is in a network that is never blocked. */
  isTrusted: Schema.Boolean,
  areas: Schema.NonEmptyArray(Schema.Struct({ area: BlockedArea, by: Schema.NullOr(BlockedBy) })),
});
export type BlockTrial = typeof BlockTrial.Type;

/** A customer who signed in from a network, so that nobody closes something to them without knowing it. */
export const SignedInFrom = Schema.Struct({
  customer: CustomerName,
  ip: Schema.String,
  at: Schema.DateTimeUtc,
});
export type SignedInFrom = typeof SignedInFrom.Type;

/** A network that is never blocked, whatever happens there, such as that of the office. */
export const TrustedNetworkInput = Schema.Struct({ network: Network, name: Line });
export type TrustedNetworkInput = typeof TrustedNetworkInput.Type;

export const TrustedNetworkView = Schema.Struct({ ...TrustedNetworkInput.fields, id: TrustedNetworkId });
export type TrustedNetworkView = typeof TrustedNetworkView.Type;
