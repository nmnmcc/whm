import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import type { ServiceId } from "#domain/Ids";
import { PanelWork } from "#domain/Services";

import * as Downloads from "../Downloads.ts";
import * as Network from "../Network.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Provisioning from "../Provisioning.ts";
import * as Renewals from "../Renewals.ts";
import * as Services from "../Services.ts";
import * as Upgrades from "../Upgrades.ts";
import * as Usage from "../Usage.ts";
import { changeOwn, own, readOwn } from "./Account.ts";
import { explained, wished } from "./Elsewhere.ts";

export const ServicesLive = HttpApiBuilder.group(Api, "services", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Services.list(query)),
    get: ({ params }) => readOwn(Services.view(params.id)),
    issues: ({ query }) => readOwn(Network.issuesOfServices(query.language)),
    downloads: ({ params, query }) =>
      own((id) =>
        inquiry(Downloads.ofService(params.id, { language: query.language, customer: { id, seesServices: true } })),
      ),
    cancel: ({ params, payload }) => changeOwn(Services.requestCancellation(params.id, payload)),

    abilities: ({ params: { id } }) => own((customerId) => Provisioning.abilities({ customerId, id })),
    usage: ({ params: { id } }) => wished((customerId) => Provisioning.usage({ customerId, id })),
    addMailbox: ({ params: { id }, payload }) =>
      wished((customerId) => Provisioning.addMailbox({ customerId, id }, payload)),
    signIn: ({ params: { id }, query }) =>
      wished((customerId) => Provisioning.login({ customerId, id }, query.to ?? null)),
    setPassword: ({ params: { id }, payload }) =>
      wished((customerId) => Provisioning.setPassword({ customerId, id }, payload.password)),
    act: ({ params: { action, id } }) => wished((customerId) => Provisioning.act({ customerId, id }, action)),

    upgrades: ({ query }) => readOwn(Upgrades.list(query)),
    changes: ({ params }) => readOwn(Upgrades.offers(params.id)),
    options: ({ params }) => readOwn(Upgrades.options(params.id)),
    quoteChange: ({ params, payload }) => readOwn(Upgrades.quote(params.id, payload)),
    change: ({ params, payload }) =>
      Effect.map(changeOwn(Upgrades.order(params.id, payload)), (invoice) => invoice ?? null),
    addons: ({ params }) => readOwn(Upgrades.addonOffers(params.id)),
    orderAddon: ({ params, payload }) => changeOwn(Upgrades.orderAddon(params.id, payload.addonId)),
  }),
);

const subjectOf = (id: ServiceId) => inquiry(Services.subjectOf(id));

const work = (subject: Provisioning.Subject) =>
  PanelWork.match({
    Create: () => Provisioning.create(subject),
    Suspend: ({ note }) => Provisioning.suspend(subject, { _tag: "Staff", note }),
    Unsuspend: () => Provisioning.unsuspend(subject, "any"),
    Terminate: () => Provisioning.terminate(subject, "asked"),
    Change: () => Provisioning.change(subject),
  });

export const StaffServicesLive = HttpApiBuilder.group(Api, "staffServices", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Services.staffList(query)),
    get: ({ params }) => inquiry(Services.staffView(params.id)),
    edit: ({ params, payload }) => operation(Services.withOwnerOf(params.id)(Services.edit(params.id, payload))),
    places: () => inquiry(Services.places),

    work: ({ params, payload }) => explained(Effect.flatMap(subjectOf(params.id), (subject) => work(subject)(payload))),
    abilities: ({ params }) => Effect.flatMap(subjectOf(params.id), Provisioning.abilities),
    act: ({ params }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Provisioning.act(subject, params.action))),
    usage: ({ params }) => explained(Effect.flatMap(subjectOf(params.id), Provisioning.usage)),
    usageDays: ({ params }) => inquiry(Usage.lately(params.id)),
    signIn: ({ params, query }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Provisioning.login(subject, query.to ?? null))),
    setPassword: ({ params, payload }) =>
      explained(Effect.flatMap(subjectOf(params.id), (subject) => Provisioning.setPassword(subject, payload.password))),
    showPassword: ({ params }) =>
      Effect.map(operation(Services.withOwnerOf(params.id)(Services.password(params.id))), (password) => ({
        password,
      })),

    moveDueDay: ({ params, payload }) =>
      operation(Services.withOwnerOf(params.id)(Renewals.moveDueDay(params.id, payload))),
    cancelRequests: ({ query }) => inquiry(Services.cancelRequests(query)),
    cancel: ({ params, payload }) =>
      operation(Services.withOwnerOf(params.id)(Services.requestCancellation(params.id, payload))),
    dismissCancellation: ({ params }) =>
      operation(Services.withOwnerOf(params.id)(Services.dismissCancellation(params.id))),

    upgrades: ({ query }) => inquiry(Upgrades.staffList(query)),
  }),
);
