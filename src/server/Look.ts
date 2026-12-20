/** The files that make the look: what the operator sends, and where everyone gets them. */
import { Array, Effect, Option, Record, Schema, Stream } from "effect";
import { SecureRandom } from "effect/crypto";

import { Refused } from "#domain/Errors";
import { acceptedTypes, largestLookFile, LookFileKind } from "#domain/Look";
import type { Settings as Rules } from "#domain/Settings";

import { Storage } from "./Attachments.ts";
import { refuse } from "./Ledger.ts";
import { shown } from "./look/Address.ts";
import { recognise } from "./look/Picture.ts";
import { audit, Office, officeWording, operation } from "./Operation.ts";
import * as Settings from "./Settings.ts";
import { Site } from "./Site.ts";

/** The files that are in use. */
export const files = Effect.map(Effect.all([Office, Site]), ([{ settings }, { url }]) =>
  Record.map(settings.lookFiles, (file, kind) => (file === null ? null : shown(url, kind, file))),
);

const auditFile = Effect.fnUntraced(function* (kind: LookFileKind) {
  const { messages } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "settings", name: messages.settings.lookFile[kind].label });
});

const withFiles = (modify: (files: Rules["lookFiles"]) => Rules["lookFiles"]) =>
  Settings.change((settings) => ({ ...settings, lookFiles: modify(settings.lookFiles) }));

/** Puts a file in the place of the one before, which nothing refers to from then on. */
export const save = Effect.fn("Look.save")(function* <E, R>(
  kind: LookFileKind,
  content: Stream.Stream<Uint8Array, E, R>,
) {
  const bytes = yield* Stream.mkUint8Array(
    Stream.limitBytes<E | Refused, R>(content, largestLookFile, () =>
      Stream.fail(new Refused({ rule: "picture_too_large" })),
    ),
  );
  const found = yield* recognise(bytes);
  if (!Array.contains(acceptedTypes[kind], found.type)) return yield* refuse("picture_unreadable");
  const storage = yield* Storage;
  const random = yield* SecureRandom.SecureRandom;
  const storedAs = yield* random.uuidV4();
  yield* storage.write(storedAs, Stream.succeed(bytes));
  return yield* operation(
    Effect.andThen(
      withFiles((all) => ({ ...all, [kind]: { ...found, storedAs } })),
      auditFile(kind),
    ),
  );
});

export const remove = Effect.fn("Look.remove")(function* (kind: LookFileKind) {
  yield* withFiles((all) => ({ ...all, [kind]: null }));
  yield* auditFile(kind);
});

const isKind = Schema.is(LookFileKind);

/** The file of a name, with what is in it, if there is one. */
export const content = Effect.fn("Look.content")(function* ({ lookFiles }: Rules, name: string) {
  const file = isKind(name) ? lookFiles[name] : null;
  const { read } = yield* Storage;
  return Option.map(Option.fromNullOr(file), (found) => ({ file: found, content: read(found.storedAs) }));
});
