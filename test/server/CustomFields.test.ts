import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, HashMap, Layer, Redacted, Ref, Schema, Struct } from "effect";
import { HttpServer } from "effect/http";

import { NewCustomer, Profile } from "#domain/Accounts";
import type { CartProduct } from "#domain/Cart";
import { anyCustomer, type FieldCondition } from "#domain/Conditions";
import { type Answers, FieldInput, FieldKey, type FieldOwner, type NewField } from "#domain/CustomFields";
import type { AdminId, CustomerId, FieldId, ProductId, ServiceId } from "#domain/Ids";
import { Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import * as Campaigns from "#server/Campaigns";
import * as CustomerData from "#server/CustomerData";
import * as CustomFields from "#server/CustomFields";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { inquiry, known, ofAccount, operation, withAccount } from "#server/Operation";
import * as Services from "#server/Services";
import * as Staff from "#server/Staff";
import * as Templates from "#server/Templates";

import { send } from "../support/calls.ts";
import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const customers: FieldOwner = { _tag: "Customers" };

const field = (key: string, values: Partial<FieldInput> = {}): Omit<NewField, "owner"> => ({
  key: FieldKey.make(key),
  name: { en: key },
  description: {},
  shape: { _tag: "Line", most: 100, pattern: null },
  staffOnly: false,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  enabled: true,
  ...values,
});

const define = (admin: AdminId, input: ReturnType<typeof field>, owner: FieldOwner = customers) =>
  operation(CustomFields.add({ ...input, owner })).pipe(Desk.asAdmin(admin));

const edit = (admin: AdminId, id: FieldId, input: ReturnType<typeof field>) =>
  Desk.answerOf(operation(CustomFields.edit(id, Struct.omit(input, ["key"]))).pipe(Desk.asAdmin(admin)));

const answer = (id: CustomerId, answers: Answers, asking: CustomFields.Asking = "customer") =>
  World.onAccount(id, CustomFields.answer({ _tag: "Customer", customerId: id }, answers, asking));

const text = (value: string) => Redacted.make(value);

/** How many customers have filled these fields in, each with one of some values if there are any. */
const reach = (...conditions: ReadonlyArray<FieldCondition>) =>
  Effect.map(
    inquiry(Campaigns.reach({ conditions: { ...anyCustomer, fields: conditions }, isMarketing: false })),
    ({ customers: count }) => count,
  );

layer(World.layer, { buildPerTest: true })("Custom fields", (test) => {
  test.effect("keep what customers fill in by the rules of the field, and seal passwords", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("newsletter", { shape: { _tag: "Tick" } }));
      yield* define(ada, field("old_panel", { shape: { _tag: "Password", pattern: null } }));
      yield* define(
        ada,
        field("tax_office", { required: true, shape: { _tag: "Line", most: 40, pattern: "[A-Z].*" } }),
      );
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
      assert.strictEqual(yield* edit(ada, fieldId, field("tax_office", { shape: { _tag: "Tick" } })), "done");
      const { id } = yield* World.addCustomer();
      yield* answer(id, { tax_office: true });
      assert.strictEqual(yield* edit(ada, fieldId, field("tax_office")), "field_kind_kept");
    }),
  );

  test.effect("tell how much is filled in, and stand in the order that staff give them", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const small = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ofSmall: FieldOwner = { _tag: "Product", productId: small };
      const source = yield* define(
        ada,
        field("source", {
          shape: {
            _tag: "Choice",
            choices: Array.map(["friend", "search"] as const, (value) => ({ value, text: {} })),
          },
        }),
      );
      const office = yield* define(ada, field("tax_office"));
      yield* define(ada, field("purpose"), ofSmall);
      const { id } = yield* World.addCustomer();
      yield* World.addCustomer("Grace Hopper");
      yield* answer(id, { source: text("friend") });
      yield* ordered(id, small, { answers: { purpose: text("Shop") } });
      const listed = Effect.map(
        inquiry(CustomFields.list()),
        Array.map(({ among, chosen, filled, key, ownerName }) => ({ key, filled, among, chosen, name: ownerName?.en })),
      );
      const nothing = { chosen: {}, name: undefined };
      const [first, second, third] = [
        { ...nothing, key: "source", filled: 1, among: 2, chosen: { friend: 1 } },
        { ...nothing, key: "tax_office", filled: 0, among: 2 },
        { ...nothing, key: "purpose", filled: 1, among: 1, name: "Plan 1" },
      ];
      assert.deepStrictEqual(yield* listed, [first, second, third]);
      yield* operation(CustomFields.arrange([office, source])).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* listed, [second, first, third]);
      const ofProduct = yield* inquiry(CustomFields.list({ product: small }));
      assert.deepStrictEqual(Array.map(ofProduct, Struct.get("key")), ["purpose"]);
    }),
  );

  test.effect("are asked and shown nowhere while they are off, and keep what was filled in", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const office = yield* define(ada, field("tax_office", { required: true, onInvoice: true }));
      const { id } = yield* World.addCustomer();
      yield* answer(id, { tax_office: text("Mitte") });
      const shown = Effect.map(
        inquiry(CustomFields.filledFields({ _tag: "Customer", customerId: id }, "staff")),
        Array.map(Struct.get("value")),
      );
      const printed = Effect.map(inquiry(CustomFields.printed(id, [])), ({ ofCustomer }) => ofCustomer.length);
      const turn = (enabled: boolean) =>
        edit(ada, office, field("tax_office", { required: true, onInvoice: true, enabled }));
      assert.deepStrictEqual([yield* shown, yield* printed], [["Mitte"], 1]);
      assert.strictEqual(yield* turn(false), "done");
      assert.deepStrictEqual([yield* shown, yield* printed], [[], 0]);
      assert.deepStrictEqual(yield* inquiry(CustomFields.askedFields(customers, "first")), []);
      // Nobody can be made to fill it in then, and nobody can.
      assert.strictEqual(yield* Desk.answerOf(answer(id, {})), "done");
      assert.strictEqual(yield* Desk.answerOf(answer(id, { tax_office: text("Altona") })), "field_unknown");
      assert.strictEqual(yield* turn(true), "done");
      assert.deepStrictEqual([yield* shown, yield* printed], [["Mitte"], 1]);
    }),
  );

  test.effect("are not kept with a pattern that nothing could be checked with", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const behind = field("tax_office", { shape: { _tag: "Lines", pattern: "(?=a)a" } });
      assert.strictEqual(yield* Desk.answerOf(define(ada, behind)), "field_pattern_unreadable");
      const fieldId = yield* define(ada, field("tax_office"));
      assert.strictEqual(yield* edit(ada, fieldId, behind), "field_pattern_unreadable");
      const [kept] = yield* inquiry(CustomFields.list());
      assert.deepStrictEqual(kept?.shape, field("tax_office").shape);
    }),
  );

  test.effect("ask where customers come from in one field only", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("found_us", { origin: true }));
      yield* define(ada, field("heard_of_us", { origin: true }));
      const origins = Array.filter(yield* inquiry(CustomFields.list()), ({ origin }) => origin);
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

  test.effect("of customers are asked by every way to an account, and found in the list of them", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("tax_office", { required: true }));
      const { id } = yield* World.addCustomer();
      const account = yield* inquiry(ofAccount(id)(Accounts.view));
      const change = (answers?: Answers) =>
        Desk.answerOf(
          World.onAccount(
            id,
            Accounts.changeProfile({
              ...Struct.pick(account, [...Struct.keys(Profile.to.fields), "receiving"]),
              address: World.registrant.address,
              ...(answers === undefined ? {} : { answers }),
            }),
          ),
        );
      // Whoever goes past the form cannot go past the field.
      assert.strictEqual(yield* change(), "field_answer");
      assert.strictEqual(yield* change({ tax_office: text("") }), "field_answer");
      assert.strictEqual(yield* change({ tax_office: text("Mitte") }), "done");
      const [filled] = (yield* inquiry(ofAccount(id)(Accounts.view))).fields;
      assert.strictEqual(filled?.value, "Mitte");
      const another = {
        ...Struct.pick(
          yield* inquiry(ofAccount(id)(Accounts.staffView)),
          Struct.keys(Struct.omit(NewCustomer.to.fields, ["answers"])),
        ),
        name: "Grace Hopper",
        email: Email.make("grace@example.net"),
        address: World.registrant.address,
      };
      yield* operation(Accounts.create({ ...another, answers: { tax_office: text("Altona") } })).pipe(
        Desk.asAdmin(ada),
      );
      const found = yield* inquiry(Accounts.list({ search: "altona" }));
      assert.deepStrictEqual(
        Array.map(found.entries, ({ name }) => name),
        ["Grace Hopper"],
      );
    }),
  );

  test.effect("are a condition on whom a campaign reaches", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const office = yield* define(ada, field("tax_office"));
      const news = yield* define(ada, field("newsletter", { shape: { _tag: "Tick" } }));
      yield* define(ada, field("old_panel", { shape: { _tag: "Password", pattern: null } }));
      const { id } = yield* World.addCustomer();
      yield* World.addCustomer("Grace Hopper");
      yield* answer(id, { tax_office: text("Mitte"), newsletter: true });
      const isIn = (one: FieldId, ...is: ReadonlyArray<string>) => reach({ field: one, is });
      assert.strictEqual(yield* reach(), 2);
      assert.strictEqual(yield* isIn(office), 1);
      assert.strictEqual(yield* isIn(office, "Altona", "Mitte"), 1);
      assert.strictEqual(yield* isIn(office, "Altona"), 0);
      assert.strictEqual(yield* reach({ field: office, is: [] }, { field: news, is: [] }), 1);
      const conditions = { ...anyCustomer, fields: [{ field: office, is: [] }] };
      const draft = { en: { subject: "Offices", body: "News" } };
      yield* operation(
        Campaigns.add({
          name: "Offices",
          conditions,
          draft,
          isMarketing: false,
          portion: 10,
          minutes: 1,
          failureLimit: null,
        }),
      ).pipe(Desk.asAdmin(ada));
      const remove = (one: FieldId) => Desk.answerOf(operation(CustomFields.remove(one)).pipe(Desk.asAdmin(ada)));
      assert.strictEqual(yield* remove(office), "in_use");
      assert.strictEqual(yield* remove(news), "done");
    }),
  );

  test.effect("are in the file of what is kept about a customer, without passwords", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("tax_office"));
      yield* define(ada, field("old_panel", { shape: { _tag: "Password", pattern: null } }));
      const { id } = yield* World.addCustomer();
      yield* answer(id, { tax_office: text("Mitte"), old_panel: text("hunter2") });
      const { content } = yield* operation(withAccount(id)(CustomerData.file({ parts: "profile" })));
      const file = new TextDecoder().decode(content);
      assert.include(file, "Mitte");
      assert.notInclude(file, "secret");
      // Staff who may see it have the log say so.
      const shown = (name: string) =>
        World.onAccount(id, Accounts.answeredPassword(FieldKey.make(name))).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* Desk.answerOf(shown("tax_office")), "NotFound");
      assert.strictEqual(Redacted.value((yield* shown("old_panel")).password), "hunter2");
      const { read } = yield* Database;
      const last = yield* known(read.query.activities.findFirst({ orderBy: { id: "desc" } }));
      assert.deepStrictEqual(last.activity, { _tag: "FieldPasswordShown", field: "old_panel" });
    }),
  );
});

