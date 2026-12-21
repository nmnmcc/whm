import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { isRecurring } from "#domain/Cycle";
import { agree } from "#domain/Discount";
import { Forbidden } from "#domain/Errors";
import { type HoldingsOrder, HoldingsWork, needOfWork } from "#domain/Holdings";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { grants } from "#domain/Permission";

import * as Domains from "../Domains.ts";
import { refuse } from "../Ledger.ts";
import { operation, withAccount } from "../Operation.ts";
import * as Provisioning from "../Provisioning.ts";
import * as Registration from "../Registration.ts";
import * as Services from "../Services.ts";
import * as Several from "../Several.ts";
import * as Upgrades from "../Upgrades.ts";
import { explained } from "./Elsewhere.ts";

const unfit = refuse("work_not_fitting");

/** Does it to a service of the customer. */
const onService = (customerId: CustomerId, wanted: HoldingsWork) => (id: ServiceId) => {
  const own = withAccount(customerId);
  const revise = <E, R>(change: (service: Services.Service) => Effect.Effect<Services.Values, E, R>) =>
    operation(
      own(
        Effect.flatMap(Services.serviceOf(id), (service) =>
          Effect.flatMap(change(service), (values) => Services.revise(service, values)),
        ),
      ),
    );
  // Only what recurs has a price for each period and a day on which it is due.
  const ofRecurring = <E, R>(change: (service: Services.Service) => Effect.Effect<Services.Values, E, R>) =>
    revise((service) => Effect.andThen(isRecurring(service.cycle) ? Effect.void : unfit, change(service)));
  // oxlint-disable-next-line effecttsgo/unnecessary-effect-gen -- Each kind of work fails and needs differently, and only a generator joins that.
  return Effect.gen(function* () {
    return yield* HoldingsWork.match(wanted, {
      ServiceStatus: ({ status }) => revise(() => Effect.succeed({ status })),
      DomainStatus: () => unfit,
      Gateway: ({ gateway }) => revise(() => Effect.succeed({ gateway })),
      Price: ({ amount }) => ofRecurring(() => Effect.succeed({ recurringAmount: agree(amount) })),
      Cycle: ({ amount, cycle }) =>
        ofRecurring((service) =>
          amount === null
            ? Effect.map(Upgrades.listedIn(service, cycle), (recurringAmount) => ({ cycle, recurringAmount }))
            : Effect.succeed({ cycle, recurringAmount: agree(amount) }),
        ),
      NextDue: ({ on }) => ofRecurring(() => Effect.succeed(Services.dueOn(on))),
      Spare: ({ until }) => revise(() => Effect.succeed({ spareUntil: until })),
      Panel: ({ work }) => explained(Provisioning.work({ customerId, id }, work)),
      Registrar: () => unfit,
      Remove: () => operation(own(Services.remove(id))),
    });
  });
};

/** Does it to a domain of the customer. */
const onDomain = (customerId: CustomerId, wanted: HoldingsWork) => (id: DomainId) => {
  const own = withAccount(customerId);
  const revise = (values: Domains.Values) =>
    operation(own(Effect.flatMap(Domains.domainOf(id), (domain) => Domains.revise(domain, values))));
  // oxlint-disable-next-line effecttsgo/unnecessary-effect-gen -- Each kind of work fails and needs differently, and only a generator joins that.
  return Effect.gen(function* () {
    return yield* HoldingsWork.match(wanted, {
      ServiceStatus: () => unfit,
      DomainStatus: ({ status }) => revise({ status }),
      Gateway: ({ gateway }) => revise({ gateway }),
      Price: ({ amount }) => revise({ recurringAmount: agree(amount) }),
      Cycle: () => unfit,
      NextDue: ({ on }) => revise(Domains.dueOn(on)),
      Spare: () => unfit,
      Panel: () => unfit,
      Registrar: ({ work }) => explained(Registration.run({ customerId, id }, work)),
      Remove: () => operation(own(Domains.remove(id))),
    });
  });
};

/** Each one is an operation by itself, so that one that refuses keeps no other from it. */
export const work = (customerId: CustomerId, { domains, services, work: wanted }: HoldingsOrder) =>
  Effect.all({
    services: Several.each(services, onService(customerId, wanted)),
    domains: Several.each(domains, onDomain(customerId, wanted)),
  });

export const HoldingsLive = HttpApiBuilder.group(Api, "holdings", (handlers) =>
  handlers.handleAll({
    work: ({ params, payload }) =>
      Effect.gen(function* () {
        const { session } = yield* CurrentStaff;
        if (!grants(session.permissions, needOfWork(payload.work))) return yield* new Forbidden();
        return yield* work(params.id, payload);
      }),
  }),
);
