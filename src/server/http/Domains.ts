import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import type { DomainId } from "#domain/Ids";

import * as Domains from "../Domains.ts";
import * as Holdings from "../Holdings.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Registration from "../Registration.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { explained, wished } from "./Elsewhere.ts";

const shown = <A>(code: A) => ({ code });

export const DomainsLive = HttpApiBuilder.group(Api, "domains", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Domains.list(query)),
    get: ({ params }) => readOwn(Domains.view(params.id)),
    information: ({ params: { id } }) => wished((customerId) => Registration.information({ customerId, id })),
    setNameservers: ({ params: { id }, payload }) =>
      wished((customerId) => Registration.setNameservers({ customerId, id }, payload.nameservers)),
    setLock: ({ params: { id }, payload }) =>
      wished((customerId) => Registration.setLock({ customerId, id }, payload.isLocked)),
    showAuthCode: ({ params: { id } }) =>
      Effect.map(
        wished((customerId) => Registration.authCode({ customerId, id })),
        shown,
      ),
    setAutoRenew: ({ params, payload }) => changeOwn(Domains.setAutoRenew(params.id, payload.isAutomatic)),
  }),
);

/** Has something done at the registrar of a domain, whoever its customer is. */
const at = <A, E, R>(id: DomainId, run: (subject: Registration.Subject) => Effect.Effect<A, E, R>) =>
  explained(Effect.flatMap(inquiry(Domains.subjectOf(id)), run));

export const StaffDomainsLive = HttpApiBuilder.group(Api, "staffDomains", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Domains.staffList(query)),
    get: ({ params }) => inquiry(Domains.staffView(params.id)),
    edit: ({ params, payload }) => operation(Domains.withOwnerOf(params.id)(Domains.edit(params.id, payload))),
    handOver: ({ params, payload }) => operation(Holdings.giveDomain(params.id, payload.customerId)),
    remove: ({ params }) => operation(Domains.withOwnerOf(params.id)(Domains.remove(params.id))),
    work: ({ params, payload }) => at(params.id, (subject) => Registration.run(subject, payload.work)),
    information: ({ params }) => at(params.id, Registration.information),
    setNameservers: ({ params, payload }) =>
      at(params.id, (subject) => Registration.setNameservers(subject, payload.nameservers)),
    setLock: ({ params, payload }) => at(params.id, (subject) => Registration.setLock(subject, payload.isLocked)),
    showAuthCode: ({ params }) => Effect.map(at(params.id, Registration.authCode), shown),
    setAutoRenew: ({ params, payload }) =>
      operation(Domains.withOwnerOf(params.id)(Domains.setAutoRenew(params.id, payload.isAutomatic))),
  }),
);
