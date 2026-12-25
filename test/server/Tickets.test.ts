/** What only HTTP adds to tickets: forms with files, and files that are sent back. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Record, Redacted, Schema, String } from "effect";
import { HttpEffect } from "effect/http";
import { TestClock } from "effect/testing";

import { customerCookie } from "#domain/api/Access";
import type { CustomerId, DepartmentId } from "#domain/Ids";
import { OpenedTicket, TicketView } from "#domain/Support";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import { addDepartment, stored } from "../support/desk.ts";
import { proven } from "../support/proof.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

/** Sends a request as a browser does, which shows that a person is there where it is asked to. */
const ask = Effect.fnUntraced(function* (path: string, request: RequestInit = {}) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const url = new URL(path, "https://my.example.com");
  return yield* proven((proof) =>
    Effect.promise(() => {
      const headers = new Headers(request.headers);
      Array.forEach(Record.toEntries(proof), ([name, value]) => headers.set(name, value));
      return handle(new Request(url, { ...request, headers }), context);
    }),
  );
});

/** A form with what a page has in JSON, and some files. */
const form = (input: Schema.Json, ...files: ReadonlyArray<File>) =>
  Effect.map(Schema.encodeEffect(Schema.fromJsonString(Schema.Json))(input), (text) => {
    const body = new FormData();
    body.set("input", text);
    Array.forEach(files, (file) => {
      body.append("files", file);
    });
    return { method: "POST", body } satisfies RequestInit;
  });

const bodyOf =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (response: Response) =>
    Effect.flatMap(
      Effect.promise(() => response.json()),
      Schema.decodeUnknownEffect(Schema.toCodecJson(schema)),
    );

const guest = (departmentId: DepartmentId) => ({
  departmentId,
  subject: "Hosting",
  message: "How much is it?",
  name: "Grace Hopper",
  email: "grace@example.org",
  language: "en",
  answers: {},
});

const cookieOf = (id: CustomerId) =>
  Effect.map(
    operation(Effect.flatMap(Effect.orDie(World.ownerOf(id)), (person) => Sessions.begin(person, ["password"]))),
    (token) => ({
      cookie: `${customerCookie.key}=${Redacted.value(token)}`,
      "sec-fetch-site": "same-origin",
    }),
  );

const file = (name: string, content = "<script>alert(1)</script>") => new File([content], name, { type: "text/html" });

