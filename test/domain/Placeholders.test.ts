import { assert, describe, it } from "@effect/vitest";
import { Option, String } from "effect";

import { unknownIn } from "#domain/Placeholders";

const isUnknown = (text: string) => Option.isSome(unknownIn(text, []));

describe("The words in double braces", () => {
  it("are left alone in code, which begins and ends with as many marks", () => {
    assert.isTrue(isUnknown("Write {{this}}."));
    assert.isFalse(isUnknown("Write `{{this}}`, or ``a ` and {{this}}``."));
    assert.isFalse(isUnknown("~~~~\n{{this}}\n~~~~"));
    assert.isTrue(isUnknown("``` {{this}} `"));
  });

  it("are found in the time that the length of a text takes, whatever it consists of", () => {
    const before = performance.now();
    for (const mark of ["`", "~"]) assert.isTrue(isUnknown(`${String.repeat(99_000)(mark)} {{this}}`));
    assert.isBelow(performance.now() - before, 1000);
  });
});
