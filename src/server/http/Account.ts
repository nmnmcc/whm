import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { CustomerId } from "#domain/Ids";

import * as Accounts from "../Accounts.ts";
import * as Credentials from "../Credentials.ts";
import { ofAccount, withAccount } from "../Operation.ts";
import { inquiry, operation } from "../Operation.ts";
import { signIn } from "./SignIn.ts";

/** Does something for the customer whose account it is that someone is signed in to. */
export const own = <A, E, R>(run: (id: CustomerId) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentCustomer, ({ session }) => run(session.id));

/** Reads the account of whoever is signed in. */
export const readOwn = <A, E, R>(effect: Effect.Effect<A, E, R>) => own((id) => inquiry(ofAccount(id)(effect)));

/** Changes the account of whoever is signed in. */
export const changeOwn = <A, E, R>(effect: Effect.Effect<A, E, R>) => own((id) => operation(withAccount(id)(effect)));

export const AccountLive = HttpApiBuilder.group(Api, "account", (handlers) =>
  handlers.handleAll({
    get: () => readOwn(Accounts.view),
    edit: ({ payload }) => changeOwn(Accounts.changeProfile(payload)),
    requestVerification: () => changeOwn(Credentials.requestVerification()),
    contacts: () => readOwn(Accounts.contactList),
    addContact: ({ payload }) => changeOwn(Accounts.addContact(payload)),
    editContact: ({ params, payload }) => changeOwn(Accounts.editContact(params.id, payload)),
    removeContact: ({ params }) => changeOwn(Accounts.removeContact(params.id)),
  }),
);

export const CustomerSignInLive = HttpApiBuilder.group(Api, "customerSignIn", (handlers) =>
  handlers.handleAll({
    ...signIn,
    changeEmail: ({ payload }) => own((id) => Accounts.changeEmail(id, payload)),
  }),
);
