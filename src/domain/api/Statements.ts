/** Statements of accounts, to read, to keep as files, and for staff to send. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { CustomerId } from "../Ids.ts";
import { Span, SpanFilter } from "../Spans.ts";
import { Statement } from "../Statements.ts";
import { AreaOfStaff, CustomerAccess, NeedsOfCustomer, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const document = HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" });
const params = { id: CustomerId };

export class StatementsApi extends HttpApiGroup.make("statements")
  .add(
    HttpApiEndpoint.get("get", "/statement", { query: SpanFilter, success: Statement, error }),
    HttpApiEndpoint.get("document", "/statement/document", { query: SpanFilter, success: document, error }),
  )
  .annotate(NeedsOfCustomer, "billing")
  .middleware(CustomerAccess) {}

export class StaffStatementsApi extends HttpApiGroup.make("staffStatements")
  .add(
    HttpApiEndpoint.get("get", "/customers/:id/statement", { params, query: SpanFilter, success: Statement, error }),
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
