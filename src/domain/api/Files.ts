/** How files come with what someone writes, and how they are handed out. */
import { Schema } from "effect";
import { Multipart } from "effect/http";
import { HttpApiMiddleware, HttpApiSchema } from "effect/http-api";

/** Limits how much a request can bring to what the operator accepts. */
export class UploadLimit extends HttpApiMiddleware.Service<UploadLimit>()("wsctl/api/UploadLimit") {}

/** A form with two fields: `input` is JSON, and `files` is there once for each file. */
export const withFiles = <S extends Schema.Constraint>(input: S) =>
  Schema.Struct({
    input: Schema.fromJsonString(input),
    files: Schema.optionalKey(Multipart.FilesSchema),
  }).pipe(HttpApiSchema.asMultipart());

/** A file that a browser saves and does not show. */
export const Download = HttpApiSchema.StreamUint8Array({ contentType: "application/octet-stream" });