layer(services, { buildPerTest: true })("Tickets over HTTP", (test) => {
  test.effect("take a form with files from a guest, who gets them back with the key alone", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      yield* World.setRules({ attachmentTypes: [".txt", ".html"] });
      const sent = yield* form(guest(desk), file("grüße (1).html"), file("notes.txt", "Hello"));
      const { key, number } = yield* Effect.flatMap(ask("/api/guest-tickets", sent), bodyOf(OpenedTicket));
      const page = `/api/guest-tickets/${number}`;
      const query = `?key=${Redacted.value(key ?? Redacted.make(""))}`;
      const { replies } = yield* Effect.flatMap(ask(`${page}${query}`), bodyOf(TicketView));
      const [html, text] = Array.flatMap(replies, ({ attachments }) => attachments);
      assert.strictEqual(html?.name, "grüße (1).html");

      const { headers, status } = yield* ask(`${page}/attachments/${html?.id}${query}`);
      assert.strictEqual(status, 200);
      // Whatever it is, no browser shows it as a page of this site.
      assert.strictEqual(headers.get("content-type"), "application/octet-stream");
      assert.strictEqual(
        headers.get("content-disposition"),
        "attachment; filename*=UTF-8''gr%C3%BC%C3%9Fe%20%281%29.html",
      );
      assert.strictEqual(headers.get("x-content-type-options"), "nosniff");
      assert.strictEqual(headers.get("cache-control"), "private, no-store");

      const plain = yield* ask(`${page}/attachments/${text?.id}${query}`);
      assert.strictEqual(plain.headers.get("content-length"), "5");
      assert.strictEqual(yield* Effect.promise(() => plain.text()), "Hello");
      assert.strictEqual((yield* ask(`${page}/attachments/${text?.id}?key=wrong`)).status, 404);
      assert.strictEqual((yield* ask(`${page}/attachments/${text?.id}`)).status, 400);
    }),
  );

  test.effect("take a form without files from a customer", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk", { customersOnly: true });
      const { id } = yield* World.addCustomer();
      const headers = yield* cookieOf(id);
      const input = {
        departmentId: desk,
        subject: "No mail",
        message: "None",
        priority: "low",
        serviceId: null,
        answers: {},
      };
      const response = yield* ask("/api/tickets", { ...(yield* form(input)), headers });
      const { key, number } = yield* bodyOf(OpenedTicket)(response);
      assert.isNull(key);
      const answer = yield* ask(`/api/tickets/${number}/replies`, { ...(yield* form({ message: "Hello?" })), headers });
      assert.strictEqual(answer.status, 204);
      const { replies } = yield* Effect.flatMap(ask(`/api/tickets/${number}`, { headers }), bodyOf(TicketView));
      assert.deepStrictEqual(
        Array.map(replies, ({ message }) => message),
        ["None", "Hello?"],
      );
      // Only those who are signed in see the departments for customers.
      const choices = (request: RequestInit) =>
        Effect.flatMap(ask("/api/departments", request), (departments) => Effect.promise(() => departments.json()));
      assert.lengthOf(yield* choices({ headers }), 1);
      assert.lengthOf(yield* choices({}), 0);
    }),
  );

  test.effect("take only so much from one visitor in an hour, whether or not there is such a ticket", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const { key, number } = yield* Effect.flatMap(
        Effect.flatMap(form(guest(desk)), (sent) => ask("/api/guest-tickets", sent)),
        bodyOf(OpenedTicket),
      );
      const reply = (secret: string) =>
        Effect.gen(function* () {
          const path = `/api/guest-tickets/${number}/replies?key=${secret}`;
          return (yield* ask(path, yield* form({ message: "Hello?" }, file("a.txt")))).status;
        });
      const own = Redacted.value(key ?? Redacted.make(""));
      const statuses = yield* Effect.forEach(Array.range(1, 60), (index) => reply(index % 2 === 0 ? "wrong" : own));
      assert.deepStrictEqual(Array.dedupe(statuses), [204, 404, 429]);
      assert.strictEqual(
        Array.countBy(statuses, (status) => status === 429),
        1,
      );
      yield* TestClock.adjust("1 hour");
      assert.strictEqual(yield* reply(own), 204);
    }),
  );

  test.effect("refuse files that are not accepted, and cut off whoever sends far more", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      yield* World.setRules({ attachmentTypes: [".txt"], attachmentMegabytes: 1 });
      const megabyte = String.repeat(1024 * 1024)("x");
      const open = (...files: ReadonlyArray<File>) =>
        Effect.gen(function* () {
          const response = yield* ask("/api/guest-tickets", yield* form(guest(desk), ...files));
          return [response.status, response.status === 409 ? yield* Effect.promise(() => response.json()) : null];
        });
      const refused = { rule: "attachment_refused" };
      const [type, problem] = yield* open(file("run.exe"));
      assert.strictEqual(type, 409);
      assert.deepInclude(problem, { ...refused, detail: "run.exe" });
      const [size, other] = yield* open(file("a.txt"), file("large.txt", `${megabyte}x`));
      assert.strictEqual(size, 409);
      assert.deepInclude(other, { ...refused, detail: "large.txt" });
      const [many, last] = yield* open(...Array.makeBy(11, (index) => file(`${index}.txt`)));
      assert.strictEqual(many, 409);
      assert.deepInclude(last, { rule: "attachments_too_many" });

      const [cutBySize] = yield* open(...Array.makeBy(12, (index) => file(`${index}.txt`, megabyte)));
      assert.strictEqual(cutBySize, 413);
      const [cutByNumber] = yield* open(...Array.makeBy(100, (index) => file(`${index}.txt`)));
      assert.strictEqual(cutByNumber, 413);
      assert.deepStrictEqual(yield* stored, []);
    }),
  );
});
