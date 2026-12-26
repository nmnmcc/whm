import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { type CustomerSession, mayAccess, personIn } from "#domain/Access";
import type { DomainAction } from "#domain/Activity";
import { CurrentCustomer } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { type Delegation, needOfDomainAction } from "#domain/Domains";
import type { Refused } from "#domain/Errors";
import type { DomainId } from "#domain/Ids";
import type { OwnDomainView } from "#domain/OwnDomains";
import type { ContactsInput } from "#domain/Registrant";
import type { SigningInput } from "#domain/Signing";
import type {
  ForwardsChange,
  ForwardsInput,
  HostInput,
  HostLabel,
  RegistryTag,
  ZoneChange,
  ZoneInput,
} from "#domain/Zone";

import * as Delegations from "../Delegations.ts";
import * as DomainExtras from "../DomainExtras.ts";
import * as DomainOffers from "../DomainOffers.ts";
import * as Domains from "../Domains.ts";
import * as DomainTransfers from "../DomainTransfers.ts";
import * as Findings from "../Findings.ts";
import * as Hosted from "../Hosted.ts";
import * as Management from "../Management.ts";
import type { ModuleError } from "../modules/ModuleError.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OwnDomains from "../OwnDomains.ts";
import type { Subject } from "../Registrars.ts";
import * as Registration from "../Registration.ts";
import * as Renewals from "../Renewals.ts";
import * as Signing from "../Signing.ts";
import * as WatchedNames from "../WatchedNames.ts";
import * as Whois from "../Whois.ts";
import { admitted } from "./Access.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { explained, manyWisher, summarized, wisher } from "./Elsewhere.ts";

interface Asked {
  readonly params: { readonly id: DomainId };
}
interface Told<Payload> extends Asked {
  readonly payload: Payload;
}

/** What both sides have done at the registrar of a domain. They differ in whose domains they reach, and in what they learn. */
const atRegistrar = <E2, R2>(
  subjectOf: (id: DomainId) => Effect.Effect<Subject, E2, R2>,
  said: <A, E, R>(effect: Effect.Effect<A, E | ModuleError, R>) => Effect.Effect<A, E | Refused, R>,
) => {
  const at = <A, E, R>(id: DomainId, run: (subject: Subject) => Effect.Effect<A, E | ModuleError, R>) =>
    said(Effect.flatMap(subjectOf(id), run));
  return {
    information: ({ params: { id } }: Asked) => at(id, Registration.information),
    setNameservers: ({ params: { id }, payload }: Told<{ readonly nameservers: Delegation | null }>) =>
      at(id, (subject) => Management.setNameservers(subject, payload.nameservers)),
    setLock: ({ params: { id }, payload }: Told<{ readonly isLocked: boolean }>) =>
      at(id, (subject) => Management.setLock(subject, payload.isLocked)),
    showAuthCode: ({ params: { id } }: Asked) => Effect.map(at(id, Management.authCode), (code) => ({ code })),
    contacts: ({ params: { id } }: Asked) => at(id, Management.contacts),
    setContacts: ({ params: { id }, payload }: Told<ContactsInput>) =>
      at(id, (subject) => Management.setContacts(subject, payload)),
    verification: ({ params: { id } }: Asked) => at(id, Management.verification),
    resendVerification: ({ params: { id } }: Asked) => at(id, Management.resendVerification),
    records: ({ params: { id } }: Asked) => at(id, Management.records),
    zoneFile: ({ params: { id } }: Asked) => at(id, Delegations.zoneFile),
    comparison: ({
      params: { id },
      query: { nameservers },
    }: Asked & { readonly query: { readonly nameservers: Delegation } }) =>
      at(id, (subject) => Delegations.compare(subject, nameservers)),
    setRecords: ({ params: { id }, payload }: Told<ZoneInput>) =>
      at(id, (subject) => Management.setRecords(subject, payload)),
    changeRecords: ({ params: { id }, payload }: Told<ZoneChange>) =>
      at(id, (subject) => Management.changeRecords(subject, payload)),
    forwards: ({ params: { id } }: Asked) => at(id, Management.forwards),
    setForwards: ({ params: { id }, payload }: Told<ForwardsInput>) =>
      at(id, (subject) => Management.setForwards(subject, payload)),
    changeForwards: ({ params: { id }, payload }: Told<ForwardsChange>) =>
      at(id, (subject) => Management.changeForwards(subject, payload)),
    hosts: ({ params: { id } }: Asked) => at(id, Management.hosts),
    setHost: ({ params: { id }, payload }: Told<HostInput>) =>
      at(id, (subject) => Management.setHost(subject, payload)),
    removeHost: ({
      params: { id, label },
    }: {
      readonly params: { readonly id: DomainId; readonly label: HostLabel };
    }) => at(id, (subject) => Management.removeHost(subject, label)),
    signing: ({ params: { id } }: Asked) => at(id, Signing.signing),
    sign: ({ params: { id }, payload }: Told<SigningInput>) => at(id, (subject) => Signing.sign(subject, payload)),
    unsign: ({ params: { id } }: Asked) => at(id, Signing.unsign),
    release: ({ params: { id }, payload }: Told<{ readonly tag: RegistryTag }>) =>
      at(id, (subject) => Management.release(subject, payload.tag)),
    remove: ({ params: { id } }: Asked) => at(id, Management.remove),
  };
};

