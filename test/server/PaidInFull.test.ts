import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { HostName } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Domains from "#server/Domains";
import * as Hosted from "#server/Hosted";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as Services from "#server/Services";
import * as Usage from "#server/Usage";

import * as World from "../support/world.ts";

/** A machine for example.com that runs on, although nothing more is to be paid for it. */
const paidInFull = Effect.gen(function* () {
  yield* World.setDay("2025-03-03");
  const machine = yield* World.runningMachine;
  const { nextDue } = yield* World.serviceNow(machine.id);
  yield* World.onAccount(
    machine.customerId,
    Effect.gen(function* () {
      yield* Services.update(machine.id, { completesOn: nextDue });
      yield* Services.reconcile({ id: machine.id, status: "active" }, null);
    }),
  );
  const service = yield* World.serviceNow(machine.id);
  World.isWith(service, { status: "completed", domain: "example.com" });
  return service;
});

layer(World.layer, { buildPerTest: true })("A service that is paid in full", (test) => {
  test.effect("is measured and looked at like any other that runs", () =>
    Effect.gen(function* () {
      const { id } = yield* paidInFull;
      assert.strictEqual(yield* World.dailyWork, 0);
      yield* World.work;
      const today = CalendarDate.make("2025-03-03");
      assert.lengthOf(yield* Usage.during(id, { from: today, until: today }), 1);
      assert.lengthOf((yield* inquiry(Reports.view("usage", {}))).rows, 1);
      const { entries } = yield* inquiry(Hosted.list({}));
      assert.deepStrictEqual(
        Array.map(entries, ({ domain, serviceId }) => [domain, serviceId]),
        [["example.com", id]],
      );
    }),
  );

  test.effect("has the name servers that are proposed for its domain", () =>
    Effect.gen(function* () {
      const { customerId, serverId } = yield* paidInFull;
      assert(serverId !== null);
      const nameservers = [HostName.make("ns1.example.net"), HostName.make("ns2.example.net")];
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.servers).set({ nameservers }).where(eq(tables.servers.id, serverId)),
        ),
      );
      yield* World.order(customerId, { domains: [World.cartDomain("example.com")] });
      const domain = yield* World.onlyDomain;
      const view = yield* inquiry(ofAccount(customerId)(Domains.view(domain.id)));
      assert.deepStrictEqual(view.hostNameservers, nameservers);
    }),
  );
});
