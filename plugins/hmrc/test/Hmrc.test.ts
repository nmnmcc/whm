import { assert, layer } from "@effect/vitest";
import {
  database,
  json,
  open,
  problemsOf,
  type Reply,
  services,
  simulate,
  vatNumber as number,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Layer, Option, pipe, Record, type Schema } from "effect";

import { hmrc } from "../src/Hmrc.ts";
import plugin from "../src/index.ts";

const british = number("GB 553 5571 81");
const own = number("GB146295999727");

const settings = { clientId: "cid", clientSecret: "s3cret", sandbox: false };
const lookUp = "GET /organisations/vat/check-vat-number/lookup/553557181";
const lookUpFor = `${lookUp}/146295999727`;
const signIn = "POST /oauth/token";

const token = (value: string) =>
  json({ access_token: value, token_type: "bearer", expires_in: 14_400, scope: "read:vat" });

const target = {
  name: "Credite Sberger Donal Inc.",
  vatNumber: "553557181",
  address: { line1: "131B Barton Hamlet", postcode: "SW97 5CK", countryCode: "GB" },
};
const problem = (status: number, code: string): Reply => json({ code, message: "It is so." }, status);

/** HMRC, which gives a token and then these answers. */
const answering = (answers: Readonly<Record<string, Reply>>) =>
  open(hmrc, settings, ({ method, url }) =>
    pipe(
      Record.get(answers, `${method} ${url.pathname}`),
      Option.getOrElse(() => (method === "POST" ? token("tok-1") : problem(404, "NOT_FOUND"))),
    ),
  );

const trial = (answers: Readonly<Record<string, Reply>>) =>
  Effect.flatMap(answering(answers), ({ opened: authority }) => authority.trial ?? Effect.die("It cannot be tried."));

layer(database())("HMRC", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("says whose number it is, and gives a proof of the question", () =>
    Effect.gen(function* () {
      const { opened: authority, received } = yield* answering({
        [lookUpFor]: json({ target, requester: "146295999727", consultationNumber: "ABC-DEF-GHI" }),
      });
      assert.deepStrictEqual(yield* authority.check(british, own), {
        isValid: true,
        name: "Credite Sberger Donal Inc.",
        address: "131B Barton Hamlet\nSW97 5CK\nGB",
        reference: "ABC-DEF-GHI",
      });
      const [signedIn, looked] = yield* received;
      assert(signedIn !== undefined && looked !== undefined);
      assert.deepStrictEqual(Record.fromEntries(new URLSearchParams(signedIn.body)), {
        grant_type: "client_credentials",
        client_id: "cid",
        client_secret: "s3cret",
        scope: "read:vat",
      });
      assert.strictEqual(looked.url.origin, "https://api.service.hmrc.gov.uk");
      assert.deepInclude(looked.headers, {
        accept: "application/vnd.hmrc.2.0+json",
        authorization: "Bearer tok-1",
      });
    }),
  );

  it.effect("does not know a number that it does not find", () =>
    Effect.gen(function* () {
      const { opened: authority, calls } = yield* answering({});
      const { isValid } = yield* authority.check(british, null);
      assert.isFalse(isValid);
      assert.deepStrictEqual(yield* calls, [signIn, lookUp]);
    }),
  );

  it.effect("is asked without the operator's number if it may be the wrong one", () =>
    Effect.gen(function* () {
      const { opened: authority, calls } = yield* answering({
        [lookUpFor]: problem(400, "INVALID_REQUEST"),
        [lookUp]: json({ target }),
      });
      const { isValid, reference } = yield* authority.check(british, own);
      assert.deepStrictEqual([isValid, reference], [true, ""]);
      assert.deepStrictEqual(yield* calls, [signIn, lookUpFor, lookUp]);

      const strict = yield* answering({
        [lookUpFor]: problem(400, "INVALID_REQUEST"),
        [lookUp]: problem(400, "INVALID_REQUEST"),
      });
      assert.deepInclude(yield* strict.opened.check(british, own), { isValid: false });
    }),
  );

  it.effect("signs in once for as long as the token is valid", () =>
    Effect.gen(function* () {
      const { http, received } = yield* simulate(({ method }) =>
        method === "POST" ? token("tok-1") : json({ target }),
      );
      const context = yield* Layer.build(services(http));
      const authority = yield* Effect.provide(hmrc.open(settings), context);
      yield* Effect.all([authority.check(british, null), authority.check(british, null)]);
      assert.deepStrictEqual(
        Array.map(yield* received, ({ method, url }) => `${method} ${url.pathname}`),
        [signIn, lookUp, lookUp],
      );
    }),
  );

  it.effect("gives a new token when the old one has ended", () =>
    Effect.gen(function* () {
      const tokens = [token("tok-1"), token("tok-2")];
      const { opened: authority, calls } = yield* open(hmrc, settings, ({ headers, method }) =>
        method === "POST"
          ? (tokens.shift() ?? problem(500, "NO_MORE"))
          : headers["authorization"] === "Bearer tok-2"
            ? json({ target })
            : problem(401, "INVALID_CREDENTIALS"),
      );
      assert.deepInclude(yield* authority.check(british, null), { isValid: true });
      assert.deepStrictEqual(yield* calls, [signIn, lookUp, signIn, lookUp]);
    }),
  );

  it.effect("says nothing about a number when it is busy, or when it does not let the operator in", () =>
    Effect.gen(function* () {
      const reasonOf = Effect.fnUntraced(function* (answers: Readonly<Record<string, Reply>>) {
        const { opened: authority } = yield* answering(answers);
        const { detail, reason } = yield* Effect.flip(authority.check(british, null));
        return [reason, detail];
      });
      const refusal = { error: "invalid_client", error_description: "invalid client id or secret" };
      assert.deepStrictEqual(
        yield* Effect.forEach(
          Array.make(
            { [lookUp]: problem(429, "MESSAGE_THROTTLED_OUT") },
            { [lookUp]: problem(500, "INTERNAL_SERVER_ERROR") },
            { [lookUp]: problem(403, "FORBIDDEN") },
            { [signIn]: json(refusal, 401) },
          ),
          reasonOf,
        ),
        [
          ["Unreachable", "MESSAGE_THROTTLED_OUT: It is so."],
          ["Unreachable", "INTERNAL_SERVER_ERROR: It is so."],
          ["Refused", "FORBIDDEN: It is so."],
          ["Refused", "invalid client id or secret"],
        ],
      );
    }),
  );

  it.effect("is tried with a number that nobody has, which it must not find", () =>
    Effect.gen(function* () {
      yield* trial({});
      const error = yield* Effect.flip(trial({ [signIn]: json({ error: "invalid_client" }, 401) }));
      assert.strictEqual(error.reason, "Refused");
    }),
  );

  it.effect("needs both the name and the secret of the program", () =>
    Effect.gen(function* () {
      const incomplete: Schema.Json = { clientId: "cid", sandbox: true };
      const error = yield* Effect.flip(open(hmrc, incomplete, () => problem(404, "NOT_FOUND")));
      assert.strictEqual(error.reason, "Refused");
    }),
  );
});
