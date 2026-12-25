/** Pictures that the texts of the operator show. */
import { and, eq, exists, not, type SQL } from "drizzle-orm";
import { Array, Effect, Option, Stream, Struct } from "effect";

import { Refused } from "#domain/Errors";
import type { PictureId } from "#domain/Ids";
import { size } from "#domain/Page";
import {
  type PictureFigures,
  type PictureFilter,
  type PictureInput,
  PictureOrder,
  pictureTypeOf,
  type PictureView,
} from "#domain/Pictures";

import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import { pictures } from "./database/schema/index.ts";
import { folded, matching } from "./database/Search.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import { measuresOf } from "./PictureData.ts";
import * as PictureUses from "./PictureUses.ts";
import * as Stores from "./stores/Stores.ts";

/** What a picture is and how large, which its bytes say and not its name. */
const seen = Effect.fnUntraced(function* (file: StoredFile) {
  const bytes = yield* Stream.mkUint8Array(Stores.contentOf(file));
  const found = Option.flatMap(pictureTypeOf(bytes), (type) =>
    Option.map(measuresOf(type, bytes), (measures) => ({ type, ...measures })),
  );
  return Option.isSome(found) ? found.value : yield* new Refused({ rule: "attachment_refused", detail: file.name });
});

export const add = Effect.fn("Pictures.add")(function* (file: StoredFile) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id } = yield* known(
    first(
      writer
        .insert(pictures)
        .values({ ...file, ...(yield* seen(file)), createdAt: now, since: now })
        .returning({ id: pictures.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "picture", name: file.name });
  return id;
});

/** Gives a picture another name. The marks in texts keep the one that they were made with. */
export const rename = Effect.fn("Pictures.rename")(function* (id: PictureId, { name }: PictureInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(pictures).set({ name }).where(eq(pictures.id, id)).returning({ id: pictures.id })));
  yield* audit({ _tag: "RecordSaved", record: "picture", name });
});

/** Puts another file in the place of a picture, which keeps its name and its address. Every text shows it from then on. */
export const replace = Effect.fn("Pictures.replace")(function* (id: PictureId, file: StoredFile | undefined) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  if (file === undefined) return yield* refuse("file_missing");
  const { name } = yield* asked(
    first(
      writer
        .update(pictures)
        .set({ ...Struct.omit(file, ["name"]), ...(yield* seen(file)), since: now })
        .where(eq(pictures.id, id))
        .returning({ name: pictures.name }),
    ),
  );
  return yield* audit({ _tag: "RecordSaved", record: "picture", name });
});

/** Whether a picture is in a text of some kind, or in any. */
const isUsed = (of?: Exclude<PictureFilter["use"], "none">) =>
  Effect.map(Database, ({ read }): SQL => {
    const { uses } = PictureUses;
    return exists(
      read
        .select({ pictureId: uses.pictureId })
        .from(uses.all)
        .where(and(eq(uses.pictureId, pictures.id), of === undefined ? undefined : eq(uses.of, of))),
    );
  });

const shown = Struct.pick(pictures, ["id", "name", "type", "width", "height", "size", "createdAt", "since"]);

/** The pictures that there are, with what has them in its texts. */
export const list = Effect.fn("Pictures.list")(function* (filter: PictureFilter) {
  const { read } = yield* Database;
  const { search, type, use } = filter;
  const order = ordered(PictureOrder, filter, pictures.id, { added: null, name: pictures.name, size: pictures.size });
  const found = yield* read
    .select({ ...shown, place: order.place })
    .from(pictures)
    .where(
      and(
        order.where,
        type === undefined ? undefined : eq(pictures.type, type),
        matching(search, folded(pictures.name)),
        use === undefined ? undefined : use === "none" ? not(yield* isUsed()) : yield* isUsed(use),
      ),
    )
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries, next } = order.partOf(found);
  const usesOf = yield* PictureUses.usesOf(Array.map(entries, Struct.get("id")));
  return { entries: Array.map(entries, (entry): PictureView => ({ ...entry, uses: usesOf(entry.id) })), next };
});

/** How many pictures there are, and how many of them no text shows. */
export const figures = Effect.gen(function* () {
  const { read } = yield* Database;
  return {
    all: yield* read.$count(pictures),
    unused: yield* read.$count(pictures, not(yield* isUsed())),
  } satisfies PictureFigures;
}).pipe(Effect.withSpan("Pictures.figures"));

/** Removes a picture. A text that shows it has only its name from then on. */
export const remove = Effect.fn("Pictures.remove")(function* (id: PictureId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(pictures).where(eq(pictures.id, id)).returning({ name: pictures.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "picture", name });
});

/** Removes a picture if still no text shows it. Somebody may have used it since it was chosen to go. */
export const removeUnused = Effect.fn("Pictures.removeUnused")(function* (id: PictureId) {
  const usesOf = yield* PictureUses.usesOf([id]);
  if (Array.isReadonlyArrayNonEmpty(usesOf(id))) return yield* refuse("picture_used");
  return yield* remove(id);
});

/** A picture to be shown to anybody who has its address, and since when it is there. */
export const sending = Effect.fn("Pictures.sending")(function* (id: PictureId) {
  const { read } = yield* Database;
  const { storeId, storedAs, ...picture } = yield* asked(
    read.query.pictures.findFirst({
      where: { id },
      columns: { size: true, since: true, storedAs: true, storeId: true, type: true },
    }),
  );
  return { ...picture, content: yield* Stores.opened({ storeId, storedAs }) };
});
