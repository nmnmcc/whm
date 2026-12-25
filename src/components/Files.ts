/** Files that go along with what someone writes, from when they are chosen until they are sent. */
import { Array, Result, Schema, SchemaGetter } from "effect";

import { besideFiles, FileLimits, isAcceptedType } from "#domain/Files";
import type { Problem } from "#domain/Problem";

const isFiles = (value: unknown): value is ReadonlyArray<File> =>
  Array.isArray(value) && Array.every(value, (each) => each instanceof File);

/**
 * A file is no plain data. What is kept of a page for whoever comes back to it
 * has the texts that they wrote, and they add the files once more.
 */
export const Files = Schema.declare(isFiles, {
  expected: "files",
  toCodecJson: () =>
    Schema.link<ReadonlyArray<File>>()(Schema.Null, {
      decode: SchemaGetter.transform(() => []),
      encode: SchemaGetter.transform(() => null),
    }),
});

/** What keeps a file from being sent. */
export const problemOf = ({ name, size }: File, { megabytes, types }: FileLimits): Problem | undefined =>
  !isAcceptedType(name, types)
    ? { _tag: "Misshapen", shape: "file_type" }
    : size > megabytes * 2 ** 20
      ? { _tag: "Misshapen", shape: "file_size" }
      : undefined;

/** What keeps a number of files from being sent. */
export const problemOfAll = (files: ReadonlyArray<File>, { most }: FileLimits): Problem | undefined =>
  files.length > most ? { _tag: "TooMany", most } : undefined;

const areAccepted = Schema.makeFilter(
  ({ files, limits }: { readonly files: ReadonlyArray<File>; readonly limits: FileLimits }) =>
    problemOfAll(files, limits) === undefined && Array.every(files, (file) => problemOf(file, limits) === undefined),
  { expected: "files that are accepted" },
);

/** The files of a form, and what the operator accepts of them. */
export const Enclosures = Schema.Struct({ files: Files, limits: FileLimits }).check(areAccepted);
/** Those of a form that is about them, so that there is at least one. */
export const SomeEnclosures = Schema.Struct({
  files: Files.check(Schema.isMinLength(1)),
  limits: FileLimits,
}).check(areAccepted);
export type Enclosures = typeof Enclosures.Type;

/** Puts files into what a form sends. */
export const enclosing = (files: ReadonlyArray<File>, data = new FormData()): FormData => {
  Array.forEach(files, (file) => {
    data.append("files", file);
  });
  return data;
};

/** Makes what a form with files sends: the rest of it as JSON, and each file. */
export const packing = <A, I>(input: Schema.Codec<A, I>): ((value: A, files: ReadonlyArray<File>) => FormData) => {
  const encode = Schema.encodeResult(besideFiles(input));
  return (value, files) => {
    const data = new FormData();
    data.append("input", Result.getOrThrow(encode(value)));
    return enclosing(files, data);
  };
};
