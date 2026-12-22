/** The account of a customer, for whoever works in it. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  AccountView,
  ContactInput,
  ContactView,
  Handover,
  MailChoice,
  PayerChoice,
  ProfileChange,
} from "../Accounts.ts";
import { EmailChange } from "../Credentials.ts";
import { Receiving } from "../Electronic.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ContactId } from "../Ids.ts";
import { Waiting } from "../Waiting.ts";
import { AreaOfCustomer, Confirmed, CustomerAccess, CustomerInPerson, NeedsOfCustomer } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: ContactId };

export class AccountApi extends HttpApiGroup.make("account")
  .add(
    HttpApiEndpoint.get("get", "/account", { success: AccountView, error }).annotate(NeedsOfCustomer, "profile"),
    /** What there is to pay, to answer and to decide, as far as whoever asks may do it. */
    HttpApiEndpoint.get("waiting", "/account/waiting", { success: Waiting, error }).annotate(NeedsOfCustomer, "any"),
    HttpApiEndpoint.put("edit", "/account", { payload: ProfileChange, error }).annotate(NeedsOfCustomer, "profile"),
    /** Says how invoices, credit notes and debit notes arrive, and what they name to find their reader. */
    HttpApiEndpoint.put("chooseReceiving", "/account/receiving", { payload: Receiving, error }).annotate(
      NeedsOfCustomer,
      "profile",
    ),
    HttpApiEndpoint.get("contacts", "/account/contacts", { success: Schema.Array(ContactView), error }),
    HttpApiEndpoint.post("addContact", "/account/contacts", {
      payload: ContactInput,
      success: ContactId,
      error,
    })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    HttpApiEndpoint.put("editContact", "/account/contacts/:id", { params, payload: ContactInput, error })
      .middleware(Confirmed)
      .annotate(NeedsOfCustomer, "contacts"),
    HttpApiEndpoint.delete("removeContact", "/account/contacts/:id", { params, error }).annotate(
      NeedsOfCustomer,
      "contacts",
    ),
    /** Sends the contact another invitation. The one before works no more. */
    HttpApiEndpoint.post("inviteContact", "/account/contacts/:id/invitation", { params, error })
      .annotate(NeedsOfCustomer, "contacts")
      .middleware(Confirmed),
    /** Says to whom invoices are written from now on. Their mails still go to the account. */
    HttpApiEndpoint.put("choosePayer", "/account/payer", { payload: PayerChoice, error }).annotate(
      NeedsOfCustomer,
      "profile",
    ),
  )
  .annotate(AreaOfCustomer, "contacts")
  .middleware(CustomerAccess) {}

/** What the owner alone does with the account, in person. */
export class OwnershipApi extends HttpApiGroup.make("ownership")
  .add(
    /** Changes where everything about the account is sent. */
    HttpApiEndpoint.put("changeEmail", "/account/email", { payload: EmailChange, error }).middleware(Confirmed),
    /** Gives the account to a contact. The one who had it becomes a contact. */
    HttpApiEndpoint.put("handOver", "/account/owner", { payload: Handover, error }).middleware(Confirmed),
    /** Says which mails go to the address of the account, if the operator leaves that to customers. */
    HttpApiEndpoint.put("chooseMails", "/account/mail-kinds", { payload: MailChoice, error }).middleware(Confirmed),
    /** Says whether programs of the operator may have links that sign in here. */
    HttpApiEndpoint.put("allowEntryLinks", "/account/entry-links", {
      payload: Schema.Struct({ allowed: Schema.Boolean }),
      error,
    }).middleware(Confirmed),
  )
  .annotate(NeedsOfCustomer, "owner")
  .middleware(CustomerInPerson)
  .middleware(CustomerAccess) {}
