import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Predicate, Stream, Struct } from "effect";

import type { DownloadAccess, DownloadInput } from "#domain/Downloads";
import type { CustomerId, DownloadId, ServiceId } from "#domain/Ids";
import * as Attachments from "#server/Attachments";
import * as Categories from "#server/Categories";
import * as Content from "#server/Content";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Downloads from "#server/Downloads";
import { inquiry, operation } from "#server/Operation";
import * as Pictures from "#server/Pictures";
import * as Products from "#server/Products";
import type { Reader } from "#server/Readers";
import * as Stores from "#server/stores/Stores";

import { answerOf, as, stored, upload } from "../support/desk.ts";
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

const show = (file: Attachments.Upload) =>
  Attachments.withFiles([file], (files) => operation(Effect.forEach(files, Pictures.add)), "pictures");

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
      const png = {
        name: "a.png",
        content: Stream.make(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      };
      yield* show(png);
      yield* put(describe(category, "Tool", { url: null }), id);
      assert.lengthOf(yield* stored, 3);
      yield* World.setDay("2090-01-01");
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 2);

      // What calls itself a picture and is none is not taken, and leaves nothing behind.
      assert.strictEqual(yield* answerOf(show(upload("b.png", "<script>"))), "attachment_refused");
      assert.strictEqual(yield* answerOf(show(upload("b.svg", "<svg>"))), "attachment_refused");
      assert.lengthOf(yield* stored, 2);
      const { entries } = yield* inquiry(Pictures.list());
      const [picture] = entries;
      assert.isDefined(picture);
      assert.strictEqual((yield* inquiry(Pictures.sending(picture.id))).type, "image/png");
      yield* operation(Pictures.remove(picture.id));
      assert.strictEqual(yield* answerOf(inquiry(Pictures.sending(picture.id))), "NotFound");
    }),
  );
});
