import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Predicate, Record, Ref, Stream, Struct } from "effect";

import type * as Internet from "#demo/Internet";
import type { DownloadAccess, DownloadFilter, DownloadInput } from "#domain/Downloads";
import type { CustomerId, DownloadId, FormerFileId, ProductId, ServiceId } from "#domain/Ids";
import * as Attachments from "#server/Attachments";
import * as Categories from "#server/Categories";
import * as Content from "#server/Content";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Downloads from "#server/Downloads";
import * as Health from "#server/Health";
import { inquiry, known, operation } from "#server/Operation";
import * as Products from "#server/Products";
import type { Reader } from "#server/Readers";
import { Storage } from "#server/stores/Storage";
import * as Stores from "#server/stores/Stores";

import { addAdmin, addClerk, answerOf, as, asAdmin, stored, upload } from "../support/desk.ts";
import * as World from "../support/world.ts";

const addCategory = (values: Partial<Parameters<typeof Categories.add>[0]> = {}) =>
  operation(Categories.add({ parentId: null, name: { en: "Files" }, readers: "everyone", position: 0, ...values }));

const everyone: DownloadAccess = { _tag: "Everyone" };
const elsewhere = new URL("https://files.example/tool.zip");

const describe = (
  categoryId: DownloadInput["categoryId"],
  title: string,
  values: Partial<DownloadInput> = {},
): DownloadInput => ({
  categoryId,
  title: { en: title },
  body: {},
  access: everyone,
  position: 0,
  url: elsewhere,
  ...values,
});

const add = (...input: Parameters<typeof describe>) => operation(Downloads.add(describe(...input)));

const put = (input: DownloadInput, id?: DownloadId, text = "content") =>
  Attachments.withFiles(
    [upload("tool.zip", text)],
    ([file]) =>
      operation(id === undefined ? Downloads.add(input, file) : Effect.as(Downloads.edit(id, input, file), id)),
    "downloads",
  );

const stranger: Reader = { language: "en", customer: null };
const customer = (id: CustomerId, seesServices = true): Reader => ({
  language: "en",
  customer: { id, seesServices },
});

const asked = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error) => (Predicate.hasProperty(error, "_tag") ? error._tag : "another error"),
    onSuccess: () => "done",
  });

const find = (id: DownloadId, reader: Reader) => asked(inquiry(Downloads.find(id, reader)));

/** The titles of all files that somebody sees in the help. */
const seenBy = (reader: Reader) =>
  Effect.map(inquiry(Content.knowledgeBase(reader)), (sections) =>
    Array.flatMap(sections, ({ downloads }) => Array.map(downloads, ({ title }) => title.text)),
  );

/** The titles of the files that staff find so. */
const listed = (filter: DownloadFilter) =>
  Effect.map(inquiry(Downloads.records(filter)), ({ entries }) => Array.map(entries, ({ title }) => title.en));

const contentOf = (id: DownloadId, former?: FormerFileId) =>
  inquiry(Downloads.sendingOwn(id, former)).pipe(
    Effect.flatMap(({ content }) => Stream.mkString(Stream.decodeText(content))),
  );

/** What was found of each file the last time that wsctl looked. */
const problems = Effect.map(inquiry(Downloads.records({})), ({ entries }) =>
  Record.fromEntries(Array.map(entries, ({ checked, title }) => [title.en ?? "", checked && checked.problem])),
);

const at = (host: string) => ({ url: new URL(`https://${host}/tool.zip`) });
const owners = (...products: ReadonlyArray<ProductId>) => ({ access: { _tag: "Owners", products } }) as const;

/** What the servers of files answer from now on. */
const play = (websites: Internet.Websites) => World.Outside.use((outside) => Ref.set(outside.websites, websites));

const mark = (id: ServiceId, status: "completed" | "suspended") =>
  operation(Writer.use((writer) => writer.update(tables.services).set({ status }).where(eq(tables.services.id, id))));

