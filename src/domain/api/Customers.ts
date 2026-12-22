/** The customers, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  AccountErasure,
  AccountMerger,
  ContactInput,
  CustomerCard,
  CustomerChoices,
  CustomerEdit,
  CustomerEntry,
  CustomerFilter,
  CustomerOrder,
  CustomersInFile,
  CustomerTotals,
  CustomerView,
  Grouping,
  GroupInput,
  GroupView,
  NewCustomer,
  PayerChoice,
  StaffContactView,
} from "../Accounts.ts";
import { EmailChange } from "../Credentials.ts";
import { AskedField, FieldKey } from "../CustomFields.ts";
import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { ContactId, CustomerGroupId, CustomerId } from "../Ids.ts";
import { ActivityEntry } from "../Logs.ts";
import { Page } from "../Page.ts";
import { ShownPassword } from "../Password.ts";
import { Refusals } from "../Several.ts";
import { TaxIdCheck, TaxIdCheckFilter } from "../TaxId.ts";
import { OptionalLine } from "../Text.ts";
import { EntryLink, EntryRequest } from "../Users.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: CustomerId };
const csv = HttpApiSchema.StreamUint8Array({ contentType: "text/csv" });
const contact = { ...params, contactId: ContactId };

/** Those who write to customers without keeping their accounts have to find them too. */
const writers = { oneOf: ["customers", "billing", "support"] } as const;

export class CustomersApi extends HttpApiGroup.make("customers")
  .add(
    HttpApiEndpoint.get("list", "/customers", {
      query: CustomerFilter,
      success: CustomerOrder.Part(CustomerEntry),
      error,
    }),
    HttpApiEndpoint.get("choices", "/customer-choices", { success: CustomerChoices, error }),
    /** Some customers for a spreadsheet, in the language of whoever asks. */
    HttpApiEndpoint.get("file", "/customer-file", { query: CustomersInFile, success: csv, error }),
    HttpApiEndpoint.post("group", "/customer-groupings", {
      payload: Grouping,
      success: Refusals(CustomerId),
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    HttpApiEndpoint.post("add", "/customers", { payload: NewCustomer, success: CustomerId, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** The custom fields of customers, as staff fill them in. */
    HttpApiEndpoint.get("fields", "/customer-fields/asked", { success: Schema.Array(AskedField), error }),
    HttpApiEndpoint.get("get", "/customers/:id", { params, success: CustomerView, error }),
    HttpApiEndpoint.get("totals", "/customers/:id/totals", { params, success: CustomerTotals, error }),
    HttpApiEndpoint.put("edit", "/customers/:id", { params, payload: CustomerEdit, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /**
     * Has everything about the account go to another address. An owner who has never signed in does so with that one
     * from then on, and gets a new invitation.
     */
    HttpApiEndpoint.put("changeEmail", "/customers/:id/email", { params, payload: EmailChange, error })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    HttpApiEndpoint.post("mark", "/customers/:id/status", {
      params,
      payload: Schema.Struct({ status: Schema.Literals(["active", "inactive"]) }),
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Closes the account: what it owes is cancelled, and what it has ends here. Nothing on servers is ended. */
    HttpApiEndpoint.post("close", "/customers/:id/closure", { params, error }).annotate(
      NeedsOfStaff,
      "customers.close",
    ),
    /**
     * Makes one account of this and another one, and answers which it is. Both need the same currency. It cannot be
     * undone. Whoever owned the other one gets into this one, so it needs `customers.access` too.
     */
    HttpApiEndpoint.post("merge", "/customers/:id/merger", {
      params,
      payload: AccountMerger,
      success: CustomerId,
      error: [...error, Forbidden],
    })
      .annotate(NeedsOfStaff, "customers.delete")
      .middleware(Confirmed),
    /** Erases the customer. The books keep the invoices and payments as they were issued. It cannot be undone. */
    HttpApiEndpoint.post("erase", "/customers/:id/erasure", { params, payload: AccountErasure, error })
      .annotate(NeedsOfStaff, "customers.delete")
      .middleware(Confirmed),
    HttpApiEndpoint.put("handOver", "/customers/:id/owner", {
      params,
      payload: Schema.Struct({ contactId: ContactId }),
      error,
    })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    HttpApiEndpoint.post("act", "/customers/:id/session", { params, error }).annotate(NeedsOfStaff, "customers.act"),
    /** Makes a link with which a program of the operator, such as a portal, lets someone in whom it knows already. */
    HttpApiEndpoint.post("makeEntryLink", "/customers/:id/entry-links", {
      params,
      payload: EntryRequest,
      success: EntryLink,
      error,
    })
      .annotate(NeedsOfStaff, "customers.act")
      .middleware(Confirmed),
    HttpApiEndpoint.get("consents", "/customers/:id/consents", {
      params,
      success: Schema.Array(ActivityEntry),
      error,
    }),
    /** Says to whom invoices are written from now on. Their mails still go to the account. */
    HttpApiEndpoint.put("choosePayer", "/customers/:id/payer", { params, payload: PayerChoice, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Answers with a password that was filled in for a custom field. The log keeps who has seen it. */
    HttpApiEndpoint.post("showPassword", "/customers/:id/fields/:key/password", {
      params: { ...params, key: FieldKey },
      success: ShownPassword,
      error,
    })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    HttpApiEndpoint.get("contacts", "/customers/:id/contacts", {
      params,
      success: Schema.Array(StaffContactView),
      error,
    }),
    HttpApiEndpoint.post("addContact", "/customers/:id/contacts", {
      params,
      payload: ContactInput,
      success: ContactId,
      error,
    })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    HttpApiEndpoint.put("editContact", "/customers/:id/contacts/:contactId", {
      params: contact,
      payload: ContactInput,
      error,
    })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    HttpApiEndpoint.delete("removeContact", "/customers/:id/contacts/:contactId", { params: contact, error }).annotate(
      NeedsOfStaff,
      "customers.access",
    ),
    HttpApiEndpoint.post("inviteContact", "/customers/:id/contacts/:contactId/invitation", {
      params: contact,
      error,
    })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    /** What tax authorities have answered about the numbers of the customer. */
    HttpApiEndpoint.get("taxIdChecks", "/customers/:id/tax-id-checks", {
      params,
      query: TaxIdCheckFilter,
      success: Page(TaxIdCheck),
      error,
    }),
    /** Asks the authority now. */
    HttpApiEndpoint.post("checkTaxId", "/customers/:id/tax-id-checks", { params, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** The customers with an open account who match, as many as one looks through to choose one. */
    HttpApiEndpoint.get("cards", "/customer-cards", {
      query: { search: OptionalLine },
      success: Schema.Array(CustomerCard),
      error,
    }).annotate(NeedsOfStaff, writers),
    HttpApiEndpoint.get("card", "/customer-cards/:id", { params, success: CustomerCard, error }).annotate(
      NeedsOfStaff,
      writers,
    ),
    HttpApiEndpoint.get("groups", "/customer-groups", { success: Schema.Array(GroupView), error }),
    HttpApiEndpoint.post("addGroup", "/customer-groups", {
      payload: GroupInput,
      success: CustomerGroupId,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    HttpApiEndpoint.put("editGroup", "/customer-groups/:id", {
      params: { id: CustomerGroupId },
      payload: GroupInput,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    HttpApiEndpoint.delete("removeGroup", "/customer-groups/:id", { params: { id: CustomerGroupId }, error }).annotate(
      NeedsOfStaff,
      "customers.delete",
    ),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
