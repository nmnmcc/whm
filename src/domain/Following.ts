/** Who gets mails about the state of the network, and about what of it. */
import { Schema } from "effect";

import { ContactId, ServerId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Email } from "./Text.ts";

/** What there is to hear of: that something is wrong, that work is planned, and what was learned once it is over. */
export const NetworkNews = Schema.Literals(["outage", "maintenance", "summary"]);
export type NetworkNews = typeof NetworkNews.Type;

/** What everybody hears of who has chosen nothing else. */
export const usualNews: ReadonlyArray<NetworkNews> = ["outage", "maintenance"];

/** So many days before planned work begins, it is told of again. */
export const daysAhead: ReadonlyArray<number> = [7, 1];

/** Somebody of an account: its owner, or one of its contacts. */
const Person = Schema.Union([Schema.Literal("owner"), ContactId]);

/** What a customer follows, and what there is to choose from. */
export const Following = Schema.Struct({
  /** The servers that customers know by a name. Those with services of the customer are followed until they choose. */
  servers: Schema.Array(Schema.Struct({ id: ServerId, name: Schema.String, isFollowed: Schema.Boolean })),
  news: Schema.Array(NetworkNews),
  /** Everybody of the account, the owner first. */
  people: Schema.Array(
    Schema.Struct({
      id: Person,
      name: Schema.NullOr(Schema.String),
      email: Email,
      /** Whether they get the mails. */
      isReader: Schema.Boolean,
      /** Whether it stays so, as the operator does not leave it to customers which mails their owner gets. */
      isFixed: Schema.Boolean,
    }),
  ),
});
export type Following = typeof Following.Type;

export const FollowingInput = Schema.Struct({
  /** The servers that are followed. */
  servers: Schema.UniqueArray(ServerId),
  news: Schema.UniqueArray(NetworkNews),
  /** Those who get the mails. */
  readers: Schema.UniqueArray(Person),
});
export type FollowingInput = typeof FollowingInput.Type;

/** Whether the account gets mails about one issue, whatever it follows otherwise. */
export const IssueFollowing = Schema.Struct({ isFollowed: Schema.Boolean });
export type IssueFollowing = typeof IssueFollowing.Type;

/** Somebody without an account who wants mails about the network, in the language of the page. */
export const FollowerInput = Schema.Struct({ email: Email, language: Language });
export type FollowerInput = typeof FollowerInput.Type;
