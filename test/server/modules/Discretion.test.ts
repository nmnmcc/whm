import { assert, describe, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";

import { discreet } from "#server/modules/Discretion";
import { refused } from "#server/modules/ModuleError";

interface Account {
  readonly name: string;
  readonly password: Redacted.Redacted;
}

const account: Account = { name: "ada", password: Redacted.make("kept to oneself") };

/** A system that repeats everything it hears. */
const system = {
  name: "Echo",
  trial: refused("Nobody has the key 4711-0815."),
  create: ({ name, password }: Account) => refused(`${name} may not have ${Redacted.value(password)}.`),
  act: { start: (each: Account) => refused(`No machine for ${Redacted.value(each.password)}.`) },
};

describe("What went wrong elsewhere", () => {
  it.effect("is told without the secrets that a driver was given", () =>
    Effect.gen(function* () {
      const { act, create, name, trial } = discreet(system, { access: [{ key: Redacted.make("4711-0815") }] });
      const detailOf = (effect: typeof trial) => Effect.map(Effect.flip(effect), ({ detail }) => detail);
      assert.strictEqual(name, "Echo");
      assert.strictEqual(yield* detailOf(trial), "Nobody has the key ••••••••.");
      assert.strictEqual(yield* detailOf(create(account)), "ada may not have ••••••••.");
      assert.strictEqual(yield* detailOf(act.start(account)), "No machine for ••••••••.");
    }),
  );
});