layer(World.layer, { buildPerTest: true })("Downloads", (test) => {
  test.effect("gives each file to those that it is for", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const { id } = yield* World.addCustomer();
      const ids = yield* Effect.all({
        everyone: add(category, "A"),
        customers: add(category, "B", { access: { _tag: "Customers" } }),
        nobody: add(category, "C", { access: { _tag: "Nobody" } }),
      });
      assert.deepStrictEqual(yield* seenBy(stranger), ["A"]);
      assert.deepStrictEqual(yield* seenBy(customer(id)), ["A", "B"]);
      assert.strictEqual(yield* find(ids.everyone, stranger), "done");
      assert.strictEqual(yield* find(ids.customers, stranger), "Unauthorized");
      assert.strictEqual(yield* find(ids.customers, customer(id)), "done");
      assert.strictEqual(yield* find(ids.nobody, customer(id)), "NotFound");

      const inside = yield* addCategory({ readers: "customers" });
      const within = yield* add(inside, "D");
      assert.strictEqual(yield* find(within, stranger), "Unauthorized");
      assert.deepStrictEqual(yield* seenBy(stranger), ["A"]);
    }),
  );

  test.effect("gives what belongs to a product only to customers who have it", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const productId = yield* World.addProduct({ prices: { monthly: 500 } });
      const addonId = yield* World.addAddon(productId, 100, 0);
      const { id: owner } = yield* World.addCustomer("Ada");
      const { id: other } = yield* World.addCustomer("Grace");
      const service = yield* World.running(owner, productId);
      const own = yield* add(category, "With product", {
        access: { _tag: "Owners", products: [productId] },
      });
      const extra = yield* add(category, "With add-on", {
        access: { _tag: "Owners", products: [addonId] },
      });

      assert.deepStrictEqual(yield* seenBy(customer(owner)), ["With product"]);
      assert.deepStrictEqual(yield* seenBy(customer(other)), []);
      assert.strictEqual(yield* find(own, customer(owner)), "done");
      assert.strictEqual(yield* find(extra, customer(owner)), "NotFound");
      assert.strictEqual(yield* find(own, customer(other)), "NotFound");
      assert.strictEqual(yield* find(own, stranger), "Unauthorized");
      // A contact who may not see the services does not learn of them here.
      assert.deepStrictEqual(yield* seenBy(customer(owner, false)), []);
      assert.strictEqual(yield* find(own, customer(owner, false)), "NotFound");

      const ofService = (reader: Reader) =>
        Effect.map(
          inquiry(Downloads.ofService(service.id, reader)),
          Array.map(({ title }) => title.text),
        );
      assert.deepStrictEqual(yield* ofService(customer(owner)), ["With product"]);
      assert.deepStrictEqual(yield* ofService(customer(other)), []);

      // As long as it is there, a product that has files is not gone.
      assert.strictEqual(yield* answerOf(operation(Products.remove(addonId))), "in_use");

      yield* mark(service.id, "completed");
      assert.deepStrictEqual(yield* seenBy(customer(owner)), ["With product"], "it runs, and is paid in full");

      yield* mark(service.id, "suspended");
      assert.deepStrictEqual(yield* seenBy(customer(owner)), []);
      assert.deepStrictEqual(yield* ofService(customer(owner)), []);
      assert.strictEqual(yield* find(own, customer(owner)), "NotFound");
    }),
  );

  test.effect("keeps the file until there is another one, or an address", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const here = describe(category, "Tool", { url: null });
      assert.strictEqual(yield* answerOf(operation(Downloads.add(here))), "download_empty");
      const id = yield* put(here);
      const read = Effect.gen(function* () {
        const found = yield* inquiry(Downloads.find(id, stranger));
        return found._tag === "Elsewhere"
          ? found.url.href
          : `${found.file.name}: ${yield* Stream.mkString(Stream.decodeText(found.file.content))}`;
      });
      yield* operation(Downloads.edit(id, { ...here, title: { en: "Better tool" } }));
      assert.strictEqual(yield* read, "tool.zip: content");
      yield* put(here, id, "second");
      assert.strictEqual(yield* read, "tool.zip: second");
      yield* operation(Downloads.edit(id, describe(category, "Tool")));
      assert.strictEqual(yield* read, elsewhere.href);
      assert.strictEqual(yield* answerOf(operation(Downloads.edit(id, here))), "download_empty");
      assert.deepStrictEqual(Struct.pick(yield* inquiry(Downloads.record(id)), ["file"]), { file: null });
    }),
  );

  test.effect("finds files by their words, and counts each visitor once a day", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const id = yield* add(category, "Mail client", { body: { en: "For every computer" } });
      yield* add(category, "Secret client", { access: { _tag: "Nobody" } });
      const { downloads } = yield* inquiry(Content.search("client", stranger));
      assert.deepStrictEqual(
        Array.map(downloads, ({ title }) => title.text),
        ["Mail client"],
      );
      const count = (ip: string) => Downloads.count(id).pipe(as({ _tag: "Guest", ip }));
      yield* Effect.all([count("192.0.2.1"), count("192.0.2.1"), count("192.0.2.2")], { concurrency: 3 });
      assert.strictEqual((yield* inquiry(Downloads.record(id))).downloads, 2);
    }),
  );

  test.effect("sweeps out only the files that no record has", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const id = yield* put(describe(category, "Tool", { url: null }));
      yield* put(describe(category, "Tool", { url: null }), id);
      yield* asked(
        Attachments.withFiles([upload("lost.zip")], () => operation(Effect.fail("nobody wants it")), "downloads"),
      );
      const before = yield* stored;
      yield* World.setDay("2090-01-01");
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 2, "the file and the one that it took the place of");
      assert.isAtLeast(before.length, 2);
      yield* operation(Downloads.remove(id));
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 0);
    }),
  );

  test.effect("keeps a file for thirty days that another one or an address took the place of", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const here = describe(category, "Tool", { url: null });
      const id = yield* put(here, undefined, "first");
      assert.deepStrictEqual((yield* inquiry(Downloads.record(id))).former, []);
      // Another title is no other file.
      yield* operation(Downloads.edit(id, { ...here, title: { en: "Better tool" } }));
      assert.deepStrictEqual((yield* inquiry(Downloads.record(id))).former, []);

      yield* put(here, id, "second one");
      yield* World.setDay("2025-02-01");
      yield* operation(Downloads.edit(id, describe(category, "Tool")));
      const { former } = yield* inquiry(Downloads.record(id));
      assert.deepStrictEqual(
        Array.map(former, ({ keptUntil, name, size }) => [name, size, DateTime.formatIsoDateUtc(keptUntil)]),
        [
          ["tool.zip", 10, "2025-03-03"],
          ["tool.zip", 5, "2025-02-14"],
        ],
      );
      assert.deepStrictEqual(yield* Effect.forEach(former, ({ id: version }) => contentOf(id, version)), [
        "second one",
        "first",
      ]);
      assert.strictEqual(yield* answerOf(contentOf(id)), "NotFound", "it is elsewhere");
      // A version is one of its own file alone.
      const other = yield* put(describe(category, "Other", { url: null }));
      for (const { id: version } of former) assert.strictEqual(yield* answerOf(contentOf(other, version)), "NotFound");

      yield* World.setDay("2025-02-20");
      const [last, first] = former;
      assert.isDefined(last);
      assert.isDefined(first);
      assert.strictEqual(yield* answerOf(contentOf(id, first.id)), "NotFound");
      assert.strictEqual(yield* World.dailyWork, 0);
      const rows = Database.use(({ read }) => read.query.formerFiles.findMany({ columns: { id: true } }));
      assert.deepStrictEqual(yield* rows, [{ id: last.id }]);
    }),
  );

  test.effect("looks every day whether files can be downloaded, and says so on the overview", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const findings = Effect.map(inquiry(Health.state), ({ findings: found }) =>
        Array.filter(found, ({ _tag }) => _tag === "FilesUnavailable"),
      );
      const addresses = ["203.0.113.7"];
      yield* play({
        "gone.example": { addresses, shows: null, status: 404 },
        "silent.example": { addresses: [], shows: null },
      });
      yield* add(category, "There", at("there.example"));
      const gone = yield* add(category, "Gone", at("gone.example"));
      yield* add(category, "Silent", at("silent.example"));
      const lost = yield* put(describe(category, "Lost", { url: null }));
      yield* put(describe(category, "Here", { url: null }));
      const { storedAs } = yield* known(
        Database.use(({ read }) => read.query.downloads.findFirst({ where: { id: lost } })),
      );
      yield* Storage.use(({ disk }) => disk.remove(storedAs ?? ""));
      assert.deepStrictEqual(yield* findings, []);
      assert.deepStrictEqual(yield* listed({ link: "fine" }), ["Here", "Lost"], "what was put here was there");

      yield* World.setDay("2025-01-16");
      assert.strictEqual(yield* World.dailyWork, 0);
      const refused = { _tag: "Refused", status: 404 } as const;
      assert.deepStrictEqual(yield* problems, {
        There: null,
        Gone: refused,
        Silent: { _tag: "Silent" },
        Lost: { _tag: "Missing" },
        Here: null,
      });
      assert.deepStrictEqual(yield* findings, [{ _tag: "FilesUnavailable", files: 3 }]);
      assert.deepStrictEqual(yield* listed({ link: "broken" }), ["Lost", "Silent", "Gone"]);
      assert.deepStrictEqual(yield* listed({ link: "fine" }), ["Here", "There"]);
      // All of them were asked today.
      assert.strictEqual(yield* Downloads.checkAll, 0);

      // What is the same says nothing new, and of what is elsewhere now nothing is known.
      yield* operation(Downloads.edit(gone, describe(category, "Gone", at("gone.example"))));
      assert.deepStrictEqual((yield* problems)["Gone"], refused);
      yield* operation(Downloads.edit(gone, describe(category, "Gone", at("there.example"))));
      assert.isNull((yield* inquiry(Downloads.record(gone))).checked);
      yield* put(describe(category, "Lost", { url: null }), lost);
      assert.deepStrictEqual(yield* findings, [{ _tag: "FilesUnavailable", files: 1 }]);
      assert.strictEqual(yield* Downloads.checkAll, 1);
      assert.deepStrictEqual((yield* problems)["Gone"], null);
    }),
  );

  test.effect("says for how many services a file is, to staff who may see services", () =>
    Effect.gen(function* () {
      const category = yield* addCategory();
      const productId = yield* World.addProduct({ prices: { monthly: 500 } });
      const addonId = yield* World.addAddon(productId, 100, 0);
      const { id: customerId } = yield* World.addCustomer("Ada");
      const both = yield* World.running(customerId, productId);
      const { invoice } = yield* World.order(customerId, {
        products: [{ ...World.cartProduct(addonId), parentId: both.id }],
      });
      yield* World.pay(invoice, "add-on");
      yield* World.work;
      yield* World.running(customerId, productId);
      const ids = yield* Effect.all({
        product: add(category, "Product", owners(productId)),
        addon: add(category, "Add-on", owners(addonId)),
        either: add(category, "Either", owners(productId, addonId)),
        everyone: add(category, "Everyone"),
      });
      const many = Effect.forEach(Record.values(ids), (id) =>
        Effect.map(inquiry(Downloads.record(id)), Struct.get("services")),
      );
      assert.deepStrictEqual(yield* many, [2, 1, 2, null]);
      yield* mark(both.id, "suspended");
      assert.deepStrictEqual(yield* many, [1, 0, 1, null]);

      yield* addAdmin("Ada");
      const writer = yield* addClerk("Grace", ["content"]);
      assert.deepStrictEqual(yield* many.pipe(asAdmin(writer)), [null, null, null, null]);
    }),
  );

  test.effect("shows staff the files that they look for", () =>
    Effect.gen(function* () {
      const [help, tools] = yield* Effect.all([addCategory(), addCategory({ name: { en: "Tools" } })]);
      yield* put(describe(help, "Manual", { url: null, access: { _tag: "Customers" } }));
      yield* add(tools, "Mail client", { access: { _tag: "Nobody" } });
      yield* add(tools, "Editor");
      assert.deepStrictEqual(yield* listed({}), ["Editor", "Mail client", "Manual"]);
      assert.deepStrictEqual(yield* listed({ access: "Nobody" }), ["Mail client"]);
      assert.deepStrictEqual(yield* listed({ categoryId: help }), ["Manual"]);
      assert.deepStrictEqual(yield* listed({ place: "here" }), ["Manual"]);
      assert.deepStrictEqual(yield* listed({ place: "elsewhere" }), ["Editor", "Mail client"]);
      // The name of a file and its address are as good as its title.
      assert.deepStrictEqual(yield* listed({ search: "tool" }), ["Editor", "Mail client", "Manual"]);
      assert.deepStrictEqual(yield* listed({ search: "files.example" }), ["Editor", "Mail client"]);
      assert.deepStrictEqual(yield* inquiry(Downloads.figures), {
        all: 3,
        access: { Everyone: 1, Customers: 1, Owners: 0, Nobody: 1 },
      });
    }),
  );
});
