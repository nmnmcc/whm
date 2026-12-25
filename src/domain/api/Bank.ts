/** The operator's own accounts at banks: reading statements in, and matching the money that came with invoices. */
import { Schema } from "effect";
import { Multipart } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  BankAccount,
  BankEntriesEdit,
  BankEntryCounts,
  BankEntryFilter,
  BankEntryView,
  BankMatch,
  BankTarget,
  BankTargetFilter,
  statementMegabytes,
  StatementContent,
  StatementInput,
  StatementLayout,
  StatementOutcome,
} from "../BankEntries.ts";
import { Consequences } from "../Consequences.ts";
import { NotFound, Refused } from "../Errors.ts";
import { besideFiles } from "../Files.ts";
import { Page } from "../Page.ts";
import { expects } from "../Problem.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];

const file = Schema.NonEmptyArray(Multipart.PersistedFileSchema).check(Schema.isMaxLength(1, expects("one_file")));
const limits = { maxTotalSize: `${statementMegabytes} MiB` } as const;

export class BankApi extends HttpApiGroup.make("bank")
  .add(
    /** The accounts of which statements were read. */
    HttpApiEndpoint.get("accounts", "/bank-accounts", { success: Schema.Array(BankAccount), error }),
    /**
     * Says what is in the file of a bank, which is the field `file` of the form. For a table in CSV, the field `layout` can
     * say how it is read. Nothing of it is kept.
     */
    HttpApiEndpoint.post("look", "/bank-statements/content", {
      payload: Schema.Struct({ layout: Schema.optionalKey(besideFiles(StatementLayout)), file }).pipe(
        HttpApiSchema.asMultipart({ ...limits, maxParts: 2 }),
      ),
      success: StatementContent,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /**
     * Reads the file of a bank in. The form has the fields `input` and `file`, which is CAMT.052, CAMT.053, CAMT.054,
     * MT940, or a table in CSV. What is known already from another file does not come twice.
     */
    HttpApiEndpoint.post("enter", "/bank-statements", {
      payload: Schema.Struct({ input: besideFiles(StatementInput), file }).pipe(
        HttpApiSchema.asMultipart({ ...limits, maxParts: 2 }),
      ),
      success: StatementOutcome,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** The money that came, the latest first. */
    HttpApiEndpoint.get("entries", "/bank-entries", {
      query: BankEntryFilter,
      success: Page(BankEntryView),
      error,
    }),
    /** How much of it waits to be matched, was matched, or is from no customer. */
    HttpApiEndpoint.get("counts", "/bank-entries/counts", { success: BankEntryCounts, error }),
    /** Notes that money is from no customer, or takes that back. */
    HttpApiEndpoint.post("setAside", "/bank-entries/edits", { payload: BankEntriesEdit, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** For what money can be, what is most likely first. */
    HttpApiEndpoint.get("targets", "/bank-targets", {
      query: BankTargetFilter,
      success: Schema.Array(BankTarget),
      error,
    }),
    /** Enters money into the books of a customer, and pays invoices with it. */
    HttpApiEndpoint.post("match", "/bank-matches", { payload: BankMatch, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Says what would come of that. Nothing is changed. */
    HttpApiEndpoint.post("foresee", "/bank-matches/effects", {
      payload: BankMatch,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
