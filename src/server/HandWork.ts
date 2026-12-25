/**
 * Services whose product has no panel are set up by staff. When wsctl does
 * something to one in its records that staff did not do themselves, such as
 * setting it up after a payment, it tells them by a ticket in the department
 * that the operator chose.
 */
import { Effect, Predicate } from "effect";

import type { HandAction } from "#domain/Activity";
import { companyCountry } from "#domain/Settings";

import { Actor, asCustomer } from "./Actor.ts";
import { Account, Office, officeWording } from "./Operation.ts";
import * as Services from "./Services.ts";
import * as Support from "./Support.ts";
import { wordingFor } from "./Wording.ts";

/** Asks staff to do by hand what was done to the service in the records. Runs under the lock of its account. */
export const ask = Effect.fn("HandWork.ask")(function* (service: Services.Service, action: HandAction) {
  const { settings } = yield* Office;
  const actor = yield* Actor;
  // What staff do on their own pages they see to themselves.
  if (Predicate.isNull(settings.handWork) || (actor._tag === "Admin" && !asCustomer(actor))) return;
  const { customer } = yield* Account;
  const { service: name } = yield* Services.reference(service);
  const customerWords = wordingFor(
    { language: customer.language, region: customer.address?.country ?? companyCountry(settings), timeZone: null },
    settings,
  );
  const officeWords = yield* officeWording;
  yield* Support.openWork({
    departmentId: settings.handWork,
    serviceId: service.id,
    priority: "medium",
    subject: customerWords.messages.handWork.subject(action, name),
    message: officeWords.messages.handWork.note,
  });
});
