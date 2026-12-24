/** How far the texts of a product have come in each language, with what waits to be published. */
import { Array, Effect, Option, pipe, Schema, Struct } from "effect";

import type { ProductId } from "#domain/Ids";
import { ProductParts } from "#domain/Products";
import { type Edition, translationsOf } from "#domain/Translations";

import { Database } from "./database/Database.ts";
import { asked, Office } from "./Operation.ts";
import * as ProductDrafts from "./ProductDrafts.ts";

const columns = { name: true, description: true, searchTexts: true } as const;
const isText = Schema.is(Schema.Literals(Struct.keys(columns)));

const Texts = ProductParts.mapFields(Struct.pick(Struct.keys(columns)));
type Texts = typeof Texts.Type;
const decode = Schema.decodeUnknownOption(Schema.toCodecJson(Texts));

/** The texts at a time, each by itself, as each is translated by itself. */
const editionOf = ({
  texts: { description, name, searchTexts },
  ...edition
}: Omit<Edition, "texts"> & { readonly texts: Texts }): Edition => ({
  ...edition,
  texts: { name, description, searchTitle: searchTexts.title, searchDescription: searchTexts.description },
});

export const list = Effect.fn("ProductTranslations.list")(function* (id: ProductId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const now = yield* asked(read.query.products.findFirst({ where: { id }, columns }));
  const versions = yield* read.query.productVersions.findMany({
    where: { productId: id },
    with: { admin: { columns: { name: true } } },
    orderBy: { number: "asc" },
  });
  const { changes, parts } = yield* ProductDrafts.view(id);
  const published = Array.getSomes(
    Array.map(versions, ({ admin, publishedAt: changedAt, value }) =>
      Option.map(decode(value), (texts) => ({ changedAt, admin: admin?.name ?? null, texts })),
    ),
  );
  // What waits was changed after all that is published, each part at its own time.
  const waiting = pipe(
    Array.reverse(changes),
    Array.filter(({ part }) => isText(part)),
    Array.scan(
      { changedAt: null, admin: null, texts: now },
      (before: Omit<Edition, "texts"> & { texts: Texts }, change) => ({
        ...Struct.pick(change, ["changedAt", "admin"]),
        texts: { ...before.texts, ...Struct.pick(parts, [change.part]) },
      }),
    ),
  );
  const editions = Array.isReadonlyArrayNonEmpty(published)
    ? Array.appendAll(published, Array.tailNonEmpty(waiting))
    : waiting;
  const { language } = settings;
  const { name } = Array.lastNonEmpty(waiting).texts;
  const original = name[language] === undefined ? (Struct.keys(name)[0] ?? language) : language;
  return translationsOf(Array.map(editions, editionOf), original);
});
