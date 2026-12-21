/** Pictures that the texts of the operator show. */
import { eq } from "drizzle-orm";
import { Effect, Option, Stream } from "effect";

import { Refused } from "#domain/Errors";
import type { PictureId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { pictureTypeOf } from "#domain/Pictures";

import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { pictures } from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";
import * as Stores from "./stores/Stores.ts";

/** Keeps a picture. What it is, its bytes say and not its name. */
export const add = Effect.fn("Pictures.add")(function* (file: StoredFile) {
  const writer = yield* Writer;
  const beginning = yield* Stream.runHead(Stores.contentOf(file));
  const type = Option.flatMap(beginning, pictureTypeOf);
  if (Option.isNone(type)) return yield* new Refused({ rule: "attachment_refused", detail: file.name });
  const { id } = yield* known(
    first(
      writer
        .insert(pictures)
        .values({ ...file, type: type.value })
        .returning({ id: pictures.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "picture", name: file.name });
  return id;
});

/** The pictures that there are, the newest first. */
export const list = Effect.fn("Pictures.list")(function* (before?: PictureId) {
  const { read } = yield* Database;
  const found = yield* read.query.pictures.findMany({
    where: before === undefined ? {} : { id: { lt: before } },
    orderBy: { id: "desc" },
    limit: size + 1,
    columns: { storedAs: false, storeId: false, type: false },
  });
  return pageOf(found);
});

/** Removes a picture. A text that shows it has only its name from then on. */
export const remove = Effect.fn("Pictures.remove")(function* (id: PictureId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(pictures).where(eq(pictures.id, id)).returning({ name: pictures.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "picture", name });
});

/** A picture to be shown to anybody who has its address. */
export const sending = Effect.fn("Pictures.sending")(function* (id: PictureId) {
  const { read } = yield* Database;
  const { storeId, storedAs, ...picture } = yield* asked(
    read.query.pictures.findFirst({
      where: { id },
      columns: { size: true, storedAs: true, storeId: true, type: true },
    }),
  );
  return { ...picture, content: yield* Stores.opened({ storeId, storedAs }) };
});
