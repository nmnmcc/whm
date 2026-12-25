/**
 * Jobs wait in the database, so all of what they say is sealed there, including one-time links in mails. Only the
 * records and the addresses that a job names stand beside it, so that it is found once one of them is erased. They are
 * no digests made with a key: those of a key that is gone would match nothing, and erasing would overlook them in
 * silence. The same names stand in the tables of customers, people and mails anyway.
 */
import { Array, Effect, Redacted, Result, Schema, String } from "effect";

import { OccasionId } from "#domain/Ids";
import { Job, Names } from "#domain/Job";
import { Email } from "#domain/Text";

import { Vault } from "./security/Vault.ts";

/**
 * A job as text. `toCodecJson` gives whatever a job holds a form from which it can be read back, such as a moment, which
 * would otherwise be written as text that no job is made of.
 */
export const JobText = Schema.fromJsonString(Schema.toCodecJson(Job));

const Sealed = Schema.Struct({ job: Schema.Uint8ArrayFromBase64Url, names: Names });
type Sealed = typeof Sealed.Type;

/** A job as it waits in the database, with what it was ordered for. */
export const Stored = Schema.Struct({ ...Sealed.fields, occasion: Schema.NullOr(OccasionId) });
export type Stored = typeof Stored.Type;

const text = /"((?:[^"\\]|\\.)*)"/gu;
const isName = Schema.is(Schema.Union([Schema.String.check(Schema.isUUID()), Email]));

/** The texts in a document that are nothing but the ID of a record or an address. */
const namesIn = (json: string): Names =>
  Array.dedupe(
    Array.filterMap(Array.fromIterable(String.matchAll(text)(json)), ([, found = ""]) =>
      isName(found) ? Result.succeed(found) : Result.failVoid,
    ),
  );

const sealed = (json: string) =>
  Effect.map(
    Vault.use((vault) => vault.seal("job", Redacted.make(json))),
    (job): Sealed => ({ job, names: namesIn(json) }),
  );

/** Seals a job for the database. */
export const seal = (job: Job) => Schema.encodeEffect(JobText)(job).pipe(Effect.orDie, Effect.flatMap(sealed));

/** Which records and addresses a job names. */
export const namesOf = (job: Job) => Effect.map(Effect.orDie(Schema.encodeEffect(JobText)(job)), namesIn);

/** Opens a job only when it leaves storage for a worker or for staff. */
export const open = (job: Uint8Array) =>
  Effect.gen(function* () {
    const json = yield* Vault.use((vault) => vault.open("job", job));
    return yield* Schema.decodeEffect(JobText)(Redacted.value(json));
  }).pipe(Effect.orDie);

/** Seals a job anew, with one record named in the place of another. */
export const redirect = (job: Uint8Array, from: string, to: string) =>
  Effect.flatMap(
    Vault.use((vault) => vault.open("job", job)),
    (json) => sealed(String.replaceAll(Redacted.value(json), from, to)),
  );
