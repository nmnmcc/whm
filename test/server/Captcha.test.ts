import { assert, layer } from "@effect/vitest";
import { Array, Context, Duration, Effect, Layer, Redacted, Schema } from "effect";
import { Digest } from "effect/crypto";
import { TestClock } from "effect/testing";

import { work } from "#components/Proving";
import type { ActorKind } from "#domain/Actor";
import type { CaptchaInput, Puzzle } from "#domain/Captcha";
import { Refused, type Unproven } from "#domain/Errors";
import { UserId } from "#domain/Ids";
import * as Captcha from "#server/Captcha";
import { Http } from "#server/modules/Http";
import { operation } from "#server/Operation";

import { simulate } from "../support/http.ts";
import * as World from "../support/world.ts";

const stranger: ActorKind = { _tag: "Guest", ip: "198.51.100.7" };
const customer: ActorKind = {
  _tag: "User",
  id: UserId.make("01948a3e-0000-7000-8000-000000000000"),
  contactId: null,
  ip: "",
};

/** What came of showing something: whether it was let through, or else what is to be solved. */
const outcome = <R>(effect: Effect.Effect<void, Unproven, R>) =>
  Effect.match(effect, {
    onFailure: ({ puzzle }): Puzzle | "through" => puzzle,
    onSuccess: (): Puzzle | "through" => "through",
  });

const refusal = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : "failed"),
    onSuccess: (): string => "done",
  });

/** Asks, and solves the puzzle that comes back. */
const solved = Effect.fnUntraced(function* () {
  const asked = yield* outcome(Captcha.check("signIn", stranger, undefined));
  if (asked === "through" || asked._tag !== "Work") return yield* Effect.die("Nothing to solve");
  return yield* work(yield* Digest.Digest)(asked);
});

const choose = (input: Partial<CaptchaInput>) =>
  operation(Captcha.save({ kind: "work", places: ["signIn"], who: "visitors", siteKey: "", ...input }));

layer(World.layer, { buildPerTest: true })("Showing that a person is there", (test) => {
  test.effect("takes the puzzle of wsctl once, and only in time", () =>
    Effect.gen(function* () {
      const asked = yield* outcome(Captcha.check("signIn", stranger, undefined));
      assert.isTrue(asked !== "through" && asked._tag === "Work" && asked.bits === 16);
      const solution = yield* solved();
      assert.strictEqual(yield* outcome(Captcha.check("signIn", stranger, solution)), "through");
      assert.notStrictEqual(yield* outcome(Captcha.check("signIn", stranger, solution)), "through");

      const late = yield* solved();
      yield* TestClock.adjust(Duration.minutes(11));
      assert.notStrictEqual(yield* outcome(Captcha.check("signIn", stranger, late)), "through");
      const made = yield* Effect.forEach(["", "nothing", "a.b.c", `${late}0`, "x.1"], (shown) =>
        outcome(Captcha.check("signIn", stranger, shown)),
      );
      assert.isFalse(made.includes("through"));
    }),
  );

  test.effect("asks only where the operator wants it, and whom", () =>
    Effect.gen(function* () {
      // From the start: strangers, where programs do the most harm.
      World.isWith(yield* Captcha.view, { kind: "work", who: "visitors", hasSecret: false });
      assert.strictEqual(yield* outcome(Captcha.check("domainSearch", stranger, undefined)), "through");
      assert.strictEqual(yield* outcome(Captcha.check("signIn", customer, undefined)), "through");
      assert.notStrictEqual(yield* outcome(Captcha.check("registration", stranger, undefined)), "through");

      yield* choose({ places: ["domainSearch"], who: "everybody" });
      assert.notStrictEqual(yield* outcome(Captcha.check("domainSearch", customer, undefined)), "through");
      assert.strictEqual(yield* outcome(Captcha.check("signIn", stranger, undefined)), "through");

      yield* choose({ kind: "none", places: ["domainSearch"], who: "everybody" });
      assert.strictEqual(yield* outcome(Captcha.check("domainSearch", stranger, undefined)), "through");
    }),
  );

  test.effect("has hCaptcha and Turnstile say whether a token is good", () =>
    Effect.gen(function* () {
      const { http, received } = yield* simulate(({ body }) => ({
        body: new URLSearchParams(body).get("response") === "good" ? '{"success":true}' : '{"success":false}',
      }));
      const services = yield* Layer.build(http);
      const asking = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        Effect.provideService(effect, Http, Context.get(services, Http));

      assert.strictEqual(yield* refusal(choose({ kind: "hcaptcha", siteKey: "site" })), "captcha_incomplete");
      const secret = Redacted.make("0x0000000000000000000000000000000000000000");
      assert.strictEqual(yield* refusal(choose({ kind: "hcaptcha", secret })), "captcha_incomplete");
      yield* choose({ kind: "hcaptcha", siteKey: "site", secret });
      World.isWith(yield* Captcha.view, { kind: "hcaptcha", siteKey: "site", hasSecret: true });
      // The secret stays when it is not given again.
      yield* choose({ kind: "hcaptcha", siteKey: "site" });
      assert.deepStrictEqual(yield* outcome(Captcha.check("signIn", stranger, undefined)), {
        _tag: "Widget",
        service: "hcaptcha",
        siteKey: "site",
      });
      assert.strictEqual(yield* asking(outcome(Captcha.check("signIn", stranger, "good"))), "through");
      assert.notStrictEqual(yield* asking(outcome(Captcha.check("signIn", stranger, "bad"))), "through");
      const [asked] = yield* received;
      assert.strictEqual(asked?.url.href, "https://api.hcaptcha.com/siteverify");
      const form = new URLSearchParams(asked?.body);
      assert.deepStrictEqual(
        Array.map(["secret", "response", "remoteip", "sitekey"], (name) => form.get(name)),
        [Redacted.value(secret), "good", "198.51.100.7", "site"],
      );

      // The secret of one service is none of another.
      assert.strictEqual(yield* refusal(choose({ kind: "turnstile", siteKey: "site" })), "captcha_incomplete");
      yield* choose({ kind: "turnstile", siteKey: "site", secret });
      assert.strictEqual(yield* asking(outcome(Captcha.check("signIn", stranger, "good"))), "through");
      const all = yield* received;
      assert.strictEqual(all[all.length - 1]?.url.href, "https://challenges.cloudflare.com/turnstile/v0/siteverify");

      // Without an answer of the service, nobody gets through.
      assert.notStrictEqual(yield* outcome(Captcha.check("signIn", stranger, "good")), "through");
    }).pipe(Effect.scoped),
  );
});
