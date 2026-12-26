import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { type CustomerSession, mayAccess, personIn } from "#domain/Access";
import { CurrentCustomer, CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { NotFound } from "#domain/Errors";
import type { ServiceId } from "#domain/Ids";
import type { NetworkIssueView } from "#domain/NetworkIssues";
import { isRelinked, type OwnServiceView, type ServiceEdit } from "#domain/Services";

import * as Comparison from "../Comparison.ts";
import { foreseen } from "../Consequences.ts";
import * as Downloads from "../Downloads.ts";
import * as Endings from "../Endings.ts";
import * as Exports from "../Exports.ts";
import * as Hosted from "../Hosted.ts";
import * as Machines from "../Machines.ts";
import * as Metering from "../Metering.ts";
import * as Network from "../Network.ts";
import { Account, inquiry, ofAccount, Office, operation, withAccount } from "../Operation.ts";
import * as OwnServices from "../OwnServices.ts";
import * as Passes from "../Passes.ts";
import * as PasswordLinks from "../PasswordLinks.ts";
import * as Provisioning from "../Provisioning.ts";
import * as Reach from "../Reach.ts";
import * as Reinstalling from "../Reinstalling.ts";
import * as Renewals from "../Renewals.ts";
import * as ServiceCourse from "../ServiceCourse.ts";
import * as ServiceList from "../ServiceList.ts";
import * as Services from "../Services.ts";
import * as SiteBackups from "../SiteBackups.ts";
import * as SiteMail from "../SiteMail.ts";
import * as Transitions from "../Transitions.ts";
import * as Upgrades from "../Upgrades.ts";
import * as Usage from "../Usage.ts";
import { permitted } from "./Access.ts";
import { changeOwn, own, readOwn } from "./Account.ts";
import { explained, summarized, wished } from "./Elsewhere.ts";
import { asStranger } from "./Entrance.ts";
import { send } from "./Reports.ts";

/** A service of the account. Its domain is told of only to those who may see domains. */
const ownService = <E, R>(found: (session: CustomerSession) => Effect.Effect<OwnServiceView, E, R>) =>
  Effect.gen(function* () {
    const { session } = yield* CurrentCustomer;
    const service = yield* readOwn(found(session));
    return { ...service, registration: mayAccess(session, "domains") ? service.registration : null };
  });

/** The issues that concern a service of the website to which whoever asks gets, if they do not get to all. */
const reached = Effect.fnUntraced(function* (issues: ReadonlyArray<NetworkIssueView>) {
  const { customer } = yield* Account;
  const seen = yield* Effect.forEach(issues, ({ services, ...issue }) =>
    Effect.map(
      Effect.filter(services, ({ id }) => Reach.holdsEither(customer.id, id)),
      (those) => ({ ...issue, services: those }),
    ),
  );
  return Array.filter(seen, ({ services }) => Array.isReadonlyArrayNonEmpty(services));
});

export const ServicesLive = HttpApiBuilder.group(Api, "services", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(OwnServices.list(query)),
    get: ({ params }) => ownService((session) => OwnServices.view(session, params.id)),
    site: ({ params }) => ownService((session) => OwnServices.site(session, params.domain)),
    look: ({ params }) => wished((customerId) => Hosted.lookFor(customerId, params.id)),
    renewals: ({ query }) => readOwn(Renewals.offers(query)),
    issues: ({ query }) => readOwn(Effect.flatMap(Network.issuesOfServices(query.language), reached)),
    downloads: ({ params, query }) =>
      own((id) =>
        inquiry(Downloads.ofService(params.id, { language: query.language, customer: { id, seesServices: true } })),
      ),
    cancel: ({ params, payload }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) =>
        // For a contact who may not change domains there are none.
        payload.stopDomain && !mayAccess(session, "domains.change")
          ? Effect.fail(new NotFound())
          : changeOwn(Endings.request(params.id, payload)),
      ),

    withdrawCancellation: ({ params }) => changeOwn(Endings.dismiss(params.id)),

    usage: ({ params }) => readOwn(Usage.history(params.id)),
    usageFile: ({ params }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => Effect.map(readOwn(Usage.file(session, params.id)), send)),
    readUsage: ({ params: { id } }) => wished((customerId) => Provisioning.measure({ customerId, id })),
    metering: ({ params }) => readOwn(Metering.overview(params.id)),
    limitUsage: ({ params, payload }) => changeOwn(Services.limitUsage(params.id, payload)),
    mail: ({ params: { id } }) => wished((customerId) => SiteMail.view({ customerId, id })),
    allMailboxes: () => wished(SiteMail.allMailboxes),
    addMailbox: ({ params: { id }, payload }) =>
      wished((customerId) => SiteMail.addMailbox({ customerId, id }, payload)),
    editMailbox: ({ params: { id, mailbox }, payload }) =>
      wished((customerId) => SiteMail.editMailbox({ customerId, id }, mailbox, payload)),
    removeMailbox: ({ params: { id, mailbox } }) =>
      wished((customerId) => SiteMail.removeMailbox({ customerId, id }, mailbox)),
    mailProfile: ({ params: { id, mailbox } }) =>
      Effect.map(
        wished((customerId) => SiteMail.profile({ customerId, id }, mailbox)),
        send,
      ),
    changeForwards: ({ params: { id }, payload }) =>
      wished((customerId) => SiteMail.changeForwards({ customerId, id }, payload)),
    setUnmatched: ({ params: { id }, payload }) =>
      wished((customerId) => SiteMail.setUnmatched({ customerId, id }, payload)),
    backups: ({ params: { id } }) => wished((customerId) => SiteBackups.view({ customerId, id })),
    makeBackup: ({ params: { id } }) => wished((customerId) => SiteBackups.make({ customerId, id })),
    restoreBackup: ({ params: { backup, id }, payload }) =>
      wished((customerId) => SiteBackups.restore({ customerId, id }, backup, payload)),
    signIn: ({ params: { id }, query }) =>
      wished((customerId) => Provisioning.login({ customerId, id }, query.to ?? null)),
    passes: ({ params }) => readOwn(Passes.list(params.id)),
    givePass: ({ params, payload }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => changeOwn(Passes.give(personIn(session), params.id, payload))),
    withdrawPass: ({ params }) => changeOwn(Passes.withdraw(params.id, params.pass)),
    showPassword: ({ params: { id } }) =>
      Effect.map(changeOwn(Provisioning.password(id)), (password) => ({ password })),
    setPassword: ({ params: { id }, payload }) =>
      wished((customerId) =>
        Effect.asVoid(Provisioning.setPassword({ customerId, id }, { ...payload, isMailed: false })),
      ),
    newPassword: ({ params: { id } }) =>
      Effect.map(
        wished((customerId) => Provisioning.setPassword({ customerId, id }, { password: null, isMailed: false })),
        (password) => ({ password }),
      ),
    machine: ({ params: { id } }) => own((customerId) => Machines.view({ customerId, id })),
    act: ({ params: { action, id } }) => wished((customerId) => Machines.act({ customerId, id }, action)),
    reinstallation: ({ params: { id } }) => readOwn(Effect.flatMap(Services.serviceOf(id), Reinstalling.offer)),
    reinstall: ({ params: { id }, payload }) =>
      wished((customerId) => Reinstalling.reinstall({ customerId, id }, payload)),
    nameAddress: ({ params: { id }, payload }) =>
      wished((customerId) => Machines.nameAddress({ customerId, id }, payload)),

    plans: ({ params }) => readOwn(Upgrades.plans(params.id)),
    quoteChange: ({ params, payload }) => readOwn(Upgrades.quote(params.id, payload)),
    change: ({ params, payload }) =>
      Effect.map(changeOwn(Upgrades.order(params.id, payload)), (invoice) => invoice ?? null),
    addons: ({ params }) => readOwn(Upgrades.addonOffers(params.id)),
  }),
);

