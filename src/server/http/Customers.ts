import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff, staffCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { CustomerId } from "#domain/Ids";

import * as Accounts from "../Accounts.ts";
import * as Closure from "../Closure.ts";
import { foreseen } from "../Consequences.ts";
import * as Contacts from "../Contacts.ts";
import * as CustomFields from "../CustomFields.ts";
import * as Duplicates from "../Duplicates.ts";
import * as EntryLinks from "../EntryLinks.ts";
import * as Errands from "../Errands.ts";
import * as Exports from "../Exports.ts";
import * as Handovers from "../Handovers.ts";
import * as Logs from "../Logs.ts";
import * as Merging from "../Merging.ts";
import { inquiry, ofAccount, operation, withAccount } from "../Operation.ts";
import * as Regrouping from "../Regrouping.ts";
import * as Several from "../Several.ts";
import * as Standing from "../Standing.ts";
import * as TaxIds from "../TaxIds.ts";
import * as Totals from "../Totals.ts";
import { permitted } from "./Access.ts";
import { explained } from "./Elsewhere.ts";
import { arriving, keep } from "./Entrance.ts";
import { send } from "./Reports.ts";

interface Request {
  readonly params: { readonly id: CustomerId };
}

/** Reads the account that a request names. */
export const read =
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  ({ params }: Request) =>
    inquiry(ofAccount(params.id)(effect));

/** Changes the account that a request names. */
export const change =
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  ({ params }: Request) =>
    operation(withAccount(params.id)(effect));

export const CustomersLive = HttpApiBuilder.group(Api, "customers", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Accounts.list(query)),
    counts: ({ query }) =>
      inquiry(
        Effect.zipWith(Accounts.counts(query), Duplicates.count(query), (counts, duplicates) => ({
          ...counts,
          duplicates,
        })),
      ),
    duplicates: ({ query }) => inquiry(Duplicates.list(query)),
    ignoreDuplicate: ({ params }) => operation(withAccount(params.id)(Duplicates.ignore(params.otherId))),
    restoreDuplicate: ({ params }) => operation(withAccount(params.id)(Duplicates.restore(params.otherId))),
    choices: () => inquiry(Accounts.choices),
    file: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Exports.ofCustomers(query, session)), send)),
    group: ({ payload: { customers, ...regrouping } }) =>
      Several.each(customers, (id) => operation(withAccount(id)(Regrouping.move(regrouping)))),
    foreseeGrouping: ({ payload: { customers, groupId } }) => inquiry(Regrouping.foresee(customers, groupId)),
    markSeveral: ({ payload: { customers, status } }) =>
      Several.each(customers, (id) => operation(withAccount(id)(Standing.mark(status)))),
    add: ({ payload }) => operation(Accounts.create(payload)),
    fields: () => inquiry(CustomFields.askedFields({ _tag: "Customers" }, "staff")),
    get: read(Accounts.staffView),
    totals: read(Totals.ofCustomer),
    edit: (request) => change(Accounts.edit(request.payload))(request),
    agree: (request) => change(Accounts.agree(request.payload))(request),
    changeEmail: (request) => change(Accounts.correctAddress(request.payload.email))(request),
    mark: (request) => change(Standing.mark(request.payload.status))(request),
    closure: read(Closure.view),
    close: (request) => change(Closure.plan(request.payload))(request),
    foreseeClosure: ({ params, payload }) => foreseen([params.id], withAccount(params.id)(Closure.plan(payload))),
    keepOpen: change(Closure.withdraw),
    compare: ({ params }) => inquiry(Merging.compare(params.id, params.otherId)),
    foreseeMerger: ({ params, payload }) => Merging.foresee(params.id, payload),
    merge: ({ params, payload }) =>
      Effect.andThen(permitted("customers.access"), operation(Merging.mergeAs(params.id, payload))),
    merger: read(Merging.view),
    split: change(Merging.split()),
    erasure: read(Closure.erasure),
    eraseOn: (request) => change(Closure.eraseOn(request.payload))(request),
    erase: (request) => change(Closure.erase(request.payload))(request),
    handOver: (request) => change(Handovers.giveNow(request.payload.contactId))(request),
    act: (request) =>
      Effect.gen(function* () {
        const { session } = yield* CurrentStaff;
        const here = yield* HttpApiBuilder.securityDecode(staffCookie);
        yield* keep("customer", yield* arriving(change(Errands.begin(request.payload, session.id, here))(request)));
      }),
    makeEntryLink: (request) => change(EntryLinks.make(request.payload))(request),
    consents: ({ params }) => inquiry(Logs.consents(params.id)),
    choosePayer: (request) => change(Contacts.choosePayer(request.payload.contactId))(request),
    showPassword: (request) => change(Accounts.answeredPassword(request.params.key))(request),
    contacts: read(Contacts.list),
    addContact: (request) => change(Contacts.add(request.payload))(request),
    editContact: (request) => change(Contacts.editAll(request.params.contactId, request.payload))(request),
    removeContact: (request) => change(Contacts.remove(request.params.contactId))(request),
    inviteContact: (request) => change(Contacts.inviteAgain(request.params.contactId))(request),
    taxIdChecks: (request) => read(TaxIds.list(request.query))(request),
    checkTaxId: ({ params }) => explained(TaxIds.checkNow(params.id)),
    cards: ({ query }) => inquiry(Accounts.cards(query.search)),
    card: read(Accounts.card),
    groups: () => inquiry(Accounts.groups),
    addGroup: ({ payload }) => operation(Accounts.addGroup(payload)),
    editGroup: ({ params, payload }) => operation(Accounts.editGroup(params.id, payload)),
    removeGroup: ({ params }) => operation(Accounts.removeGroup(params.id)),
  }),
);