/** Of what can be done with a domain, what whoever is signed in may have done with it. */
const allowed = Effect.map(
  CurrentCustomer,
  ({ session }) =>
    (actions: ReadonlyArray<DomainAction>) =>
      Array.filter(actions, (action) => mayAccess(session, needOfDomainAction(action))),
);

/** A domain of the account, with what whoever asks may see of it and may have done with it. */
const ownDomain = <E, R>(found: (session: CustomerSession) => Effect.Effect<OwnDomainView, E, R>) =>
  Effect.gen(function* () {
    const { session } = yield* CurrentCustomer;
    const domain = yield* readOwn(found(session));
    return { ...domain, actions: (yield* allowed)(domain.actions) };
  });

export const DomainsLive = HttpApiBuilder.group(Api, "domains", (handlers) =>
  handlers.handleAll({
    list: ({ query }) =>
      Effect.zipWith(readOwn(Domains.list(query)), allowed, ({ entries, ...page }, among) => ({
        ...page,
        entries: Array.map(entries, (domain) => ({ ...domain, together: among(domain.together) })),
      })),
    get: ({ params }) => ownDomain((session) => OwnDomains.view(session, params.id)),
    named: ({ params }) => ownDomain((session) => OwnDomains.named(session, params.name)),
    look: ({ params }) => readOwn(Hosted.ofDomain(params.id)),
    renewals: ({ query }) => readOwn(Renewals.renewable(query)),
    watched: () => readOwn(WatchedNames.view),
    watch: ({ params }) => changeOwn(WatchedNames.watch(params.name)),
    forget: ({ params }) => changeOwn(WatchedNames.forget(params.name)),
    offered: () =>
      Effect.flatMap(CurrentCustomer, ({ session }) =>
        // What is offered to the customer in person is not for staff who are there for them.
        session.errand === null ? readOwn(DomainOffers.list(personIn(session))) : Effect.succeed([]),
      ),
    takeOver: ({ params, payload }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) =>
        operation(DomainOffers.accept(personIn(session), session.id, params.id, payload)),
      ),
    declineOffer: ({ params }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => operation(DomainOffers.decline(personIn(session), params.id))),
    offer: ({ params, payload }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) =>
        changeOwn(DomainOffers.offer(personIn(session), params.id, payload)),
      ),
    withdrawOffer: ({ params }) => changeOwn(DomainOffers.withdraw(params.id)),
    ...atRegistrar((id) => Effect.map(wisher, (customerId) => ({ customerId, id })), summarized),
    changeMany: ({ payload }) =>
      Effect.gen(function* () {
        const { session } = yield* CurrentCustomer;
        if (payload.change._tag === "Contacts") yield* admitted(session, needOfDomainAction("contacts"));
        const customerId = yield* manyWisher;
        const domains = yield* inquiry(Domains.subjectsOf(payload.ids, customerId));
        return yield* Management.changeMany(domains, payload.change, summarized);
      }),
    setAutoRenew: ({ params, payload }) => changeOwn(Domains.setAutoRenew(params.id, payload.isAutomatic)),
    beginTransfer: ({ params, payload }) => changeOwn(DomainTransfers.begin(params.id, payload.authCode)),
    extras: ({ params }) => readOwn(DomainExtras.offers(params.id)),
    orderExtra: ({ params, payload }) =>
      Effect.map(changeOwn(DomainExtras.order(params.id, payload.extra)), (invoice) => invoice ?? null),
    endExtra: ({ params }) => changeOwn(DomainExtras.end(params.id, params.extra)),
  }),
);

const subjectOf = (id: DomainId) => inquiry(Domains.subjectOf(id));

export const StaffDomainsLive = HttpApiBuilder.group(Api, "staffDomains", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Domains.staffList(query)),
    findings: ({ query }) => inquiry(Findings.list(query)),
    whois: ({ params }) => Whois.record(params.name),
    get: ({ params }) => inquiry(Domains.staffView(params.id)),
    look: ({ params }) => inquiry(Hosted.staffOfDomain(params.id)),
    edit: ({ params, payload }) =>
      operation(
        Domains.withOwnerOf(params.id)(
          Effect.andThen(Domains.edit(params.id, payload), DomainExtras.settle(params.id, payload.agreedExtras)),
        ),
      ),
    answerRegistry: ({ params, payload }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Management.answerRegistry(subject, payload.answers))),
    removeRecord: ({ params }) => operation(Domains.withOwnerOf(params.id)(Domains.remove(params.id))),
    work: ({ params, payload }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Registration.run(subject, payload.work))),
    ...atRegistrar(subjectOf, explained),
    changeMany: ({ payload }) =>
      Effect.flatMap(inquiry(Domains.subjectsOf(payload.ids)), (domains) =>
        Management.changeMany(domains, payload.change, explained),
      ),
    setAutoRenew: ({ params, payload }) =>
      operation(Domains.withOwnerOf(params.id)(Domains.setAutoRenew(params.id, payload.isAutomatic))),
  }),
);

export const StaffHostedLive = HttpApiBuilder.group(Api, "staffHosted", (handlers) =>
  handlers.handleAll({
    look: ({ params }) => inquiry(Hosted.staffOfService(params.id)),
    list: ({ query }) => inquiry(Hosted.list(query)),
    lookAgain: () => operation(Hosted.lookAgain),
  }),
);