export const PassesLive = HttpApiBuilder.group(Api, "passes", (handlers) =>
  handlers.handleAll({
    view: ({ params }) => inquiry(Passes.view(params.token)),
    signIn: ({ params, query }) => summarized(Passes.signIn(params.token, query.to ?? null)),
  }),
);

export const PasswordLinksLive = HttpApiBuilder.group(Api, "passwordLinks", (handlers) =>
  handlers.handleAll({
    view: ({ query }) => inquiry(PasswordLinks.view(query.token)),
    follow: ({ payload }) => Effect.map(asStranger(PasswordLinks.follow(payload.token)), (password) => ({ password })),
  }),
);

const subjectOf = (id: ServiceId) => inquiry(Services.subjectOf(id));

/** Reads the account of the customer whose service it is. */
const readOwner = <A, E, R>(id: ServiceId, effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(subjectOf(id), ({ customerId }) => inquiry(ofAccount(customerId)(effect)));

/**
 * A service for which staff say what its account at the panel is called. Whose account it is there is decided by that, as
 * when it is changed in the record.
 */
const placing = Effect.fnUntraced(function* (id: ServiceId, { username }: Pick<ServiceEdit, "username">) {
  const service = yield* readOwner(id, Services.serviceOf(id));
  if (username !== "" && username !== service.username) yield* permitted("services.passwords");
  return service;
});

export const StaffServicesLive = HttpApiBuilder.group(Api, "staffServices", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(ServiceList.list(query)),
    counts: ({ query }) => inquiry(ServiceList.counts(query)),
    file: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Exports.ofServices(query, session)), send)),
    get: ({ params }) => inquiry(Services.staffView(params.id)),
    course: ({ params: { id } }) => readOwner(id, ServiceCourse.of(id)),
    spare: ({ params: { id }, payload }) => operation(Services.withOwnerOf(id)(Services.spare(id, payload))),
    edit: ({ params: { id }, payload }) =>
      operation(
        Services.withOwnerOf(id)(
          Effect.gen(function* () {
            if (isRelinked(yield* Services.serviceOf(id), payload)) yield* permitted("services.passwords");
            yield* Services.edit(id, payload);
          }),
        ),
      ),
    answer: ({ params, payload }) => operation(Services.withOwnerOf(params.id)(Services.answer(params.id, payload))),
    showAnswer: ({ params: { id, key } }) => operation(Services.withOwnerOf(id)(Services.answeredPassword(id, key))),
    remove: ({ params }) => operation(Services.withOwnerOf(params.id)(Services.remove(params.id))),
    places: () => inquiry(Services.places),

    work: ({ params, payload }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Provisioning.work(subject, payload))),
    createAgain: ({ params: { id }, payload }) =>
      explained(
        Effect.gen(function* () {
          const service = yield* placing(id, payload);
          if (payload.password !== undefined) yield* permitted("services.passwords");
          yield* Provisioning.createAgain(service, payload);
        }),
      ),
    createdByHand: ({ params: { id }, payload }) =>
      explained(Effect.flatMap(placing(id, payload), (service) => Provisioning.createdByHand(service, payload))),
    abilities: ({ params }) => Effect.flatMap(subjectOf(params.id), Provisioning.abilities),
    act: ({ params }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Machines.act(subject, params.action))),
    account: ({ params }) => explained(Comparison.accountOf(params.id)),
    usage: ({ params }) => explained(Effect.flatMap(subjectOf(params.id), Provisioning.usage)),
    usageDays: ({ params }) => inquiry(Usage.lately(params.id)),
    metering: ({ params: { id } }) =>
      readOwner(
        id,
        Effect.map(Effect.all([Metering.overview(id), Usage.silence(id)]), ([use, silence]) => ({ ...use, silence })),
      ),
    readUsage: ({ params }) => explained(Effect.flatMap(subjectOf(params.id), Provisioning.measure)),
    reportUsage: ({ params: { id }, payload }) =>
      operation(Services.withOwnerOf(id)(Services.reportUsage(id, payload))),
    limitUsage: ({ params: { id }, payload }) => operation(Services.withOwnerOf(id)(Services.limitUsage(id, payload))),
    signIn: ({ params, query }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Provisioning.login(subject, query.to ?? null))),
    setPassword: ({ params, payload }) =>
      explained(
        Effect.flatMap(subjectOf(params.id), (subject) => Effect.asVoid(Provisioning.setPassword(subject, payload))),
      ),
    showPassword: ({ params }) =>
      Effect.map(operation(Services.withOwnerOf(params.id)(Services.password(params.id))), (password) => ({
        password,
      })),

    movable: ({ params: { id } }) => readOwner(id, Renewals.movable(id)),
    quoteDueDays: ({ params: { id }, payload }) => readOwner(id, Renewals.quoteDueDays(id, payload)),
    moveDueDays: ({ params: { id }, payload }) =>
      operation(Services.withOwnerOf(id)(Renewals.moveDueDays(id, payload))),
    transitions: ({ query }) => inquiry(Transitions.list(query)),
    transitionCounts: ({ query }) => inquiry(Transitions.counts(query)),
    transition: ({ params: { id } }) => inquiry(Transitions.view(id)),
    cancel: ({ params, payload }) =>
      Effect.andThen(
        inquiry(Office.use(({ today }) => (payload.endsOn <= today ? permitted("services.commands") : Effect.void))),
        operation(Services.withOwnerOf(params.id)(Endings.decide(params.id, payload))),
      ),
    quoteEnding: ({ params: { id }, query }) => readOwner(id, Endings.quotes(id, query.on ?? null)),
    foreseeEnding: ({ params: { id }, payload }) =>
      Effect.flatMap(subjectOf(id), ({ customerId }) =>
        foreseen([customerId], withAccount(customerId)(Endings.decide(id, payload))),
      ),
    dismissCancellation: ({ params }) => operation(Services.withOwnerOf(params.id)(Endings.dismiss(params.id))),

    plans: ({ params: { id } }) => readOwner(id, Upgrades.staffPlans(id)),
    quoteChange: ({ params: { id }, payload }) => readOwner(id, Upgrades.staffQuote(id, payload)),
    change: ({ params: { id }, payload }) =>
      Effect.map(operation(Services.withOwnerOf(id)(Upgrades.decide(id, payload))), (invoice) => invoice ?? null),
    withdrawChange: ({ params: { id } }) => operation(Services.withOwnerOf(id)(Upgrades.giveUp(id))),
  }),
);
