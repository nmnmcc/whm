import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Record, String } from "effect";

import { einvoicebe } from "#server/modules/accessPoints/EInvoiceBe";

import { ok, reply } from "../../support/authorities.ts";
import { type Received, type Reply, simulate } from "../../support/http.ts";

const key = "api-1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d";

/** e-invoice.be, answering with `answer`. */
const open = Effect.fnUntraced(function* (answer: (received: Received) => Reply) {
  const { http, received } = yield* simulate(answer);
  const driver = yield* Effect.provide(einvoicebe, yield* Layer.build(http));
  const accessPoint = yield* driver.open({ apiKey: key });
  return {
    accessPoint,
    received,
    calls: Effect.map(
      received,
      Array.map(({ method, url }) => `${method} ${url.pathname}`),
    ),
  };
});

const route = {
  sender: { scheme: "0208", value: "1018265814" },
  receiver: { scheme: "0204", value: "04011000-1234512345-06" },
};

describe("e-invoice.be", () => {
  it.effect("hands a document over as a file, and sends it from and to the Peppol IDs given", () =>
    Effect.gen(function* () {
      const { accessPoint, calls, received } = yield* open(({ url }) =>
        url.pathname === "/api/documents/ubl"
          ? reply(201, { id: "doc-4f8a2c6e", state: "DRAFT", created_at: "2026-12-21T10:00:00Z" })
          : ok({ id: "doc-4f8a2c6e", state: "TRANSIT", created_at: "2026-12-21T10:00:00Z" }),
      );
      const reference = yield* accessPoint.upload("<Invoice>Müller &amp; Co</Invoice>");
      assert.strictEqual(reference, "doc-4f8a2c6e");
      yield* accessPoint.send(reference, route);
      assert.deepStrictEqual(yield* calls, ["POST /api/documents/ubl", "POST /api/documents/doc-4f8a2c6e/send"]);
      const [uploaded, sent] = yield* received;
      assert(uploaded !== undefined && sent !== undefined);
      assert.strictEqual(uploaded.url.origin, "https://api.e-invoice.be");
      assert.isTrue(uploaded.isVerified);
      assert.strictEqual(uploaded.headers["authorization"], `Bearer ${key}`);
      assert.include(uploaded.body, 'name="file"; filename="document.xml"');
      assert.include(uploaded.body, "<Invoice>Müller &amp; Co</Invoice>");
      assert.deepStrictEqual(Record.fromEntries(sent.url.searchParams), {
        sender_peppol_scheme: "0208",
        sender_peppol_id: "1018265814",
        receiver_peppol_scheme: "0204",
        receiver_peppol_id: "04011000-1234512345-06",
      });
    }),
  );

  it.effect("takes a send of what is on its way already as done, so that nothing arrives twice", () =>
    Effect.gen(function* () {
      const { accessPoint } = yield* open(() => reply(405, { detail: "Document is not in draft state" }));
      yield* accessPoint.send("doc-1", route);
    }),
  );

  it.effect("tells what has become of a document", () =>
    Effect.gen(function* () {
      const states: Readonly<Record<string, string>> = {
        "doc-1": "DRAFT",
        "doc-2": "TRANSIT",
        "doc-3": "SENT",
        "doc-4": "FAILED",
      };
      const { accessPoint } = yield* open(({ url }) => {
        const id = Option.getOrElse(Array.last(String.split(url.pathname, "/")), () => "");
        return ok({ id, state: states[id] ?? "RECEIVED", created_at: "2026-12-21T10:00:00Z" });
      });
      assert.deepStrictEqual(yield* Effect.forEach(Record.keys(states), accessPoint.progress), [
        { state: "waiting" },
        { state: "transit" },
        { state: "delivered" },
        { state: "failed", detail: null },
      ]);
    }),
  );

  it.effect("says no in its own words, and is asked again when it is busy", () =>
    Effect.gen(function* () {
      const answers: ReadonlyArray<readonly [Reply, string, string]> = [
        [reply(400, { detail: "Document UBL is not validated yet" }), "Refused", "Document UBL is not validated yet"],
        [
          reply(422, { detail: [{ type: "missing", loc: ["body", "file"], msg: "Field required" }] }),
          "Refused",
          "Field required",
        ],
        [reply(401, { detail: "Invalid API key" }), "Refused", "e-invoice.be does not accept the API key."],
        [
          reply(429, { detail: "Too many requests, please try again later." }),
          "Unreachable",
          "Too many requests, please try again later.",
        ],
        [{ status: 500, body: "<html>" }, "Unreachable", "The answer has the status 500."],
      ];
      for (const [answer, reason, detail] of answers) {
        const { accessPoint } = yield* open(() => answer);
        const error = yield* Effect.flip(accessPoint.upload("<Invoice/>"));
        assert.deepStrictEqual([error.reason, error.detail], [reason, detail]);
      }
    }),
  );

  it.effect("puts no name into an address that is not one", () =>
    Effect.gen(function* () {
      const { accessPoint, calls } = yield* open(() => reply(201, { id: "../me", state: "DRAFT" }));
      const error = yield* Effect.flip(accessPoint.upload("<Invoice/>"));
      assert.strictEqual(error.reason, "Unreachable");
      assert.deepStrictEqual(yield* calls, ["POST /api/documents/ubl"]);
    }),
  );

  it.effect("is tried with the company of the key", () =>
    Effect.gen(function* () {
      const working = yield* open(() => ok({ name: "Example BV", peppol_ids: ["0208:1018265814"] }));
      yield* working.accessPoint.trial;
      assert.deepStrictEqual(yield* working.calls, ["GET /api/me/"]);
      const refused = yield* open(() => reply(401, { detail: "Invalid API key" }));
      assert.strictEqual((yield* Effect.flip(refused.accessPoint.trial)).reason, "Refused");
    }),
  );
});
