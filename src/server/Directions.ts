/** Where a domain that somebody has elsewhere has to lead for a product, told before it is ordered. */
import { Array, Effect, Option, Order, Result } from "effect";
import * as NetAddress from "effect/net/NetAddress";

import type { ProductId } from "#domain/Ids";
import type { DomainDirection } from "#domain/Store";
import type { HostName } from "#domain/Text";
import { SoldProductStatus } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as Hosted from "./Hosted.ts";
import * as Limits from "./Limits.ts";
import { asked, inquiry, Office } from "./Operation.ts";
import * as PanelChoices from "./PanelChoices.ts";
import * as Provisioning from "./Provisioning.ts";

/** Each question asks the name servers of others. */
const questions: Limits.Limit = { limit: 60, window: "1 minute" };

/** What all of them say alike, as nobody knows yet which of them it will be. */
const shared = <A>(all: ReadonlyArray<ReadonlyArray<A>>): ReadonlyArray<A> => {
  const [one = [], ...others] = Array.dedupe(all);
  return Array.isReadonlyArrayEmpty(others) ? one : [];
};

/** Nobody waits longer for name servers that do not answer. */
const soon = <A, E, R>(found: Effect.Effect<Option.Option<A>, E, R>) =>
  Effect.timeoutOrElse(found, { duration: "5 seconds", orElse: () => Effect.succeedNone });

/** Which name servers and which address a domain needs for a product. Either is empty as long as nobody can tell. */
const targetsOf = Effect.fnUntraced(function* (id: ProductId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const product = yield* asked(
    read.query.products.findFirst({
      where: { id, status: { in: [...SoldProductStatus.literals] } },
      columns: { module: true, moduleSettings: true, serverGroup: true },
    }),
  );
  const servers = yield* Provisioning.serversFor(product);
  const { nameservers } = settings;
  return {
    NS: Array.isReadonlyArrayEmpty(servers)
      ? nameservers
      : shared(
          Array.map(servers, (server) =>
            Array.isReadonlyArrayEmpty(server.nameservers) ? nameservers : server.nameservers,
          ),
        ),
    A: (yield* PanelChoices.hasOwnAddress(product))
      ? []
      : shared(
          Array.map(servers, ({ ip }) =>
            Result.match(NetAddress.ipv4FromString(ip), {
              onFailure: () => [],
              onSuccess: (address) => [NetAddress.formatIp(address)],
            }),
          ),
        ),
  };
});

export const directions = Effect.fn("Directions.directions")(function* (id: ProductId, name: HostName) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["directions", Limits.visitorOf(ip)], questions);
  const targets = yield* inquiry(targetsOf(id));
  yield* beyond;
  const found = yield* Effect.all(
    { NS: soon(Hosted.nameserversOf(name)), A: soon(Hosted.ipv4Of(name)) },
    { concurrency: 2 },
  );
  // A name below a domain has no name servers of its own, and gets none.
  const isBelow = Option.exists(found.NS, Array.isReadonlyArrayEmpty);
  return Array.flatMap(["NS", "A"] as const, (type): ReadonlyArray<DomainDirection> => {
    const target = Array.map(targets[type], (text): string => text);
    return Array.isReadonlyArrayNonEmpty(target) && !(type === "NS" && isBelow)
      ? [
          {
            type,
            now: Option.getOrNull(Option.map(found[type], (said) => Array.sort(said, Order.String))),
            target,
          },
        ]
      : [];
  });
});
