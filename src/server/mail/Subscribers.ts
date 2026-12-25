/** Who can end mails without signing in, with a link from one of them that nobody else can make. */
import { Effect, Option, Redacted, Result, Schema } from "effect";
import { Base64Url } from "effect/encoding";

import { CustomerId } from "#domain/Ids";
import { Email } from "#domain/Text";

import { Vault } from "../security/Vault.ts";

export const Subscriber = Schema.TaggedUnion({
  /** A customer who gets news and offers, and the address to which the mail with the link went. */
  Customer: { id: CustomerId, email: Email },
  /** Somebody without an account who follows the network. */
  Follower: { email: Email },
});
export type Subscriber = typeof Subscriber.Type;

const Text = Schema.fromJsonString(Subscriber);

/** What stands in the link of a subscriber. */
export const tokenOf = Effect.fnUntraced(function* (subscriber: Subscriber) {
  const text = yield* Effect.orDie(Schema.encodeEffect(Text)(subscriber));
  return Base64Url.encode(yield* Vault.use((vault) => vault.seal("unsubscribe", Redacted.make(text))));
});

/** Whose link it is, unless it is made up. */
export const subscriberOf = Effect.fnUntraced(function* (token: string) {
  const sealed = Result.getSuccess(Base64Url.decode(token));
  const opened = Option.isNone(sealed)
    ? Option.none()
    : yield* Vault.use((vault) => vault.tryOpen("unsubscribe", sealed.value));
  return Option.flatMap(opened, (text) => Schema.decodeOption(Text)(Redacted.value(text)));
});
