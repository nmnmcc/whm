import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Redacted } from "effect";

import { type Answers, FieldKey, type FieldInput, type FieldOwner } from "#domain/CustomFields";
import type { AdminId, CustomerId } from "#domain/Ids";
import * as CustomFields from "#server/CustomFields";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const customers: FieldOwner = { _tag: "Customers" };

const field = (key: string, values: Partial<FieldInput> = {}): FieldInput => ({
  key: FieldKey.make(key),
  name: { en: key },
  description: {},
  shape: { _tag: "Line", most: 100, pattern: null },
  staffOnly: false,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  position: 0,
  ...values,
});

const define = (admin: AdminId, input: FieldInput, owner: FieldOwner = customers) =>
  operation(CustomFields.add(owner, input)).pipe(Desk.asAdmin(admin));

const answer = (id: CustomerId, answers: Answers, asking: CustomFields.Asking = "customer") =>
  World.onAccount(id, CustomFields.answer({ _tag: "Customer", customerId: id }, answers, asking));

const text = (value: string) => Redacted.make(value);

layer(World.layer, { buildPerTest: true })("Custom fields", (test) => {
  test.effect("keep what customers fill in by the rules of the field, and seal passwords", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(
        ada,
        field("tax_office", { required: true, shape: { _tag: "Line", most: 40, pattern: "[A-Z].*" } }),
      );
      yield* define(ada, field("old_panel", { shape: { _tag: "Password", pattern: null } }));
      yield* define(ada, field("newsletter", { shape: { _tag: "Tick" } }));
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* Desk.answerOf(answer(id, { tax_office: text("berlin") })), "field_answer");
      const changed = yield* answer(id, { tax_office: text("Berlin"), old_panel: text("hunter2"), newsletter: true });
      assert.deepStrictEqual(
        Array.map(changed, ({ en }) => en),
        ["newsletter", "old_panel", "tax_office"],
      );
      const filled = yield* inquiry(CustomFields.filledFields({ _tag: "Customer", customerId: id }, "customer"));
      assert.deepStrictEqual(
        Array.map(filled, ({ key, value }) => [key, value]),
        [
          ["newsletter", true],
          ["old_panel", { isStored: true }],
          ["tax_office", "Berlin"],
        ],
      );
      const { read } = yield* Database;
      const rows = yield* read.select().from(tables.fieldValues).where(eq(tables.fieldValues.customerId, id));
      const sealed = Array.filter(rows, ({ secret }) => secret !== null);
      assert.strictEqual(sealed.length, 1);
      assert.notInclude(new TextDecoder().decode(sealed[0]?.secret ?? new Uint8Array()), "hunter2");
      // Nothing that is not answered changes, and a password that is not typed stays.
      assert.deepStrictEqual(yield* answer(id, { newsletter: true, old_panel: text("") }), []);
    }),
  );

  test.effect("cannot be passed over when they are required, but staff may leave them empty", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("vat_office", { required: true, asked: false }));
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* Desk.answerOf(answer(id, {})), "field_answer");
      assert.strictEqual(yield* Desk.answerOf(answer(id, {}, "first")), "done");
      assert.strictEqual(yield* Desk.answerOf(answer(id, { vat_office: text("") }, "staff")), "done");
    }),
  );

  test.effect("that only staff see are not the customers' to fill in", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("risk", { staffOnly: true }));
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* Desk.answerOf(answer(id, { risk: text("low") })), "field_unknown");
      assert.strictEqual(yield* Desk.answerOf(answer(id, { risk: text("low") }, "staff")), "done");
      const seen = yield* inquiry(CustomFields.filledFields({ _tag: "Customer", customerId: id }, "customer"));
      assert.deepStrictEqual(seen, []);
      assert.strictEqual(yield* Desk.answerOf(answer(id, { risk: true }, "staff")), "field_answer");
    }),
  );

  test.effect("keep their kind while they hold values, and their names among those of their owner", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const fieldId = yield* define(ada, field("tax_office"));
      assert.strictEqual(yield* Desk.answerOf(define(ada, field("tax_office"))), "fields_key_taken");
      const change = (input: FieldInput) =>
        Desk.answerOf(operation(CustomFields.edit(customers, fieldId, input)).pipe(Desk.asAdmin(ada)));
      assert.strictEqual(yield* change(field("tax_office", { shape: { _tag: "Tick" } })), "done");
      const { id } = yield* World.addCustomer();
      yield* answer(id, { tax_office: true });
      assert.strictEqual(yield* change(field("tax_office")), "field_kind_kept");
      const department = yield* Desk.addDepartment("Sales");
      assert.strictEqual(
        yield* Desk.answerOf(
          operation(CustomFields.edit({ _tag: "Department", departmentId: department }, fieldId, field("x"))).pipe(
            Desk.asAdmin(ada),
          ),
        ),
        "NotFound",
      );
    }),
  );

  test.effect("ask where customers come from in one field only", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("found_us", { origin: true }));
      yield* define(ada, field("heard_of_us", { origin: true }));
      const origins = Array.filter(yield* inquiry(CustomFields.list(customers)), ({ origin }) => origin);
      assert.deepStrictEqual(
        Array.map(origins, ({ key }) => key),
        ["heard_of_us"],
      );
      const department = yield* Desk.addDepartment("Sales");
      assert.strictEqual(
        yield* Desk.answerOf(
          define(ada, field("came_from", { origin: true }), { _tag: "Department", departmentId: department }),
        ),
        "fields_origin",
      );
    }),
  );
});
