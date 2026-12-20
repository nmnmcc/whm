/** What ends the benchmark, because its numbers would be worth nothing. */
import { Schema } from "effect";
import { CliError } from "effect/cli";

export class Spoiled extends Schema.TaggedError<Spoiled, { readonly brand: unique symbol }>()("Spoiled", {
  reason: Schema.String,
}) {
  override readonly [CliError.userMessage] = this.reason;
}
