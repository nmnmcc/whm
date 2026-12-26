/** Statements of accounts, to read, to keep as files, and for staff to send. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { CustomerId } from "../Ids.ts";
import { Span, SpanFilter } from "../Spans.ts";
import { OwnStatementSending, Statement, StatementSending } from "../Statements.ts";
import {
  AreaOfCustomer,
  AreaOfStaff,
  CustomerAccess,
  NeedsOfCustomer,
  NeedsOfStaff,
  StaffAccess,
  StaffIdentity,
} from "./Access.ts";

const error = [Refused, NotFound];
const document = HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" });
const params = { id: CustomerId };

/** The statement of the account, to read and to keep as a file. */
export class StatementsApi extends HttpApiGroup.make("statements")
  .add(
    /** The statement of the account: what was billed and what was paid, with the balance after each. */
    HttpApiEndpoint.get("get", "/statement", { query: SpanFilter, success: Statement, error }),
    /** The statement of the account as PDF. */
    HttpApiEndpoint.get("document", "/statement/document", { query: SpanFilter, success: document, error }),
    /** The same statement for a spreadsheet. */
    HttpApiEndpoint.get("file", "/statement/file", {
      query: SpanFilter,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
    /** Whether statements are sent by themselves, how often, and when the next one is. */
    HttpApiEndpoint.get("sending", "/statement/sending", { success: OwnStatementSending, error }),
    /** Has a statement sent by itself for each month or quarter, as soon as it is over, or none any more. */
    HttpApiEndpoint.put("chooseSending", "/statement/sending", { payload: StatementSending, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
  )
  .annotate(AreaOfCustomer, "billing")
  .middleware(CustomerAccess) {}

/** Statements of the accounts of customers, to read, to keep as files and to send. */
export class StaffStatementsApi extends HttpApiGroup.make("staffStatements")
  .add(
    /** The statement of a customer: what was billed and what was paid, with the balance after each. */
    HttpApiEndpoint.get("get", "/customers/:id/statement", { params, query: SpanFilter, success: Statement, error }),
    /** The statement of a customer as PDF. */
    HttpApiEndpoint.get("document", "/customers/:id/statement/document", {
      params,
      query: SpanFilter,
      success: document,
      error,
    }),
    /** Mails the statement to the customer, with its document. */
    HttpApiEndpoint.post("send", "/customers/:id/statement/mails", { params, payload: Span, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
