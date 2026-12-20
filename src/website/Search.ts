/** Makes the index in which browsers look things up, as behind the site is nothing that could. */
import { Array, Effect, Path, Schema } from "effect";
import { close, createIndex } from "pagefind";

class NotIndexed extends Schema.TaggedError<NotIndexed, { readonly brand: unique symbol }>()("NotIndexed", {
  errors: Schema.Array(Schema.String),
}) {}

/** The program that makes it says what went wrong instead of failing. */
const asked = <A extends { readonly errors: ReadonlyArray<string> }>(ask: () => Promise<A>) =>
  Effect.filterOrFail(
    Effect.promise(ask),
    ({ errors }) => Array.isReadonlyArrayEmpty(errors),
    ({ errors }) => new NotIndexed({ errors }),
  );

export const index = Effect.fn("Search.index")(
  function* (directory: string) {
    const path = yield* Path.Path;
    const { index: made } = yield* asked(() => createIndex());
    const all = yield* Effect.fromNullishOr(made);
    yield* asked(() => all.addDirectory({ path: directory, glob: "docs/**/*.html" }));
    yield* asked(() => all.writeFiles({ outputPath: path.join(directory, "pagefind") }));
  },
  Effect.ensuring(Effect.promise(() => close())),
);
