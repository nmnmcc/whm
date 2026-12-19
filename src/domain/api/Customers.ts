/** The customers, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  ContactInput,
  ContactView,
  CustomerEdit,
  CustomerEntry,
  CustomerFilter,
  CustomerView,
  GroupInput,
  GroupView,
  NewCustomer,
} from "../Accounts.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ContactId, CustomerGroupId, CustomerId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: CustomerId };
const contact = { ...params, contactId: ContactId };

export class CustomersApi extends HttpApiGroup.make("customers")
  .add(
    HttpApiEndpoint.get("list", "/customers", { query: CustomerFilter, success: Page(CustomerEntry), error }),
    HttpApiEndpoint.post("add", "/customers", { payload: NewCustomer, success: CustomerId, error }),
    HttpApiEndpoint.get("get", "/customers/:id", { params, success: CustomerView, error }),
    HttpApiEndpoint.put("edit", "/customers/:id", { params, payload: CustomerEdit, error }),
    HttpApiEndpoint.post("mark", "/customers/:id/status", {
      params,
      payload: Schema.Struct({ status: Schema.Literals(["active", "inactive"]) }),
      error,
    }),
    HttpApiEndpoint.post("close", "/customers/:id/closure", { params, error }).annotate(
      NeedsOfStaff,
      "customers.close",
    ),
    HttpApiEndpoint.post("sendReset", "/customers/:id/password", { params, error }),
    HttpApiEndpoint.delete("removeTotp", "/customers/:id/authenticator", { params, error }),
    HttpApiEndpoint.post("act", "/customers/:id/session", { params, error }),
    HttpApiEndpoint.get("contacts", "/customers/:id/contacts", { params, success: Schema.Array(ContactView), error }),
    HttpApiEndpoint.post("addContact", "/customers/:id/contacts", {
      params,
      payload: ContactInput,
      success: ContactId,
      error,
    }),
    HttpApiEndpoint.put("editContact", "/customers/:id/contacts/:contactId", {
      params: contact,
      payload: ContactInput,
      error,
    }),
    HttpApiEndpoint.delete("removeContact", "/customers/:id/contacts/:contactId", { params: contact, error }),
    HttpApiEndpoint.delete("removeContactTotp", "/customers/:id/contacts/:contactId/authenticator", {
      params: contact,
      error,
    }),
    HttpApiEndpoint.get("groups", "/customer-groups", { success: Schema.Array(GroupView), error }),
    HttpApiEndpoint.post("addGroup", "/customer-groups", { payload: GroupInput, success: CustomerGroupId, error }),
    HttpApiEndpoint.put("editGroup", "/customer-groups/:id", {
      params: { id: CustomerGroupId },
      payload: GroupInput,
      error,
    }),
    HttpApiEndpoint.delete("removeGroup", "/customer-groups/:id", { params: { id: CustomerGroupId }, error }),
  )
  .annotate(NeedsOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
