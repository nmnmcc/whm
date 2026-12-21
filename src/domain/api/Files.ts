/** How files come with what someone writes, and how they are handed out. */
import { Context, Schema } from "effect";
import { Multipart } from "effect/http";
import { HttpApiMiddleware, HttpApiSchema } from "effect/http-api";

import { besideFiles, type FilePurpose } from "../Files.ts";

/** Limits how much a request can bring to what the operator accepts. */
export class UploadLimit extends HttpApiMiddleware.Service<UploadLimit>()("wsctl/api/UploadLimit") {}

/** What the files of an endpoint are for, which decides what is accepted. They come with messages if it does not say. */
export const FilesFor = Context.Reference<FilePurpose>("wsctl/api/FilesFor", { defaultValue: () => "messages" });

/** A form with two fields: `input` is JSON, and `files` is there once for each file. */
export const withFiles = <S extends Schema.Constraint>(input: S) =>
  Schema.Struct({
    input: besideFiles(input),
    files: Schema.optionalKey(Multipart.FilesSchema),
  }).pipe(HttpApiSchema.asMultipart());

/** A form with nothing but files. */
export const OnlyFiles = Schema.Struct({ files: Multipart.FilesSchema }).pipe(HttpApiSchema.asMultipart());

/** A file that a browser saves and does not show. */
export const Download = HttpApiSchema.StreamUint8Array({ contentType: "application/octet-stream" });
