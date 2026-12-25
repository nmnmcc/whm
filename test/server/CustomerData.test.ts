import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Record, Redacted, Schema, String } from "effect";

import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import type { CustomerId } from "#domain/Ids";
import * as CustomerData from "#server/CustomerData";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Invoices from "#server/Invoices";
import { operation, withAccount } from "#server/Operation";
import * as PaymentTokens from "#server/security/PaymentTokens";

import * as World from "../support/world.ts";

const Written = Schema.Struct({
  customer: Schema.String,
  parts: Schema.Record(
    Schema.String,
    Schema.Record(Schema.String, Schema.Array(Schema.Record(Schema.String, Schema.Unknown))),
  ),
});

const fileOf = (id: CustomerId, parts?: ReadonlyArray<"billing" | "profile">) =>
  Effect.map(operation(withAccount(id)(CustomerData.file({ parts: parts && Array.join(parts, ",") }))), ({ content }) =>
    new TextDecoder().decode(content),
  );

const invoiced = (id: CustomerId, amount: number) =>
  World.onAccount(
    id,
    Invoices.raise({
      lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
      due: World.begin,
    }),
  );

/** Stands for what is sealed, as only its bytes matter here. */
const sealed = (text: string) => new TextEncoder().encode(text);

layer(World.layer, { buildPerTest: true })("What is kept about a customer", (test) => {
  test.effect("is one file of the parts that are asked for, with nothing of other customers", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const other = yield* World.addCustomer("Grace Hopper");
      const own = yield* invoiced(id, 1000);
      yield* invoiced(other.id, 2000);

      const all = yield* Effect.orDie(Schema.decodeEffect(Schema.fromJsonString(Written))(yield* fileOf(id)));
      assert.deepStrictEqual(Record.keys(all.parts), [
        "profile",
        "orders",
        "services",
        "domains",
        "billing",
        "support",
        "projects",
        "mails",
        "activity",
      ]);
      assert.deepStrictEqual(
        Array.map(all.parts["billing"]?.["invoices"] ?? [], (invoice) => invoice["id"]),
        [own.id],
      );
      assert.deepStrictEqual(
        Array.map(all.parts["profile"]?.["customer"] ?? [], (customer) => customer["id"]),
        [id],
      );

      const some = yield* Effect.orDie(
        Schema.decodeEffect(Schema.fromJsonString(Written))(yield* fileOf(id, ["billing"])),
      );
      assert.deepStrictEqual(Record.keys(some.parts), ["billing"]);
    }),
  );

  test.effect("never has a secret, and the log says who took which parts", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const owner = yield* World.ownerOf(id);
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          yield* writer
            .update(tables.users)
            .set({
              passwordHash: "hash-of-the-password",
              passwordSince: yield* DateTime.now,
              totpSecret: sealed("totp-secret"),
              totpSince: yield* DateTime.now,
              phonePin: sealed("pin-4711"),
            })
            .where(eq(tables.users.id, owner.id));
          const stored = yield* PaymentTokens.stored(Redacted.make("pm_secret_token"));
          yield* writer
            .insert(tables.payMethods)
            .values({ customerId: id, gateway: "stripe", ...stored, label: "Visa •••• 4242", position: 0 });
        }),
      );

      const text = yield* fileOf(id, ["profile"]);
      const secrets = [
        "hash-of-the-password",
        "totp-secret",
        "pin-4711",
        "pm_secret_token",
        "password",
        "token",
        "totp_secret",
      ];
      for (const secret of secrets) {
        assert.isFalse(String.includes(secret)(text), secret);
      }
      assert.isTrue(String.includes("Visa •••• 4242")(text));
      assert.isTrue(String.includes(owner.id)(text));

      const { read } = yield* Database;
      const logged = yield* read.query.activities.findMany({ where: { customerId: id } });
      assert.isTrue(
        Array.some(
          logged,
          ({ activity }) =>
            Schema.is(Activity)(activity) &&
            activity._tag === "CustomerDataExported" &&
            Array.join(activity.parts, ",") === "profile",
        ),
      );
    }),
  );
});