/** Orders a product with what is said of it, pays it, and has it set up. */
const ordered = (id: CustomerId, productId: ProductId, said: Partial<CartProduct>) =>
  World.running(id, productId, { products: [{ ...World.cartProduct(productId), ...said }] });

const accountOf = (username: string) =>
  World.Outside.use(({ accounts }) => Effect.map(Ref.get(accounts), (all) => HashMap.getUnsafe(all, username)));

const keptWith = (id: ServiceId) =>
  Effect.map(inquiry(Services.staffView(id)), ({ fields }) => Array.map(fields, ({ key, value }) => [key, value]));

layer(Post.layer, { buildPerTest: true })("Custom fields of products", (test) => {
  test.effect("are answered with the order, kept with the service, and told to its panel and in its welcome", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const owner: FieldOwner = { _tag: "Product", productId };
      yield* define(ada, field("backups", { shape: { _tag: "Tick" } }), owner);
      yield* define(ada, field("old_panel", { shape: { _tag: "Password", pattern: null } }), owner);
      yield* define(ada, field("project", { required: true }), owner);
      yield* define(ada, field("rack", { staffOnly: true }), owner);
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* Desk.answerOf(ordered(id, productId, {})), "field_answer");
      const answers = { project: text("Loom"), old_panel: text("hunter2"), backups: true };
      assert.strictEqual(
        yield* Desk.answerOf(ordered(id, productId, { answers: { ...answers, rack: text("7") } })),
        "field_unknown",
      );
      const service = yield* ordered(id, productId, { answers });
      assert.deepStrictEqual((yield* accountOf(service.username)).fields, {
        project: "Loom",
        old_panel: "hunter2",
        backups: "on",
      });
      const seen = yield* inquiry(ofAccount(id)(Services.view(service.id)));
      assert.deepStrictEqual(
        Array.map(seen.fields, ({ key, value }) => [key, value]),
        [
          ["backups", true],
          ["old_panel", { isStored: true }],
          ["project", "Loom"],
        ],
      );
      const looked = yield* World.onAccount(id, Services.answeredPassword(service.id, FieldKey.make("old_panel"))).pipe(
        Desk.asAdmin(ada),
      );
      assert.strictEqual(Redacted.value(looked.password), "hunter2");
      const { read } = yield* Database;
      const { activity } = yield* known(read.query.activities.findFirst({ orderBy: { id: "desc" } }));
      assert.deepInclude(activity, { _tag: "ServiceFieldPasswordShown", serviceId: service.id, field: "old_panel" });
      const body =
        "{{serviceFields.project}}, {{#serviceFields.backups}}saved{{/serviceFields.backups}}, {{serviceFields.old_panel}}{{serviceFields.rack}}.";
      yield* operation(Templates.save("ServiceWelcome", "en", { subject: "Hello", body })).pipe(Desk.asAdmin(ada));
      yield* World.onAccount(id, Services.answer(service.id, { rack: text("7") })).pipe(Desk.asAdmin(ada));
      yield* Post.clear;
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "ServiceWelcome", serviceId: service.id });
      assert.include((yield* Post.onlyLetter).text, "Loom, saved, .");
    }),
  );

  test.effect("go along to a product whose fields are called the same, and are forgotten otherwise", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const [small, large] = [
        yield* World.addProduct({ prices: { monthly: 1000 } }),
        yield* World.addProduct({ prices: { monthly: 2000 } }),
      ];
      yield* define(ada, field("project"), { _tag: "Product", productId: small });
      yield* define(ada, field("color"), { _tag: "Product", productId: small });
      yield* define(ada, field("color", { shape: { _tag: "Tick" } }), { _tag: "Product", productId: large });
      yield* define(ada, field("project"), { _tag: "Product", productId: large });
      const { id } = yield* World.addCustomer();
      const service = yield* ordered(id, small, { answers: { project: text("Loom"), color: text("red") } });
      yield* World.onAccount(id, Services.update(service.id, { productId: large }));
      assert.deepStrictEqual(yield* keptWith(service.id), [
        ["color", false],
        ["project", "Loom"],
      ]);
      yield* World.onAccount(
        id,
        Services.update(service.id, { productId: null, custom: { name: { en: "By hand" }, taxable: false } }),
      );
      const { read } = yield* Database;
      assert.isEmpty(yield* read.select().from(tables.fieldValues));
    }),
  );

  test.effect("that are add-ons are for staff alone", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const addon = yield* World.addAddon(productId, 300, 0);
      yield* define(ada, field("licence", { required: true }), { _tag: "Product", productId: addon });
      const { id } = yield* World.addCustomer();
      yield* ordered(id, productId, { addons: [{ productId: addon, quantity: 1 }] });
      const { read } = yield* Database;
      const service = yield* known(read.query.services.findFirst({ where: { productId: addon } }));
      assert.isEmpty((yield* inquiry(ofAccount(id)(Services.view(service.id)))).fields);
      yield* World.onAccount(id, Services.answer(service.id, { licence: text("A-1") })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* keptWith(service.id), [["licence", "A-1"]]);
    }),
  );

  test.effect("let whoever orders a server choose the password of its root user", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const rootPassword = Redacted.make("Correct-Horse-9");
      const hosting = yield* World.addProduct({ prices: { monthly: 1000 } });
      assert.strictEqual(yield* Desk.answerOf(ordered(id, hosting, { rootPassword })), "field_unknown");
      const server = yield* World.addProduct({ prices: { monthly: 1000 }, values: { kind: "server" } });
      const service = yield* ordered(id, server, { rootPassword });
      assert.strictEqual((yield* accountOf(service.username)).password, "Correct-Horse-9");
    }),
  );

  test.effect("cannot be named by a template that lacks them", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* define(ada, field("tax_office"));
      const saved = (body: string) =>
        Desk.answerOf(
          operation(Templates.save("InvoiceCreated", "en", { subject: "Invoice", body })).pipe(Desk.asAdmin(ada)),
        );
      assert.strictEqual(yield* saved("{{serviceFields.project}}"), "template_variable_unknown");
      assert.strictEqual(yield* saved("{{fields}}"), "template_variable_unknown");
      assert.strictEqual(yield* saved("{{fields.Tax}}"), "template_variable_unknown");
      assert.strictEqual(yield* saved("{{invoice.tax_office}}"), "template_variable_unknown");
      assert.strictEqual(yield* saved("At {{fields.tax_office}}."), "done");
      const { id } = yield* World.addCustomer();
      yield* answer(id, { tax_office: text("Mitte") });
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });
      yield* Post.clear;
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "InvoiceCreated", invoiceId: invoice.id });
      assert.include((yield* Post.onlyLetter).text, "At Mitte.");
    }),
  );
});

