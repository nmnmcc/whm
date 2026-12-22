/** How the pages look and what they say: the files of the operator, which are sent one by one. */
import { Schema } from "effect";
import { Multipart } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { forEachFile, LookFileKind, Shown } from "../Look.ts";
import { OwnTextInput, TextSearch, UsualText } from "../OwnWords.ts";
import { expects } from "../Problem.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const file = { kind: LookFileKind };

/** A little more than is accepted arrives, so that people are told that it is too large. */
const oneFile = Schema.Struct({
  file: Schema.NonEmptyArray(Multipart.PersistedFileSchema).check(Schema.isMaxLength(1, expects("one_file"))),
}).pipe(HttpApiSchema.asMultipart({ maxParts: 2, maxTotalSize: "4 MiB" }));

export class LookApi extends HttpApiGroup.make("look")
  .add(
    /** The files that make the look of the pages, such as the logo and the typeface. */
    HttpApiEndpoint.get("files", "/look/files", {
      success: forEachFile(Schema.NullOr(Shown)),
      error,
    }),
    /** A form with the field `file`. What it is follows from what is in it, not from its name. */
    HttpApiEndpoint.put("saveFile", "/look/files/:kind", { params: file, payload: oneFile, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Takes a file of the look away, such as the logo. */
    HttpApiEndpoint.delete("removeFile", "/look/files/:kind", { params: file, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** The texts of wsctl in one language, with what is said instead. */
    HttpApiEndpoint.get("texts", "/look/texts", {
      query: TextSearch,
      success: Schema.Struct({ texts: Schema.Array(UsualText), count: Schema.Int }),
      error,
    }),
    /** Says something on the pages in the words of the operator, in one language. */
    HttpApiEndpoint.put("saveText", "/look/texts", { payload: OwnTextInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
