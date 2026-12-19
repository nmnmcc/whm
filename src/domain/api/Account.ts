/** The account of the customer who is signed in. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountView, ContactInput, ContactView, Profile } from "../Accounts.ts";
import { EmailChange } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ContactId } from "../Ids.ts";
import { CustomerAccess, CustomerInPerson, NeedsOfCustomer } from "./Access.ts";
import { signInEndpoints } from "./SignIn.ts";

const error = [Refused, NotFound];
const params = { id: ContactId };

export class AccountApi extends HttpApiGroup.make("account")
  .add(
    HttpApiEndpoint.get("get", "/account", { success: AccountView, error }).annotate(NeedsOfCustomer, "profile"),
    HttpApiEndpoint.put("edit", "/account", { payload: Profile, error }).annotate(NeedsOfCustomer, "profile"),
    HttpApiEndpoint.post("requestVerification", "/account/verification", { error }),
    HttpApiEndpoint.get("contacts", "/account/contacts", { success: Schema.Array(ContactView), error }),
    HttpApiEndpoint.post("addContact", "/account/contacts", { payload: ContactInput, success: ContactId, error }),
    HttpApiEndpoint.put("editContact", "/account/contacts/:id", { params, payload: ContactInput, error }),
    HttpApiEndpoint.delete("removeContact", "/account/contacts/:id", { params, error }),
  )
  .annotate(NeedsOfCustomer, "owner")
  .middleware(CustomerAccess) {}

export class CustomerSignInApi extends HttpApiGroup.make("customerSignIn")
  .add(
    ...signInEndpoints,
    HttpApiEndpoint.put("changeEmail", "/account/email", { payload: EmailChange, error }).annotate(
      NeedsOfCustomer,
      "owner",
    ),
  )
  .annotate(NeedsOfCustomer, "any")
  .middleware(CustomerInPerson)
  .middleware(CustomerAccess) {}
