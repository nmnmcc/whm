/**
 * What the payment providers hold for the operator. Each is asked at most
 * once a quarter of an hour, unless staff ask for it anew. What it told the
 * last time stays when it does not answer.
 */
import { Array, DateTime, Duration, Effect, HashMap, Option, Struct } from "effect";

import type { Holdings, ProvidersHoldings } from "#domain/Balances";
import type { GatewayName } from "#domain/Modules";

import { Actor, system } from "./Actor.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { inquiry, operation } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { ofName } from "./Reference.ts";
import { permitted } from "./Staff.ts";

/** How long an answer is good for. Without one, whatever is wrong may have been put right meanwhile. */
const ages = { told: Duration.minutes(15), untold: Duration.minutes(1) } as const;

/** Keeps what a provider has answered. Without an answer, what it told before stays. */
const keep = (gateway: GatewayName, asked: { readonly holdings: Holdings } | { readonly problem: string }) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const askedAt = yield* DateTime.now;
      const answer = { askedAt, ...("problem" in asked ? asked : { ...asked, toldAt: askedAt, problem: null }) };
      yield* writer
        .insert(tables.providerBalances)
        .values({ gateway, ...answer })
        .onConflictDoUpdate({ target: tables.providerBalances.gateway, set: answer });
    }),
    // It is no work of whoever looks, who may be allowed to change nothing.
  ).pipe(Effect.provideService(Actor, system));

/** Asks a provider that can tell its balances. One whose settings do not work tells nothing either. */
const ask = Effect.fn("Balances.ask")((gateway: GatewayName) =>
  Modules.gateway(gateway).pipe(
    Effect.flatMap(({ balance }) =>
      balance === undefined
        ? Effect.succeedNone
        : Effect.asSome(balance.pipe(Modules.logged(gateway, "balance", "", Modules.nothing))),
    ),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (holdings) => keep(gateway, { holdings }),
      }),
    ),
    Effect.catchTag("ModuleError", ({ detail }) => keep(gateway, { problem: detail })),
  ),
);

const askAll = Effect.forEach(ask, { concurrency: "unbounded", discard: true });

const none: Holdings = { balances: [], movements: [] };

/** What a payment, a dispute or a movement is called among those of all providers. */
const nameOf = ({ gateway, reference }: { readonly gateway: GatewayName | null; readonly reference: string }) =>
  `${gateway} ${reference}`;

const tell = Effect.fnUntraced(function* (names: ReadonlyArray<GatewayName>) {
  const { read } = yield* Database;
  const may = yield* permitted;
  const found = yield* read.query.providerBalances.findMany({ where: { gateway: { in: [...names] } } });
  // In the order in which customers see them.
  const kept = Array.flatMap(names, (name) => Array.filter(found, ({ gateway }) => gateway === name));
  const movements = Array.flatMap(kept, ({ gateway, holdings }) =>
    Array.map((holdings ?? none).movements, (movement) => ({ gateway, ...movement })),
  );
  const meant = {
    columns: { id: true as const, gateway: true as const, reference: true as const },
    where: { gateway: { in: [...names] }, reference: { in: Array.map(movements, Struct.get("reference")) } },
    with: { customer: ofName },
  };
  const payments = yield* read.query.transactions.findMany(meant);
  const disputes = may("billing.disputes") ? yield* read.query.disputes.findMany(meant) : [];
  type Source = ProvidersHoldings["movements"][number]["source"];
  const known = HashMap.fromIterable<string, Source>([
    ...Array.map(
      payments,
      (each) => [nameOf(each), { _tag: "Payment" as const, id: each.id, customer: each.customer }] as const,
    ),
    ...Array.map(
      disputes,
      (each) => [nameOf(each), { _tag: "Dispute" as const, id: each.id, customer: each.customer }] as const,
    ),
  ]);
  return {
    providers: Array.map(kept, ({ gateway, holdings, problem, toldAt }) => ({
      gateway,
      told: holdings === null || toldAt === null ? null : { at: toldAt, balances: holdings.balances },
      problem,
    })),
    movements: Array.map(movements, (each) => ({
      ...each,
      source: Option.getOrNull(HashMap.get(known, nameOf(each))),
    })),
  } satisfies ProvidersHoldings;
});

/** What the providers that are switched on hold, as they told it lately. */
export const list = Effect.gen(function* () {
  // How old an answer may be is not in the database.
  yield* beyond;
  const names = yield* inquiry(Payments.available);
  const now = yield* DateTime.now;
  const recent = yield* inquiry(
    Database.use(({ read }) =>
      read.query.providerBalances.findMany({ columns: { askedAt: true, gateway: true, problem: true } }),
    ),
  );
  const isRecent = ({ askedAt, problem }: (typeof recent)[number]) =>
    DateTime.isLessThan(now, DateTime.addDuration(askedAt, problem === null ? ages.told : ages.untold));
  yield* askAll(Array.difference(names, Array.map(Array.filter(recent, isRecent), Struct.get("gateway"))));
  return yield* inquiry(tell(names));
}).pipe(Effect.withSpan("Balances.list"));

/** Asks every provider now, whenever it was asked before. */
export const refresh = Effect.flatMap(inquiry(Payments.available), askAll).pipe(Effect.withSpan("Balances.refresh"));
