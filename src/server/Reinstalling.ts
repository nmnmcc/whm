/** Machines are made anew: which systems and which keys their customers can choose for that. */
import { Array, Effect, Equal, HashSet, Option, Predicate, Struct } from "effect";

import { Refused } from "#domain/Errors";
import type { Reinstallation, ReinstallOffer } from "#domain/Machines";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { refuse } from "./Ledger.ts";
import * as Machines from "./Machines.ts";
import { Account, inquiry, known, ofAccount } from "./Operation.ts";
import * as PanelChoices from "./PanelChoices.ts";
import * as Pricing from "./Pricing.ts";
import type { Subject } from "./Provisioning.ts";
import * as Services from "./Services.ts";
import * as SshKeys from "./SshKeys.ts";

/**
 * The systems that a machine can have without a change of what it costs: its own, and those that cost the same in its
 * cycle.
 */
const systemOf = Effect.fnUntraced(function* (service: Services.Service) {
  const { customer } = yield* Account;
  if (Predicate.isNull(service.productId)) return null;
  const product = yield* known(Pricing.findProduct(service.productId, customer.currency));
  const systems = yield* PanelChoices.systemsOf(product);
  const option = Array.findFirst(
    Array.flatMap(product.optionGroups, Struct.get("options")),
    ({ kind, moduleKey }) => kind === "select" && Array.contains(systems, moduleKey),
  );
  if (Option.isNone(option)) return null;
  const { hidden, name, values } = option.value;
  const chosen = HashSet.fromIterable(Array.map(service.choices, Struct.get("value")));
  const own = Array.findFirst(values, ({ id }) => HashSet.has(chosen, id));
  const feesOf = ({ prices }: (typeof values)[number]) =>
    Option.getOrElse(Pricing.feesIn(prices, service.cycle), () => Pricing.free);
  const fees = Option.match(own, { onNone: () => Pricing.free, onSome: feesOf });
  const isOffered = (value: (typeof values)[number]) =>
    HashSet.has(chosen, value.id) || (!hidden && !value.hidden && Equal.equals(feesOf(value), fees));
  return {
    name,
    value: Option.getOrNull(Option.map(own, Struct.get("id"))),
    values: Array.map(Array.filter(values, isOffered), Struct.pick(["id", "name"])),
  };
});

/** The keys that get into the machines of an account, that of this one first. */
const keysOf = Effect.fnUntraced(function* (service: Services.Service) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const product = (yield* Services.productOf(service)) ?? null;
  if (Predicate.isNull(product) || !(yield* PanelChoices.takesKey(product))) return null;
  const machines = yield* read.query.services.findMany({
    where: {
      customerId: customer.id,
      status: { in: [...LiveServiceStatus.literals] },
      sshKey: { isNotNull: true },
    },
    columns: { sshKey: true },
    orderBy: { id: "asc" },
  });
  const keys = Array.filter(Array.map([service, ...machines], Struct.get("sshKey")), Predicate.isNotNull);
  return yield* Effect.forEach(Array.dedupe(keys), SshKeys.named);
});

/** What the customer of a machine can choose when it is made anew. */
export const offer = Effect.fn("Reinstalling.offer")(function* (service: Services.Service) {
  return { system: yield* systemOf(service), keys: yield* keysOf(service) } satisfies ReinstallOffer;
});

/** Makes a machine anew. What was on its disks is lost, and what was chosen for it is what it has from then on. */
export const reinstall = Effect.fn("Reinstalling.reinstall")(function* (
  subject: Subject,
  { sshKey, system: wanted }: Reinstallation,
) {
  const { keys, system } = yield* inquiry(
    ofAccount(subject.customerId)(Effect.flatMap(Services.serviceOf(subject.id), offer)),
  );
  if (keys === null && sshKey !== null) return yield* new Refused({ rule: "field_unknown", part: "sshKey" });
  const offered = HashSet.fromIterable(Array.map(system?.values ?? [], Struct.get("id")));
  if (wanted !== null && !HashSet.has(offered, wanted)) return yield* refuse("option_value_not_offered");
  return yield* Machines.act(subject, "reinstall", ({ choices }) => ({
    sshKey,
    choices:
      wanted === null
        ? choices
        : [...Array.filter(choices, ({ value }) => !HashSet.has(offered, value)), { value: wanted, quantity: 1 }],
  }));
});
