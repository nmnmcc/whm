import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer, CurrentPerson } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { CustomerId } from "#domain/Ids";

import * as Accounts from "../Accounts.ts";
import * as EntryLinks from "../EntryLinks.ts";
import * as Logins from "../Logins.ts";
import { inquiry, ofAccount, operation, withAccount } from "../Operation.ts";
import * as Waiting from "../Waiting.ts";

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
    waiting: () => Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(Waiting.view(session))),
    edit: ({ payload }) => changeOwn(Accounts.changeProfile(payload)),
    chooseReceiving: ({ payload }) => changeOwn(Accounts.chooseReceiving(payload)),
    contacts: () => readOwn(Accounts.contactList),
    addContact: ({ payload }) => changeOwn(Accounts.addContact(payload)),
    editContact: ({ params, payload }) => changeOwn(Accounts.editContact(params.id, payload)),
    removeContact: ({ params }) => changeOwn(Accounts.removeContact(params.id)),
    inviteContact: ({ params }) => changeOwn(Accounts.inviteAgain(params.id)),
    choosePayer: ({ payload }) => changeOwn(Accounts.choosePayer(payload.contactId)),
  }),
);

export const OwnershipLive = HttpApiBuilder.group(Api, "ownership", (handlers) =>
  handlers.handleAll({
    changeEmail: ({ payload: { email, password } }) =>
      Effect.gen(function* () {
        const { person } = yield* CurrentPerson;
        yield* Logins.confirm(person, password);
        yield* changeOwn(Accounts.moveTo(email));
      }),
    handOver: ({ payload: { contactId, password } }) =>
      Effect.gen(function* () {
        const { person } = yield* CurrentPerson;
        yield* Logins.confirm(person, password);
        yield* changeOwn(Accounts.handOver(contactId));
      }),
    chooseMails: ({ payload }) => changeOwn(Accounts.chooseMails(payload.kinds)),
    allowEntryLinks: ({ payload }) => changeOwn(EntryLinks.allow(payload.allowed)),
  }),
);
