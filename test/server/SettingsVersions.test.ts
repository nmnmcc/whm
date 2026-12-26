/** What of the rules waits, what holds, and what once did. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { OwnAmount } from "#domain/OwnAmount";
import { CurrencyCode } from "#domain/Text";
import * as Currencies from "#server/Currencies";
import { inquiry, office, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import { answerOf } from "../support/desk.ts";
import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const save = (rules: Parameters<typeof Settings.save>[0]) => operation(Settings.save(rules));
const draft = (rules: Parameters<typeof Settings.draft>[0]) => operation(Settings.draft(rules));

const drafted = inquiry(Settings.drafted);
const waiting = Effect.map(drafted, ({ rules }) => rules);
const versions = Effect.map(inquiry(Settings.versions({})), ({ entries }) => entries);
const version = (number: number) => inquiry(Settings.version(number));

layer(World.layer, { buildPerTest: true })("The versions of the rules", (test) => {
  test.effect("say what each of them changed, who did it and why", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* save({ suspendAfter: 5, companyName: "Aoi" }).pipe(Desk.asAdmin(ada));
      yield* save({ suspendAfter: 9, companyName: "Aoi", note: "More time" }).pipe(Desk.asAdmin(ada));
      // Nothing is another than before.
      assert.strictEqual(yield* save({ suspendAfter: 9, note: "Again" }).pipe(Desk.asAdmin(ada)), 3);

      const [third, second, first, ...others] = yield* versions;
      World.isWith(third, { number: 3, note: "More time", rules: ["suspendAfter"], admin: "Ada" });
      World.isWith(second, { number: 2, note: "" });
      assert.sameMembers([...(second?.rules ?? [])], ["suspendAfter", "companyName"]);
      World.isWith(first, { number: 1, rules: [], admin: null });
      assert.isEmpty(others);

      const { before, until, values } = yield* version(3);
      assert.deepStrictEqual(before, { suspendAfter: 5 });
      assert.isNull(until);
      World.isWith(values, { suspendAfter: 9, companyName: "Aoi" });
      assert.deepStrictEqual((yield* version(2)).until, third?.publishedAt);
      World.isWith((yield* version(2)).values, { suspendAfter: 5, companyName: "Aoi" });
      // What was there before anybody changed it is known as well.
      World.isWith((yield* version(2)).before, { suspendAfter: 3 });
      assert.strictEqual(yield* answerOf(version(4)), "NotFound");
    }),
  );

  test.effect("come again by saving what was in one of them", () =>
    Effect.gen(function* () {
      yield* save({ suspendAfter: 5, companyName: "Aoi" });
      yield* save({ suspendAfter: 9, companyName: "Midori" });
      yield* save(Struct.pick((yield* version(2)).values, ["suspendAfter"]));
      World.isWith((yield* office).settings, { suspendAfter: 5, companyName: "Midori" });
      assert.deepStrictEqual(Array.map(yield* versions, Struct.get("number")), [4, 3, 2, 1]);
    }),
  );

  test.effect("never have rules that do not fit each other", () =>
    Effect.gen(function* () {
      const numbers = { format: "R-{NUMBER}", restarts: "never" as const };
      assert.strictEqual(yield* answerOf(save({ terminateAfter: 1 })), "termination_before_suspension");
      assert.strictEqual(
        yield* answerOf(save({ invoiceNumbers: numbers, creditNoteNumbers: numbers })),
        "numbers_alike",
      );
      assert.strictEqual(yield* answerOf(save({ untaxedCategory: "E" })), "exemption_unexplained");
      assert.lengthOf(yield* versions, 1);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The draft of the rules", (test) => {
  test.effect("changes nothing until it is published, and says who wanted what", () =>
    Effect.gen(function* () {
      const [ada, ben] = [yield* Desk.addAdmin("Ada"), yield* Desk.addAdmin("Ben")];
      yield* draft({ suspendAfter: 9, companyName: "Aoi" }).pipe(Desk.asAdmin(ada));
      yield* World.setDay("2025-01-16");
      // A form sends all of its rules. Ben changed only one.
      yield* draft({ suspendAfter: 9, companyName: "Midori" }).pipe(Desk.asAdmin(ben));

      const { changes, rules } = yield* drafted;
      assert.deepStrictEqual(rules, { suspendAfter: 9, companyName: "Midori" });
      assert.deepStrictEqual(
        Array.map(changes, ({ admin, rule }) => [rule, admin]),
        [
          ["companyName", "Ben"],
          ["suspendAfter", "Ada"],
        ],
      );
      World.isWith((yield* office).settings, { suspendAfter: 3, companyName: "wsctl" });
      assert.lengthOf(yield* versions, 1);

      yield* save({ suspendAfter: 9 }).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* waiting, { companyName: "Midori" });
    }),
  );

  test.effect("keeps no rule that is already as it is to be", () =>
    Effect.gen(function* () {
      yield* draft({ suspendAfter: 9, terminateAfter: 30, companyName: "Aoi" });
      yield* draft({ suspendAfter: 3 });
      assert.deepStrictEqual(yield* waiting, { terminateAfter: 30, companyName: "Aoi" });
      // Somebody else, or a program, may have it hold meanwhile. What they set to something else still waits.
      yield* save({ terminateAfter: 30, companyName: "Midori" });
      assert.deepStrictEqual(yield* waiting, { companyName: "Aoi" });
      yield* operation(Settings.undo("companyName"));
      assert.deepStrictEqual(yield* waiting, {});
    }),
  );

  test.effect("keeps that a rule is to have no value", () =>
    Effect.gen(function* () {
      yield* draft({ suspendAfter: null });
      assert.deepStrictEqual(yield* waiting, { suspendAfter: null });
      yield* operation(Settings.undo(null));
      assert.deepStrictEqual(yield* waiting, {});
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Amounts in the rules", (test) => {
  test.effect("are in the default currency in every version and in the draft", () =>
    Effect.gen(function* () {
      const [ten, twenty] = [OwnAmount.make(1000), OwnAmount.make(2000)];
      yield* save({ creditMinimum: ten });
      yield* save({ creditMinimum: twenty });
      yield* draft({ creditMinimum: ten, companyName: "Aoi" });
      yield* operation(Currencies.makeStandard(CurrencyCode.make("JPY")));

      const { creditMinimum: now } = (yield* office).settings;
      const { creditMinimum: first } = (yield* version(2)).values;
      assert.notStrictEqual(now, twenty);
      assert.notStrictEqual(first, ten);
      assert.strictEqual((yield* version(3)).values.creditMinimum, now);
      assert.deepStrictEqual((yield* version(3)).before, { creditMinimum: first });
      assert.deepStrictEqual(yield* waiting, { creditMinimum: first, companyName: "Aoi" });
      // Nobody has changed a rule.
      assert.lengthOf(yield* versions, 3);
    }),
  );
});
