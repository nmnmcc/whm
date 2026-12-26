/** The files that make the look: what the operator sends, and where everyone gets them. */
import { and, eq } from "drizzle-orm";
import { Array, Effect, Record, Stream, Struct } from "effect";
import { SecureRandom } from "effect/crypto";

import { Refused } from "#domain/Errors";
import type { LookFileId } from "#domain/Ids";
import { acceptedTypes, largestLookFile, type LookFile, LookFileKind, type LookFiles } from "#domain/Look";

import { cleanName } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import { lookFiles } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { recognise } from "./look/Picture.ts";
import { asked, first, known, Office, operation } from "./Operation.ts";
import * as Stores from "./stores/Stores.ts";

const told = Struct.pick(lookFiles, ["id", "name", "type", "width", "height"]);

/** Takes in a file of a kind. It changes nothing before a rule names it, so the log says nothing of it. */
export const take = Effect.fn("Look.take")(function* <E, R>(
  kind: LookFileKind,
  { content, name }: { readonly content: Stream.Stream<Uint8Array, E, R>; readonly name: string },
) {
  const bytes = yield* Stream.mkUint8Array(
    Stream.limitBytes<E | Refused, R>(content, largestLookFile, () =>
      Stream.fail(new Refused({ rule: "picture_too_large" })),
    ),
  );
  const found = yield* recognise(bytes);
  if (!Array.contains(acceptedTypes[kind], found.type)) return yield* refuse("picture_unreadable");
  const random = yield* SecureRandom.SecureRandom;
  const storedAs = yield* random.uuidV4();
  const { storeId } = yield* Stores.keep("look", storedAs, Stream.succeed(bytes));
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now: createdAt } = yield* Office;
      const row = { ...found, kind, name: cleanName(name), storedAs, storeId, createdAt };
      return yield* known(first(writer.insert(lookFiles).values(row).returning(told)));
    }),
  );
});

/** The files that some rules name, as they were taken in, whatever else was said of them. */
export const named = Effect.fn("Look.named")(function* (rules: Partial<LookFiles>) {
  const writer = yield* Writer;
  const files = yield* Effect.forEach(
    Array.filter(LookFileKind.literals, (kind) => rules[kind] !== undefined),
    Effect.fnUntraced(function* (kind: LookFileKind) {
      const file = rules[kind] ?? null;
      if (file === null) return [kind, null] as const;
      const isIt = and(eq(lookFiles.id, file.id), eq(lookFiles.kind, kind));
      const [row] = yield* writer.select(told).from(lookFiles).where(isIt);
      return [kind, row ?? (yield* refuse("reference_missing"))] as const;
    }),
  );
  const found: Partial<Record<LookFileKind, LookFile | null>> = Record.fromEntries(files);
  return found;
});

/** What is in a file. */
export const content = Effect.fn("Look.content")(function* (id: LookFileId) {
  const { read } = yield* Database;
  const file = yield* asked(first(read.select().from(lookFiles).where(eq(lookFiles.id, id))));
  return { type: file.type, content: yield* Stores.opened(file) };
});
