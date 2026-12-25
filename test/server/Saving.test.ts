/**
 * What only HTTP adds to documents and reports: their names, and that they are
 * saved, not shown, and not sent twice.
 */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Redacted, String } from "effect";
import { HttpEffect } from "effect/http";

import * as Amount from "#domain/Amount";
import { customerCookie, staffCookie } from "#domain/api/Access";
import type { Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import { Email } from "#domain/Text";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import * as Invoices from "#server/Invoices";
import { first, known, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import { addressIn } from "../support/places.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

const ask = Effect.fnUntraced(function* (person: Person, path: string, headers: Readonly<Record<string, string>> = {}) {
  const { answer } = yield* Backend;
  const token = Redacted.value(yield* operation(Sessions.begin(person, ["password"])));
  const { key } = person._tag === "Admin" ? staffCookie : customerCookie;
  const request = new Request(new URL(path, "https://my.example.com"), {
    headers: { "sec-fetch-site": "same-origin", cookie: `${key}=${token}`, ...headers },
  });
  const context = yield* Effect.context();
  return yield* Effect.promise(() => HttpEffect.toWebHandler(answer)(request, context));
});

const makeAdmin = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission>) {
  const writer = yield* Writer;
  const { id: roleId } = yield* known(first(writer.insert(tables.roles).values({ name, permissions }).returning()));
  const email = Email.make(`${name}@example.com`);
  const { id } = yield* known(
    first(
      writer
        .insert(tables.admins)
        .values({
          name,
          email,
          roleId,
          passwordHash: "",
          passwordSince: DateTime.makeUnsafe(0),
          language: "de",
          notices: {},
        })
        .returning(),
    ),
  );
  return { _tag: "Admin", id } as const;
});

/** One administrator must always be able to do everything. */
const accountant = operation(
  Effect.andThen(makeAdmin("everything", ["all"]), makeAdmin("books", ["billing", "reports.income", "reports.aging"])),
);

const bill = {
  lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(100), taxable: false }],
  due: World.begin,
} as const;

layer(services, { buildPerTest: true })("Downloads over HTTP", (test) => {
  test.effect("save an invoice under its name in the language of its customer, and send it only once", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { language: "zh-Hans" });
      const invoice = yield* World.onAccount(id, Invoices.raise(bill));
      const path = `/invoices/${invoice.id}/document`;
      const owner = yield* World.ownerOf(id);
      const answer = yield* ask(owner, `/api${path}`);
      assert.strictEqual(answer.status, 200);
      assert.strictEqual(answer.headers.get("content-type"), "application/pdf");
      assert.strictEqual(answer.headers.get("x-content-type-options"), "nosniff");
      assert.strictEqual(answer.headers.get("cache-control"), "private, no-cache");
      assert.strictEqual(
        answer.headers.get("content-disposition"),
        `attachment; filename*=UTF-8''${encodeURIComponent(`账单-${invoice.number}.pdf`)}`,
      );
      const etag = answer.headers.get("etag") ?? "";
      assert.match(etag, /^"[0-9a-f]{64}"$/);

      const again = yield* ask(owner, `/api${path}`, { "if-none-match": `"other", ${etag}` });
      assert.deepStrictEqual([again.status, yield* Effect.promise(() => again.text())], [304, ""]);
      assert.strictEqual(again.headers.get("etag"), etag);

      const forStaff = yield* ask(yield* accountant, `/api/staff${path}`);
      assert.deepStrictEqual([forStaff.status, forStaff.headers.get("etag")], [200, etag]);

      const { id: other } = yield* World.addCustomer("Charles");
      assert.strictEqual((yield* ask(yield* World.ownerOf(other), `/api${path}`)).status, 404);
    }),
  );

  test.effect("save a report for the spreadsheet of whoever asks", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyAddress: addressIn("DE") });
      const { id } = yield* World.addCustomer();
      yield* World.onAccount(id, Invoices.raise(bill));
      const grete = yield* accountant;
      const answer = yield* ask(grete, "/api/staff/reports/aging/file");
      assert.strictEqual(answer.status, 200);
      assert.strictEqual(answer.headers.get("content-type"), "text/csv; charset=utf-8");
      assert.strictEqual(
        answer.headers.get("content-disposition"),
        `attachment; filename*=UTF-8''aging-${World.begin}.csv`,
      );
      const text = yield* Effect.promise(() => answer.text());
      assert.isTrue(String.includes(";USD;1;1,00\r\n")(text), text);
      assert.strictEqual((yield* ask(grete, "/api/staff/reports/secrets/file")).status, 400);
      assert.strictEqual((yield* ask(grete, "/api/staff/reports/income?from=2025-01-01&until=2025-01-31")).status, 200);
      assert.strictEqual((yield* ask(grete, "/api/staff/reports/income?from=yesterday")).status, 400);
    }),
  );
});
