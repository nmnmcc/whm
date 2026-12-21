/** Jobs wait in the database, so all of what they say is sealed there, including one-time links in mails. */
import { Effect, Option, Redacted, Result, Schema } from "effect";
import { Base64Url } from "effect/encoding";

import { Job } from "#domain/Job";

import { Vault } from "./security/Vault.ts";

const JSONJob = Schema.fromJsonString(Job);

/** Seals a job for a database column. */
export const seal = (job: Job) =>
  Effect.gen(function* () {
    const json = yield* Schema.encodeEffect(JSONJob)(job);
    return yield* Vault.use((vault) => vault.seal("job", Redacted.make(json)));
  }).pipe(Effect.orDie);

/** Opens a job only when it leaves storage for a worker or for staff. */
export const open = (sealed: Uint8Array) =>
  Effect.gen(function* () {
    const json = yield* Vault.use((vault) => vault.open("job", sealed));
    return yield* Schema.decodeEffect(JSONJob)(Redacted.value(json));
  }).pipe(Effect.orDie);

/** The representation used by the JSON persisted queue. */
export const encode = (job: Job) => Effect.map(seal(job), Base64Url.encode);

export const decode = (text: string) =>
  Effect.suspend(() => {
    const sealed = Result.getSuccess(Base64Url.decode(text));
    return Option.isNone(sealed) ? Effect.die("A stored job is not valid Base64Url.") : open(sealed.value);
  });
