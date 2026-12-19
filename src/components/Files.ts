/** Files that go along with what someone writes, from when they are chosen until they are sent. */
import { Array, Result, Schema, SchemaGetter } from "effect";

import type { Problem } from "#domain/Problem";
import { AttachmentLimits, isAcceptedType, maxAttachments } from "#domain/Support";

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
export const problemOf = ({ name, size }: File, { megabytes, types }: AttachmentLimits): Problem | undefined =>
  !isAcceptedType(name, types)
    ? { _tag: "Misshapen", shape: "file_type" }
    : size > megabytes * 2 ** 20
      ? { _tag: "Misshapen", shape: "file_size" }
      : undefined;

/** What keeps a number of files from being sent. */
export const problemOfAll = (files: ReadonlyArray<File>): Problem | undefined =>
  files.length > maxAttachments ? { _tag: "TooMany", most: maxAttachments } : undefined;

/** The files of a form, and what the operator accepts of them. */
export const Enclosures = Schema.Struct({ files: Files, limits: AttachmentLimits }).check(
  Schema.makeFilter(
    ({ files, limits }) =>
      problemOfAll(files) === undefined && Array.every(files, (file) => problemOf(file, limits) === undefined),
    { expected: "files that are accepted" },
  ),
);
export type Enclosures = typeof Enclosures.Type;

/** Makes what a form with files sends: the rest of it as JSON, and each file. */
export const packing = <A, I>(input: Schema.Codec<A, I>): ((value: A, files: ReadonlyArray<File>) => FormData) => {
  const encode = Schema.encodeResult(Schema.fromJsonString(input));
  return (value, files) => {
    const data = new FormData();
    data.append("input", Result.getOrThrow(encode(value)));
    Array.forEach(files, (file) => {
      data.append("files", file);
    });
    return data;
  };
};
