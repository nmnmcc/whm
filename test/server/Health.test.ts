import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Layer, Redacted, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { CalendarDate } from "#domain/CalendarDate";
import { isRequired } from "#domain/Health";
import { CustomerId } from "#domain/Ids";
import { Email } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Health from "#server/Health";
import { Jobs } from "#server/Jobs";
import * as Modules from "#server/Modules";
import { inquiry, operation } from "#server/Operation";
import { queue } from "#server/Program";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const findings = Effect.map(inquiry(Health.state), Struct.get("findings"));
const day = CalendarDate.make("2025-01-15");
const log = (module: string, response: string) =>
  Modules.log({ module, action: "ping", request: "", response, failed: response !== "" });

layer(World.layer, { buildPerTest: true })("The health of wsctl", (test) => {
  test.effect("is as good as what it depends on", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const before = yield* inquiry(Health.state);
      assert.match(before.vitals.database, /^\d+\.\d+/);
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

      yield* operation(
        Modules.saveGateway({
          name: "stripe",
          enabled: true,
          settings: {
            keepMethods: true,
            publishableKey: "",
            secretKey: Redacted.make("sk_test_1"),
            webhookSecret: Redacted.make("whsec_1"),
          },
        }),
      );
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.failures).values({
            job: { _tag: "Daily", day: day },
            subject: "",
            trouble: { _tag: "Elsewhere", detail: "" },
          }),
        ),
      );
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

  // What tests use in place of the queue knows no time, so this one takes the real one.
  test.layer(Layer.provide(Jobs.layer, queue))((real) => {
    real.effect("is bad if nobody does the jobs", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const jobs = yield* Jobs;
        yield* jobs.offer({ _tag: "Daily", day: day });
        yield* jobs.offer({ _tag: "Daily", day: day });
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

    real.effect("can forget the jobs that name something, or have them name another", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const jobs = yield* Jobs;
        yield* sql`delete from jobs`;
        const one = CustomerId.make("01940000-4a55-7a57-9a53-0a6f0f8a1d01");
        const other = CustomerId.make("01940000-4a55-7a57-9a53-0a6f0f8a1d02");
        const left = Effect.map(
          sql<{ customer: string }>`select element::jsonb ->> 'customerId' as customer from jobs order by sequence`,
          Array.map(Struct.get("customer")),
        );
        yield* jobs.offer({ _tag: "TaxId", customerId: one, number: "XI123456789" });
        yield* jobs.offer({ _tag: "TaxId", customerId: other, number: "XI987654321" });
        yield* jobs.redirect(one, other);
        assert.deepStrictEqual(yield* left, [other, other]);
        yield* jobs.drop([one, "XI123456789"]);
        assert.deepStrictEqual(yield* left, [other]);
        yield* jobs.drop([other]);
        assert.deepStrictEqual(yield* left, []);
      }),
    );
  });

  test.effect("is not asked for before customers can come, which takes some steps", () =>
    Effect.gen(function* () {
      const left = Effect.map(inquiry(Health.firstSteps), (steps) =>
        Array.map(
          Array.filter(steps, ({ isDone, step }) => !isDone && isRequired(step)),
          Struct.get("step"),
        ),
      );
      const settings = { keepMethods: false, publishableKey: "" };
      yield* operation(Modules.saveGateway({ name: "stripe", enabled: false, settings }));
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
        Modules.saveGateway({
          name: "banktransfer",
          enabled: true,
          settings: { instructions: { en: "Send it to us." } },
        }),
      );
      assert.isEmpty(yield* left);
    }),
  );
});
