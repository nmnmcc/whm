/** Taking over the records of another system. Whoever does it brings customers with their passwords, so only who may do everything can. */
import { Schema } from "effect";
import { Multipart } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { besideFiles } from "../Files.ts";
import {
  ImportFile,
  ImportMode,
  ImportNames,
  ImportPlan,
  ImportReport,
  ImportView,
  OriginSearch,
  OriginView,
} from "../Imports.ts";
import { Page } from "../Page.ts";
import { expects } from "../Problem.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];

/** How large the files of an import can be together. */
export const importMegabytes = 256;

/** What is done with the files, and how they are read. */
export const ImportOrder = Schema.Struct({ plan: ImportPlan, ...ImportMode.fields });

const file = Schema.optionalKey(
  Schema.NonEmptyArray(Multipart.PersistedFileSchema).check(Schema.isMaxLength(1, expects("one_file"))),
);

const tables = {
  customers: file,
  contacts: file,
  services: file,
  domains: file,
  invoices: file,
  lines: file,
  payments: file,
  tickets: file,
  messages: file,
} satisfies Record<ImportFile, typeof file>;

/** A form with `input` as JSON, and a CSV file for each kind of record that comes. */
const withTables = Schema.Struct({ input: besideFiles(ImportOrder), ...tables }).pipe(
  HttpApiSchema.asMultipart({
    maxParts: 1 + ImportFile.literals.length,
    maxFieldSize: "4 MiB",
    maxTotalSize: `${importMegabytes} MiB`,
  }),
);

export class ImportsApi extends HttpApiGroup.make("imports")
  .add(
    /** The imports that were done, the newest first, with how many records came and what they add up to. */
    HttpApiEndpoint.get("imports", "/imports", { success: Schema.Array(ImportView), error }),
    /**
     * Takes over the records of another system, or tries to. The form has the field `input`, and for each kind of record
     * a CSV file in a field of its name: `customers`, `contacts`, `services`, `domains`, `invoices`, `lines`, `payments`,
     * `tickets` or `messages`. Everything is taken over at once or nothing is, and nothing comes twice. The answer says
     * of every record what became of it. Whether it is done says `isDone`, not the status of the answer.
     */
    HttpApiEndpoint.post("import", "/imports", { payload: withTables, success: ImportReport, error })
      .annotate(NeedsOfStaff, "all")
      .middleware(Confirmed),
    /** What is here that the files of an import can name, such as products and servers. Their plan can say that a name there means one of these. */
    HttpApiEndpoint.get("names", "/imports/names", { success: ImportNames, error }),
    /** Which record of another system the records here were, the newest record here first. */
    HttpApiEndpoint.get("origins", "/imports/origins", {
      query: OriginSearch,
      success: Page(OriginView),
      error,
    }),
  )
  .annotate(AreaOfStaff, "all")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
