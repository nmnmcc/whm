/** The pictures that stand for administrators. Colleagues see them; nobody else does. */
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Stream } from "effect";

import { Refused } from "#domain/Errors";
import type { AdminId, PortraitId } from "#domain/Ids";
import { pictureTypeOf } from "#domain/Pictures";

import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { portraits } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit } from "./Operation.ts";
import * as Stores from "./stores/Stores.ts";

/** Puts up a picture in place of the one before, whose file the sweep removes. What it is, its bytes say. */
export const save = Effect.fn("Portraits.save")(function* (adminId: AdminId, files: ReadonlyArray<StoredFile>) {
  const writer = yield* Writer;
  const [file, ...more] = files;
  if (file === undefined) return yield* refuse("file_missing");
  if (Array.isArrayNonEmpty(more)) return yield* refuse("attachments_too_many");
  const beginning = yield* Stream.runHead(Stores.contentOf(file));
  const type = Option.flatMap(beginning, pictureTypeOf);
  if (Option.isNone(type)) return yield* new Refused({ rule: "attachment_refused", detail: file.name });
  yield* writer.delete(portraits).where(eq(portraits.adminId, adminId));
  yield* writer.insert(portraits).values({ ...file, adminId, type: type.value });
  return yield* audit({ _tag: "ProfileChanged" });
});

export const remove = Effect.fn("Portraits.remove")(function* (adminId: AdminId) {
  const writer = yield* Writer;
  yield* writer.delete(portraits).where(eq(portraits.adminId, adminId));
  yield* audit({ _tag: "ProfileChanged" });
});

/** A picture, for a colleague who sees it next to a name. */
export const sending = Effect.fn("Portraits.sending")(function* (id: PortraitId) {
  const { read } = yield* Database;
  const { storeId, storedAs, ...picture } = yield* asked(
    read.query.portraits.findFirst({
      where: { id },
      columns: { size: true, storedAs: true, storeId: true, type: true },
    }),
  );
  return { ...picture, content: yield* Stores.opened({ storeId, storedAs }) };
});
