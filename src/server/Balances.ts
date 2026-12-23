/**
 * What the payment providers hold for the operator. Each is asked at most
 * once a quarter of an hour by each process, unless staff ask for it anew.
 */
import { Array, Context, DateTime, Duration, Effect, HashMap, Layer, Option, Ref } from "effect";

import type { ProviderBalances } from "#domain/Balances";
import type { GatewayName } from "#domain/Modules";

import { beyond } from "./database/Changes.ts";
import * as Modules from "./Modules.ts";
import { inquiry } from "./Operation.ts";
import * as Payments from "./Payments.ts";

const fresh = Duration.minutes(15);

/** What each provider told the last time. */
export class Told extends Context.Service<Told, Ref.Ref<HashMap.HashMap<GatewayName, ProviderBalances>>>()(
  "wsctl/server/Balances/Told",
) {
  static readonly layer = Layer.effect(this, Ref.make(HashMap.empty<GatewayName, ProviderBalances>()));
}

/** Asks a provider that can tell its balances. One whose settings do not work tells nothing either. */
const ask = Effect.fnUntraced(function* (gateway: GatewayName) {
  const askedAt = yield* DateTime.now;
  return yield* Modules.gateway(gateway).pipe(
    Effect.flatMap(({ balance }) =>
      balance === undefined
        ? Effect.succeedNone
        : balance.pipe(
            Modules.logged(gateway, "balance", "", Modules.nothing),
            Effect.map((balances) => Option.some<ProviderBalances>({ _tag: "Told", gateway, askedAt, balances })),
          ),
    ),
    Effect.catchTag("ModuleError", ({ detail }) =>
      Effect.succeedSome<ProviderBalances>({ _tag: "Untold", gateway, askedAt, problem: detail }),
    ),
  );
});

/** What the providers that are switched on hold, as they told it lately. */
export const list = Effect.gen(function* () {
  // Nothing in the database tells when this changes.
  yield* beyond;
  const told = yield* Told;
  const now = yield* DateTime.now;
  const known = yield* Ref.get(told);
  const names = yield* inquiry(Payments.available);
  const all = yield* Effect.forEach(names, (gateway) =>
    Option.match(
      Option.filter(HashMap.get(known, gateway), ({ askedAt }) =>
        DateTime.isLessThan(now, DateTime.addDuration(askedAt, fresh)),
      ),
      {
        onSome: (last) => Effect.succeedSome(last),
        onNone: () =>
          Effect.tap(ask(gateway), (asked) =>
            Option.match(asked, {
              onNone: () => Effect.void,
              onSome: (balances) => Ref.update(told, HashMap.set(gateway, balances)),
            }),
          ),
      },
    ),
  );
  return Array.getSomes(all);
}).pipe(Effect.withSpan("Balances.list"));

/** Forgets what the providers told, so that they are asked again. */
export const forget = Effect.flatMap(Told, (told) => Ref.set(told, HashMap.empty()));
