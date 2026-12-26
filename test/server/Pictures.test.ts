/** The pictures of the operator: how large they are, where they are used, and what another file in their place does. */
import { assert, layer } from "@effect/vitest";
import { is } from "drizzle-orm";
import { getTableConfig, PgColumn, PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Order, Record, Stream, String, Struct } from "effect";
import { HttpServerRequest } from "effect/http";

import type { PictureId } from "#domain/Ids";
import { markOf, type PictureFilter } from "#domain/Pictures";
import * as Articles from "#server/Articles";
import * as Attachments from "#server/Attachments";
import * as Categories from "#server/Categories";
import * as tables from "#server/database/schema/index";
import * as Files from "#server/http/Files";
import * as Notes from "#server/Notes";
import { inquiry, operation } from "#server/Operation";
import * as Pictures from "#server/Pictures";
import { sources } from "#server/PictureUses";

import { addAdmin, answerOf, asAdmin, upload } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** The beginning of a PNG, which says how large the picture is. */
const png = (width: number, height: number, name = "server.png"): Attachments.Upload => {
  const content = new Uint8Array(33);
  content.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(content.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return { name, content: Stream.make(content) };
};
const gif: Attachments.Upload = {
  name: "wave.gif",
  content: Stream.make(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 20, 0, 10, 0, 0, 0])),
};

const add = (file: Attachments.Upload) =>
  Attachments.withFiles([file], (files) => operation(Effect.forEach(files, Pictures.add)), "pictures").pipe(
    Effect.map(([id]) => {
      assert.isDefined(id);
      return id;
    }),
  );

const replace = (id: PictureId, ...files: ReadonlyArray<Attachments.Upload>) =>
  Attachments.withFiles(files, ([file]) => operation(Pictures.replace(id, file)), "pictures");

const listed = (filter: PictureFilter) =>
  Effect.map(inquiry(Pictures.list(filter)), ({ entries }) => Array.map(entries, Struct.get("name")));

const only = Effect.map(inquiry(Pictures.list({})), ({ entries }) => {
  const [picture] = entries;
  assert.isDefined(picture);
  return picture;
});

/** What a browser gets for a picture that it has as this, or not yet. */
const sent = (id: PictureId, known?: string) =>
  inquiry(Pictures.sending(id)).pipe(
    Effect.flatMap(Files.picture),
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(
        new Request(`https://host.example/api/pictures/${id}`, {
          headers: known === undefined ? {} : { "if-none-match": known },
        }),
      ),
    ),
    Effect.map(({ headers, status }) => ({ status, etag: headers["etag"], cached: headers["cache-control"] })),
  );

