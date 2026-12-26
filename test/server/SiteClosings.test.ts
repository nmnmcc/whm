/** When the pages for customers are closed. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Option } from "effect";
import { TestClock } from "effect/testing";

import type { SiteClosingInput } from "#domain/SiteClosings";
import { inquiry, operation } from "#server/Operation";
import * as SiteClosings from "#server/SiteClosings";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const input: SiteClosingInput = {
  startsAt: null,
  endsAt: null,
  announcedFor: 24,
  text: { en: "New discs" },
  url: null,
};

const inHours = (hours: number) => Effect.map(DateTime.now, DateTime.add({ hours }));

layer(World.layer, { buildPerTest: true })("The pages for customers", (test) => {
  test.effect("are announced, closed and open again by plan, which stays in the record", () =>
    Effect.gen(function* () {
      yield* World.setRules({ companyName: "One Hosting" });
      const root = yield* Desk.addAdmin("Root");
      const save = (given: SiteClosingInput) => operation(SiteClosings.save(given)).pipe(Desk.asAdmin(root));
      const [startsAt, endsAt] = [yield* inHours(48), yield* inHours(50)];
      yield* save({ ...input, startsAt, endsAt });
      assert.deepStrictEqual(yield* SiteClosings.standing, { closed: null, announced: null });

      yield* TestClock.adjust("25 hours");
      World.isWith((yield* SiteClosings.standing).announced ?? {}, { startsAt, endsAt });

      yield* TestClock.adjust("23 hours");
      const { announced, closed } = yield* SiteClosings.standing;
      assert.isNull(announced);
      assert(closed !== null);
      assert.strictEqual(yield* SiteClosings.secondsLeft(closed), 7200);
      // Once it has begun, only its end can be another one.
      const later = yield* inHours(3);
      yield* save({ ...input, startsAt: later, endsAt: later });
      World.isWith((yield* inquiry(SiteClosings.view)).next ?? {}, { startsAt, endsAt: later, by: "Root" });

      yield* TestClock.adjust("3 hours");
      assert.isNull((yield* SiteClosings.standing).closed);
      const { isClosed, next, past } = yield* inquiry(SiteClosings.view);
      assert.isFalse(isClosed);
      assert.isNull(next);
      assert.lengthOf(past, 1);
    }),
  );

  test.effect("are closed at once until somebody opens them, and what is only planned is taken back", () =>
    Effect.gen(function* () {
      const root = yield* Desk.addAdmin("Root");
      const save = (given: SiteClosingInput) => operation(SiteClosings.save(given)).pipe(Desk.asAdmin(root));
      const end = operation(SiteClosings.end()).pipe(Desk.asAdmin(root));
      World.isWith(yield* Effect.flip(end), { _tag: "NotFound" });

      yield* save({ ...input, startsAt: yield* inHours(48) });
      yield* end;
      assert.deepStrictEqual(yield* inquiry(SiteClosings.view), { isClosed: false, next: null, past: [] });

      yield* save(input);
      assert.isTrue((yield* inquiry(SiteClosings.view)).isClosed);
      yield* TestClock.adjust("45 minutes");
      yield* end;
      const { past } = yield* inquiry(SiteClosings.view);
      assert.deepStrictEqual(
        Array.map(past, ({ endsAt, startsAt }) =>
          Option.map(Option.fromNullOr(endsAt), (at) => Duration.toMinutes(DateTime.distance(startsAt, at))),
        ),
        [Option.some(45)],
      );

      // Two in a row leave no gap between them, and do not overlap.
      yield* save({ ...input, url: new URL("https://status.example/") });
      assert.lengthOf((yield* inquiry(SiteClosings.view)).past, 1);
    }),
  );

  test.effect("do not close for a time that is over", () =>
    Effect.gen(function* () {
      const root = yield* Desk.addAdmin("Root");
      const given = { ...input, startsAt: yield* inHours(-3), endsAt: yield* inHours(-1) };
      const refused = yield* Effect.flip(operation(SiteClosings.save(given)).pipe(Desk.asAdmin(root)));
      World.isWith(refused, { _tag: "Refused", rule: "end_before_begin" });
    }),
  );
});
