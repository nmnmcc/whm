/** What somebody gets by mail and need not get: news and offers, and what happens in the network. */
import { Schema } from "effect";

import { Email } from "./Text.ts";
import { NewsChoice } from "./Vocabulary.ts";

export const NewsInput = Schema.Struct({
  /** Every mail with news and offers, no more than one in a quarter, or none. */
  choice: NewsChoice,
});
export type NewsInput = typeof NewsInput.Type;

/** What goes to an address, as whoever has the link of a mail sees it. */
export const Subscription = Schema.TaggedUnion({
  /** The news and offers that an account gets. */
  News: { email: Email, choice: NewsChoice },
  /** The mails about the network that somebody gets without an account. */
  Network: { email: Email, isFollowed: Schema.Boolean },
});
export type Subscription = typeof Subscription.Type;
