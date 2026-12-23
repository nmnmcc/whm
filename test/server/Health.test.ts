import { assert, layer } from "@effect/vitest";
import { Array, type Context, DateTime, Duration, Effect, Layer, Redacted, Struct } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { stepsLeft } from "#domain/Health";
import { DailyRunId } from "#domain/Ids";
import { usualDelivery } from "#domain/Templates";
import { Email } from "#domain/Text";
import * as Queue from "#server/database/Queue";
import * as Failures from "#server/Failures";
import { Footing } from "#server/Footing";
import * as Health from "#server/Health";
import { Jobs } from "#server/Jobs";
import * as Modules from "#server/Modules";
import { inquiry, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Staff from "#server/Staff";
import * as Templates from "#server/Templates";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const findings = Effect.map(inquiry(Health.state), Struct.get("findings"));
const runId = DailyRunId.make("0194a5b0-0000-7000-8000-000000000001");
const log = (module: string, response: string) =>
  Modules.log(Modules.nothing, { module, action: "ping", request: "", response, failed: response !== "" });

layer(World.layer, { buildPerTest: true })("The health of wsctl", (test) => {
  test.effect("is as good as what it depends on", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const before = yield* inquiry(Health.state);
      assert.match(before.program.database, /^\d+\.\d+/);
      assert.isAbove(before.vitals.databaseBytes, 0);
      assert.isEmpty(before.findings);

      yield* Desk.addAdmin("Ada");
      // What answered the last time is well again, and a refusal is an answer.
      yield* log("cpanel", "Unreachable: No answer.");
      yield* log("cpanel", "");
      yield* log("plesk", "Refused: No such plan.");
      yield* log("namesilo", "Unreachable: No answer.");
      yield* log("namesilo", "Unreachable: No answer.");
      // The log has the time of the database, not that of the test.
      yield* sql`update module_logs set created_at = '2025-01-15'`;
      assert.deepStrictEqual(yield* findings, [
        { _tag: "SystemSilent", module: "namesilo", calls: 2 },
        { _tag: "OneStepOnly", admins: 1 },
      ]);

      // Payment providers say themselves whether they are for tests, as their plugins test.
      yield* operation(
        Modules.saveRegistrar({
          name: "namesilo",
          enabled: true,
          settings: { apiKey: Redacted.make("key"), sandbox: true },
        }),
      );
      yield* operation(Failures.record({ _tag: "Daily", runId }, "", { _tag: "Elsewhere", detail: "" }));
      assert.deepStrictEqual(Array.map(yield* findings, Struct.get("_tag")), [
        "WorkFailed",
        "SystemSilent",
        "TestMode",
        "OneStepOnly",
      ]);

      yield* sql`update admins set created_at = '2025-01-15'`;
      yield* World.setDay("2025-01-18");
      assert.deepInclude(yield* findings, { _tag: "DailyWorkLate", endedAt: null });
    }),
  );

  test.effect("is only as good as the machines around it", () =>
    Effect.gen(function* () {
      const from = Email.make("billing@example.com");
      const found = (ground: Partial<Context.Service.Shape<typeof Footing>>) =>
        inquiry(Health.state).pipe(
          Effect.provideService(Footing, {
            commit: null,
            disk: Effect.succeed({ free: 10, size: 100 }),
            mailServer: Effect.succeed({ address: "mail.example.com:587", from, trouble: null }),
            lacking: () => Effect.succeedSome([]),
            isProxyKnown: true,
            clockLead: Effect.succeed(-59.4),
            ...ground,
          }),
        );
      const well = yield* found({});
      assert.isEmpty(well.findings);
      assert.includeMembers(
        [...well.fine],
        ["DiskFull", "MailServerClosed", "SenderUnproven", "ProxyUnknown", "ClocksApart"],
      );
      // What nobody has done yet cannot be well.
      assert.notInclude(well.fine, "BackupLate");

      const senderAddress = Email.make("news@offers.example");
      yield* operation(Templates.deliver("Welcome", { ...usualDelivery, senderAddress, files: [] }, []));
      const bad = yield* found({
        disk: Effect.succeed({ free: 9, size: 100 }),
        mailServer: Effect.succeed({ address: "mail.example.com:587", from, trouble: "Refused: No." }),
        lacking: (domain) =>
          domain === "offers.example" ? Effect.succeedSome(["DMARC" as const]) : Effect.succeedNone,
        isProxyKnown: false,
        clockLead: Effect.succeed(-3600),
      });
      assert.deepStrictEqual(bad.findings, [
        { _tag: "DiskFull", free: 9, size: 100 },
        { _tag: "MailServerClosed", address: "mail.example.com:587", detail: "Refused: No." },
        { _tag: "SenderUnproven", domain: "offers.example", lacks: ["DMARC"] },
        { _tag: "ProxyUnknown" },
        { _tag: "ClocksApart", seconds: 3600 },
      ]);
      assert.notInclude(bad.fine, "SenderUnproven");
    }),
  );

  // What tests use in place of the queue knows no time, so this one takes the real one.
  test.layer(Layer.provide(Jobs.layer, Queue.layer))((real) => {
    real.effect("is bad if nobody does the jobs", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const jobs = yield* Jobs;
        yield* jobs.offer({ _tag: "Daily", runId });
        yield* jobs.offer({ _tag: "Daily", runId });
        assert.deepStrictEqual(yield* jobs.backlog, { jobs: 2, late: null });
        const [first] = yield* sql<{ id: string }>`select id from jobs order by sequence limit 1`;
        yield* sql`update jobs set visible_at = now() - interval '3 hours' where id = ${first?.id ?? ""}`;
        const { late } = yield* jobs.backlog;
        assert.strictEqual(late?.jobs, 1);
        assert(late !== null);
        const age = DateTime.distance(late.since, DateTime.nowUnsafe());
        assert.approximately(Duration.toMinutes(age), 180, 2);
        // One that is being done is not late.
        yield* sql`update jobs set acquired_at = now()`;
        assert.isNull((yield* jobs.backlog).late);
      }),
    );
  });

  test.effect("warns of a key a week before it ends, and until it is gone", () =>
    Effect.gen(function* () {
      const adminId = yield* Desk.addAdmin("Ada");
      const key = { permissions: ["customers" as const], networks: [] };
      const { id } = yield* operation(Staff.addKey(adminId, { ...key, description: "Shop", days: 30 }));
      yield* operation(Staff.addKey(adminId, { ...key, description: "Accounting", days: null }));
      const expiresAt = DateTime.add(yield* DateTime.now, { days: 30 });
      const keys = Effect.map(
        findings,
        Array.filter(({ _tag }) => _tag === "KeyEnding"),
      );
      const about = { _tag: "KeyEnding", name: "Shop", owner: "Ada", expiresAt } as const;

      yield* TestClock.adjust(Duration.subtract(Duration.days(23), Duration.seconds(1)));
      assert.isEmpty(yield* keys);
      yield* TestClock.adjust("1 second");
      assert.deepStrictEqual(yield* keys, [{ ...about, hasEnded: false }]);
      yield* TestClock.adjust("7 days");
      assert.deepStrictEqual(yield* keys, [{ ...about, hasEnded: true }]);
      yield* operation(Staff.removeKey(id));
      assert.isEmpty(yield* keys);
    }),
  );

  test.effect("is not asked for before customers can come, which takes some steps", () =>
    Effect.gen(function* () {
      const left = Effect.map(inquiry(Health.firstSteps), stepsLeft);
      const settings = { keepMethods: false, publishableKey: "" };
      yield* operation(Payments.saveGateway({ name: "stripe", enabled: false, settings }));
      assert.deepStrictEqual(yield* left, ["company", "payment", "product"]);
      yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* World.setRules({
        companyEmail: Email.make("office@example.com"),
        companyAddress: {
          country: "US",
          area: "",
          locality: "New York",
          district: "",
          postcode: "10001",
          sortingCode: "",
          lines: ["1 Main Street"],
        },
      });
      yield* operation(
        Payments.saveGateway({
          name: "banktransfer",
          enabled: true,
          settings: { instructions: { en: "Send it to us." } },
        }),
      );
      assert.isEmpty(yield* left);
    }),
  );
});
