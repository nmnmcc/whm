import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { HoldingsRefusals } from "#domain/Holdings";
import type { CustomerId } from "#domain/Ids";
import type { AutomaticRenewals } from "#domain/OwnProducts";
import type { Cancellation } from "#domain/Services";

import * as Accounts from "../Accounts.ts";
import * as Closing from "../Closing.ts";
import * as Contacts from "../Contacts.ts";
import * as Domains from "../Domains.ts";
import * as Endings from "../Endings.ts";
import * as EntryLinks from "../EntryLinks.ts";
import * as Errands from "../Errands.ts";
import * as Handovers from "../Handovers.ts";
import * as History from "../History.ts";
import { inquiry, ofAccount, operation, withAccount } from "../Operation.ts";
import * as Outlook from "../Outlook.ts";
import * as OwnProducts from "../OwnProducts.ts";
import * as PermissionRequests from "../PermissionRequests.ts";
import * as Residence from "../Residence.ts";
import * as Several from "../Several.ts";
import { admitted } from "./Access.ts";
import { send } from "./Reports.ts";

/** Does something for the customer whose account it is that someone is signed in to. */
export const own = <A, E, R>(run: (id: CustomerId) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentCustomer, ({ session }) => run(session.id));

/** Reads the account of whoever is signed in. */
export const readOwn = <A, E, R>(effect: Effect.Effect<A, E, R>) => own((id) => inquiry(ofAccount(id)(effect)));

/** Changes the account of whoever is signed in. */
export const changeOwn = <A, E, R>(effect: Effect.Effect<A, E, R>) => own((id) => operation(withAccount(id)(effect)));

const atItsEnd: Cancellation = { kind: "end_of_period", reason: "", stopDomain: false };

/** Each one is an operation by itself, so that one that refuses keeps no other from it. */
const chooseRenewals = Effect.fnUntraced(function* ({ domains, isAutomatic, services }: AutomaticRenewals) {
  const { session } = yield* CurrentCustomer;
  if (Array.isReadonlyArrayNonEmpty(services)) yield* admitted(session, "services.change");
  if (Array.isReadonlyArrayNonEmpty(domains)) yield* admitted(session, "domains.change");
  const refused: HoldingsRefusals = [
    ...(yield* Several.each(services, (id) =>
      changeOwn(isAutomatic ? Endings.dismiss(id) : Endings.request(id, atItsEnd)),
    )),
    ...(yield* Several.each(domains, (id) => changeOwn(Domains.setAutoRenew(id, isAutomatic)))),
  ];
  return refused;
});

export const AccountLive = HttpApiBuilder.group(Api, "account", (handlers) =>
  handlers.handleAll({
    get: () => readOwn(Accounts.view),
    renewals: ({ query }) => Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(Outlook.view(session, query))),
    renewalsFile: () =>
      Effect.flatMap(CurrentCustomer, ({ session }) => Effect.map(readOwn(Outlook.file(session)), send)),
    history: ({ query }) => Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(History.of(session, query))),
    chooseRenewals: ({ payload }) => chooseRenewals(payload),
    products: ({ query }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(OwnProducts.list(session, query))),
    productSummary: () => Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(OwnProducts.summary(session))),
    productsFile: ({ query }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => Effect.map(readOwn(OwnProducts.file(session, query)), send)),
    taxes: ({ query }) => Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(Residence.compare(session, query))),
    edit: ({ payload }) => changeOwn(Accounts.changeProfile(payload)),
    chooseNews: ({ payload }) => changeOwn(Accounts.chooseNews(payload.choice)),
    contacts: () => readOwn(Contacts.list),
    recipients: () => readOwn(Contacts.recipients),
    addContact: ({ payload }) => changeOwn(Contacts.addOwn(payload)),
    editContact: ({ params, payload }) => changeOwn(Contacts.edit(params.id, payload)),
    chooseCopies: ({ params, payload }) => changeOwn(Contacts.chooseCopies(params.id, payload)),
    removeContact: ({ params }) => changeOwn(Contacts.remove(params.id)),
    inviteContact: ({ params }) => changeOwn(Contacts.inviteAgain(params.id)),
    members: () => readOwn(Contacts.members),
    inviteMember: ({ payload }) => changeOwn(Contacts.invite(payload)),
    editMember: ({ params, payload }) => changeOwn(Contacts.editRights(params.id, payload)),
    grantRequest: ({ params, payload }) => changeOwn(PermissionRequests.grant(params.id, payload)),
    declineRequest: ({ params, query }) => changeOwn(PermissionRequests.decline(params.id, query)),
    endGrants: ({ params }) => changeOwn(PermissionRequests.end(params.id)),
    rights: () => readOwn(PermissionRequests.own),
    requestPermissions: ({ payload }) => changeOwn(PermissionRequests.ask(payload)),
    memberDeeds: ({ params, query }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(History.deedsOf(session, params.id, query))),
    errands: ({ query }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(Errands.ofAccount(session, query))),
    choosePayer: ({ payload }) => changeOwn(Contacts.choosePayer(payload.contactId)),
  }),
);

export const OwnershipLive = HttpApiBuilder.group(Api, "ownership", (handlers) =>
  handlers.handleAll({
    changeEmail: ({ payload }) => changeOwn(Accounts.moveTo(payload.email)),
    handover: () => readOwn(Handovers.view),
    offer: ({ payload }) => changeOwn(Handovers.offer(payload)),
    withdraw: () => changeOwn(Handovers.withdraw),
    closing: () => readOwn(Closing.view),
    close: () => changeOwn(Closing.close),
    chooseMails: ({ payload }) => changeOwn(Accounts.chooseMails(payload)),
    allowEntryLinks: ({ payload }) => changeOwn(EntryLinks.allow(payload.allowed)),
  }),
);
