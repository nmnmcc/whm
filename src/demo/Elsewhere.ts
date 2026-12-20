/**
 * The other systems that whm speaks to, as the demo plays them: a panel, a
 * registrar and a payment processor. They remember what they were told in the
 * same database, so that a world that was put away comes back as a whole.
 */
import { Context, DateTime, Effect, Hash, Layer, Option, Redacted, Schema, String, Struct } from "effect";
import { KeyValueStore } from "effect/persistence";

import { Amount } from "#domain/Amount";
import { InvoiceId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { addressIn } from "#domain/Site";
import type { HostName } from "#domain/Text";
import * as Gateway from "#server/modules/Gateway";
import { banktransfer } from "#server/modules/gateways/BankTransfer";
import { type ModuleError, refused } from "#server/modules/ModuleError";
import * as Panel from "#server/modules/Panel";
import * as Registrar from "#server/modules/Registrar";
import { Registries } from "#server/modules/Registries";
import { Site } from "#server/Site";

import { play, RegisteredDomain, registrarsOf, registriesOf } from "./Registry.ts";

/** A hosting account at the panel. */
const PanelAccount = Schema.Struct({ plan: Schema.String, isSuspended: Schema.Boolean });

/** What a customer is to pay on the page of the processor, or has paid there. */
const Bill = Schema.Struct({
  invoiceId: InvoiceId,
  number: Schema.String,
  amount: Money,
  returnUrl: Schema.URLFromString,
  cancelUrl: Schema.URLFromString,
  isPaid: Schema.Boolean,
});

const make = Effect.gen(function* () {
  const all = yield* KeyValueStore.KeyValueStore;
  const named = <S extends Schema.Constraint>(name: string, schema: S) =>
    KeyValueStore.toSchemaStore(KeyValueStore.prefix(all, `${name}:`), schema);
  return {
    accounts: named("account", PanelAccount),
    domains: named("domain", RegisteredDomain),
    bills: named("bill", Bill),
  };
});

/** What the other systems know. */
export class Elsewhere extends Context.Service<Elsewhere, Effect.Success<typeof make>>()("whm/demo/Elsewhere") {
  static readonly layer = Layer.effect(this, make).pipe(Layer.provide(KeyValueStore.layerSql({ table: "elsewhere" })));
}

/** Pays a bill, as someone does on the page of the processor. Answers where they go from there. */
export const pay = Effect.fnUntraced(function* (invoiceId: string) {
  const { bills } = yield* Elsewhere;
  const bill = yield* Effect.orDie(bills.modify(invoiceId, (before) => ({ ...before, isPaid: true })));
  return Option.map(bill, ({ returnUrl }) => returnUrl);
});

/** The pages of the other systems, which belong to the demo and not to whm. */
export const path = {
  panel: (username: string) => `/elsewhere/panel/${username}` as const,
  bill: (id: string) => `/elsewhere/bill/${id}` as const,
};

const known = <A, E, R>(found: Effect.Effect<Option.Option<A>, E, R>): Effect.Effect<A, ModuleError, R> =>
  Effect.flatMap(
    Effect.orDie(found),
    Option.match({ onNone: () => refused("There is no such thing here."), onSome: Effect.succeed }),
  );

const panels = Effect.map(Effect.all([Elsewhere, Site]), ([{ accounts }, { url }]) => {
  const change = (username: string, values: Partial<typeof PanelAccount.Type>) =>
    Effect.flatMap(known(accounts.get(username)), (account) =>
      Effect.orDie(accounts.set(username, { ...account, ...values })),
    );
  const panelOf = (plan: string): Panel.Panel => ({
    create: ({ options, username }) =>
      accounts
        .set(username, { plan: options["package"] ?? plan, isSuspended: false })
        .pipe(Effect.orDie, Effect.as({ username, data: {} })),
    suspend: ({ username }) => change(username, { isSuspended: true }),
    unsuspend: ({ username }) => change(username, { isSuspended: false }),
    terminate: ({ username }) => Effect.orDie(accounts.remove(username)),
    change: ({ options, username }) => change(username, { plan: options["package"] ?? plan }),
    setPassword: ({ username }) => Effect.asVoid(known(accounts.get(username))),
    usage: ({ username }) =>
      Effect.succeed({
        // It differs between accounts, and stays the same for each.
        diskMegabytes: 400 + (Math.abs(Hash.string(username)) % 4000),
        diskLimit: 10_240,
        trafficMegabytes: null,
        trafficLimit: null,
      }),
    login: ({ username }) => Effect.succeed(new URL(addressIn({ url: url.href }, path.panel(username)))),
  });
  const definition = {
    usernameLength: 8,
    reservedPrefixes: ["test"],
    test: () => Effect.void,
  };
  return Panel.Panels.of({
    cpanel: Panel.define("cpanel", { ...definition, open: (_, settings) => panelOf(settings.package) }),
    directadmin: Panel.define("directadmin", { ...definition, open: (_, settings) => panelOf(settings.package) }),
    plesk: Panel.define("plesk", { ...definition, open: (_, settings) => panelOf(settings.plan) }),
    proxmox: Panel.define("proxmox", { ...definition, open: (_, settings) => panelOf(settings.guest) }),
  });
});

/** For how many days a domain is on its way from another registrar. */
const journey = 5;
/** Names as short as this were all taken long ago. */
const longestTaken = 4;

const registry = Effect.map(Elsewhere, ({ domains }) => ({
  get: (name: HostName) => Effect.orDie(domains.get(name)),
  put: (name: HostName, domain: RegisteredDomain) => Effect.orDie(domains.set(name, domain)),
  heard: () => Effect.void,
  journey,
  isTaken: (name: HostName) => String.split(".")(name)[0].length <= longestTaken,
}));

/** What the processor keeps of a payment: one and a half percent. */
const feeOf = ({ amount, currency }: Money): Money => ({ currency, amount: Amount.make(Math.round(amount * 0.015)) });

const gateways = Effect.map(Effect.all([Elsewhere, Site, banktransfer]), ([{ bills }, { url }, transfer]) => {
  const gateway: Gateway.Gateway = {
    checkout: (payable) =>
      bills
        .set(payable.invoiceId, {
          ...Struct.pick(payable, ["invoiceId", "number", "amount", "returnUrl", "cancelUrl"]),
          isPaid: false,
        })
        .pipe(
          Effect.orDie,
          Effect.as({ _tag: "Redirect", url: new URL(addressIn({ url: url.href }, path.bill(payable.invoiceId))) }),
        ),
    returned: ({ customer, invoiceId }) =>
      Effect.flatMap(
        Effect.all([known(bills.get(invoiceId)), DateTime.now]),
        ([{ amount, isPaid }, now]): Effect.Effect<ReadonlyArray<Gateway.Event>, ModuleError> =>
          isPaid
            ? Effect.succeed([
                {
                  _tag: "Paid",
                  invoiceId,
                  reference: `pay_${invoiceId}`,
                  amount,
                  fee: feeOf(amount),
                  kept: {
                    token: Redacted.make(`card_${customer.id}`),
                    label: "Visa •••• 4242",
                    expires: String.slice(0, 7)(DateTime.formatIso(DateTime.add(now, { years: 4 }))),
                  },
                },
              ])
            : refused("The payment was not made."),
      ),
    charge: ({ amount, invoiceId }) =>
      Effect.succeed([
        { _tag: "Paid", invoiceId, reference: `charge_${invoiceId}`, amount, fee: feeOf(amount), kept: null },
      ]),
    refund: (payment, amount, key) =>
      Effect.succeed([{ _tag: "Refunded", payment, reference: `refund_${key}`, amount }]),
    forget: () => Effect.void,
  };
  return Gateway.Gateways.of({
    banktransfer: transfer,
    paypal: Gateway.define("paypal", () => gateway),
    stripe: Gateway.define("stripe", () => gateway),
  });
});

/** Every system that whm knows how to speak to. */
export const layer = Layer.mergeAll(
  Layer.effect(Panel.Panels, panels),
  Layer.effect(
    Registrar.Registrars,
    Effect.map(registry, (played) => registrarsOf(play(played))),
  ),
  Layer.effect(Registries, Effect.map(registry, registriesOf)),
  Layer.effect(Gateway.Gateways, gateways),
).pipe(Layer.provideMerge(Elsewhere.layer));