layer(World.layer, { buildPerTest: true })("The pictures of the operator", (test) => {
  test.effect("are what their bytes say, and as large", () =>
    Effect.gen(function* () {
      const id = yield* add(png(640, 480));
      World.isWith(yield* only, { id, name: "server.png", type: "image/png", width: 640, height: 480, uses: [] });
      assert.strictEqual((yield* inquiry(Pictures.sending(id))).type, "image/png");
      // What calls itself a picture and is none is not taken, nor is one that does not say how large it is.
      const cut = {
        name: "c.png",
        content: Stream.make(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      };
      for (const file of [upload("b.png", "<script>"), upload("b.svg", "<svg>"), cut, png(0, 0)])
        assert.strictEqual(yield* answerOf(add(file)), "attachment_refused", file.name);
      yield* operation(Pictures.remove(id));
      assert.strictEqual(yield* answerOf(inquiry(Pictures.sending(id))), "NotFound");
    }),
  );

  test.effect("keep their address when another file takes their place, which browsers learn at once", () =>
    Effect.gen(function* () {
      const id = yield* add(png(640, 480));
      const first = yield* sent(id);
      assert.strictEqual(first.status, 200);
      assert.strictEqual(first.cached, "public, no-cache");
      assert.isDefined(first.etag);
      assert.strictEqual((yield* sent(id, first.etag)).status, 304);

      yield* World.setDay("2025-02-01");
      yield* operation(Pictures.rename(id, { name: "Our servers" }));
      assert.strictEqual((yield* sent(id, first.etag)).status, 304, "it is the same picture by another name");
      yield* replace(id, gif);
      World.isWith(yield* only, { id, name: "Our servers", type: "image/gif", width: 20, height: 10 });
      const second = yield* sent(id, first.etag);
      assert.strictEqual(second.status, 200);
      assert.notStrictEqual(second.etag, first.etag);

      assert.strictEqual(yield* answerOf(replace(id)), "file_missing");
      assert.strictEqual(yield* answerOf(replace(id, upload("b.png", "<script>"))), "attachment_refused");
      World.isWith(yield* only, { type: "image/gif" });
    }),
  );

  test.effect("say where they are used, and only those that are not can go together", () =>
    Effect.gen(function* () {
      const shown = yield* add(png(640, 480, "Shown.png"));
      const idle = yield* add(gif);
      const mark = markOf({ id: shown, name: "Shown.png" });
      const categoryId = yield* operation(
        Categories.add({ parentId: null, name: { en: "Help" }, readers: "everyone", position: 0 }),
      );
      const article = {
        categoryId,
        title: { en: "Servers" },
        // Twice in one article is one article.
        body: { en: `${mark}\n\n${mark}`, de: mark },
        readers: "everyone",
        position: 0,
        tags: [],
        publishedAt: null,
      } as const;
      const id = yield* operation(Articles.add(article));
      yield* operation(Articles.write(id, "fr", { title: "Serveurs", body: mark }));
      yield* operation(Articles.add(article));
      yield* World.setRules({ maintenanceText: { en: mark } });

      const used = Effect.map(inquiry(Pictures.list({ use: "article" })), ({ entries }) =>
        Array.map(entries, Struct.pick(["id", "uses"])),
      );
      assert.deepStrictEqual(yield* used, [
        {
          id: shown,
          uses: [
            { of: "article", count: 2 },
            { of: "settings", count: 1 },
          ],
        },
      ]);
      assert.deepStrictEqual(yield* inquiry(Pictures.figures), { all: 2, unused: 1 });
      assert.deepStrictEqual(yield* listed({ use: "none" }), ["wave.gif"]);
      assert.deepStrictEqual(yield* listed({ use: "ticket" }), []);

      assert.strictEqual(yield* answerOf(operation(Pictures.removeUnused(shown))), "picture_used");
      yield* operation(Pictures.removeUnused(idle));
      assert.deepStrictEqual(yield* inquiry(Pictures.figures), { all: 1, unused: 0 });
      // Whoever looks at one of them can delete it all the same.
      yield* operation(Pictures.remove(shown));
      assert.deepStrictEqual(yield* inquiry(Pictures.figures), { all: 0, unused: 0 });
    }),
  );

  test.effect("are used by a note as long as its latest version shows them", () =>
    Effect.gen(function* () {
      const shown = yield* add(png(640, 480));
      const note = {
        title: "Rack",
        text: markOf({ id: shown, name: "server.png" }),
        reader: { _tag: "Everyone" },
        readersChange: false,
        pinned: false,
        about: null,
      } as const;
      const author = yield* addAdmin("Ada");
      const id = yield* operation(Notes.add(note)).pipe(asAdmin(author));
      assert.deepStrictEqual((yield* only).uses, [{ of: "note", count: 1 }]);
      assert.strictEqual(yield* answerOf(operation(Pictures.removeUnused(shown))), "picture_used");
      yield* operation(Notes.edit(id, { ...note, text: "Gone." })).pipe(asAdmin(author));
      assert.deepStrictEqual((yield* only).uses, []);
    }),
  );

  test.effect("are found by their names and in every order", () =>
    Effect.gen(function* () {
      yield* Effect.forEach([png(1, 1, "Office.png"), gif, png(2, 2, "Data centre.png")], add);
      assert.deepStrictEqual(yield* listed({}), ["Data centre.png", "wave.gif", "Office.png"]);
      assert.deepStrictEqual(yield* listed({ order: { by: "name", isDescending: false } }), [
        "Data centre.png",
        "Office.png",
        "wave.gif",
      ]);
      assert.deepStrictEqual((yield* listed({ order: { by: "size", isDescending: false } }))[0], "wave.gif");
      assert.deepStrictEqual(yield* listed({ search: "CENTRE" }), ["Data centre.png"]);
      assert.deepStrictEqual(yield* listed({ type: "image/gif" }), ["wave.gif"]);
    }),
  );

  test("count in every text that is drawn with pictures", () => {
    /** Texts called so that are shown as they are, or drawn with nothing but links, or no longer change. */
    const plain = String.split(
      `api_keys.description bank_entries.text billables.description billables.note calendar_events.text
      departments.description domain_notices.message downloads.body email_logs.body email_logs.message field_values.value
      fields.description incoming_mails.message invoice_items.description kept_calls.answer mail_filters.value
      mail_templates.message option_groups.description payment_links.note payout_requests.note
      product_traits.value product_versions.value project_messages.answer projects.draft quote_items.description
      quote_items.details setting_versions.note setting_versions.value template_versions.draft
      ticket_fees.description time_entries.note todos.text transactions.note`,
      /\s+/,
    );
    /** What such texts are called in the database. */
    const names = String.split(
      "answer body description details draft drafts introduction message note text value",
      " ",
    );
    const all = Array.flatMap(Record.values(tables), (table) => {
      if (!is(table, PgTable)) return [];
      const { columns, name: owner } = getTableConfig(table);
      return Array.flatMap(columns, ({ name }) => (Array.contains(names, name) ? [`${owner}.${name}`] : []));
    });
    const seen = Array.flatMap(sources, ({ table, text }) =>
      is(text, PgColumn) ? [`${getTableConfig(table).name}.${text.name}`] : [],
    );
    assert.lengthOf(seen, sources.length);
    assert.deepStrictEqual(Array.sort(Array.difference(all, seen), Order.String), plain);
  });
});