layer(Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer)), {
  buildPerTest: true,
})("Custom fields of the API", (test) => {
  test.effect("are seen and changed by those who may do that with what the fields belong to", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ofProduct: FieldOwner = { _tag: "Product", productId };
      const office = yield* define(ada, field("tax_office"));
      const project = yield* define(ada, field("project"), ofProduct);
      const { key } = yield* operation(
        Staff.addKey(ada, {
          description: "Shop",
          permissions: ["catalog", "catalog.change"],
          networks: [],
          days: null,
        }),
      );
      const call = (method: string, path = "", body?: Schema.Json) =>
        send(`/api/staff/fields${path}`, {
          method,
          isProgram: true,
          headers: { authorization: `Bearer ${Redacted.value(key)}` },
          ...(body === undefined ? {} : { body }),
        });
      const statusOf = (...request: Parameters<typeof call>) => Effect.map(call(...request), ({ status }) => status);

      const listed = yield* call("GET");
      const all = yield* Effect.flatMap(
        Effect.promise(() => listed.json()),
        Schema.decodeUnknownEffect(Schema.Array(Schema.Struct({ key: Schema.String }))),
      );
      assert.deepStrictEqual(all, [{ key: "project" }]);

      const input = yield* Schema.encodeEffect(FieldInput)(Struct.omit(field("purpose"), ["key"]));
      const added = (owner: Schema.Json) => ({ ...input, key: "purpose", owner });
      assert.strictEqual(yield* statusOf("POST", "", added({ _tag: "Product", productId })), 200);
      assert.strictEqual(yield* statusOf("POST", "", added({ _tag: "Customers" })), 403);
      assert.strictEqual(yield* statusOf("PUT", `/${project}`, input), 204);
      assert.strictEqual(yield* statusOf("PUT", `/${office}`, input), 403);
      assert.strictEqual(yield* statusOf("PUT", "", [project, office]), 403);
      // To delete one is a right of its own.
      assert.strictEqual(yield* statusOf("DELETE", `/${project}`), 403);
    }),
  );
});
