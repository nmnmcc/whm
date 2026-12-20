import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Schema } from "effect";

import { Enclosures, Files, packing, problemOf, problemOfAll } from "#components/Files";

const limits = { types: [".txt", ".png"], megabytes: 1, most: 3 };
const file = (name: string, size = 3) => new File([new Uint8Array(size)], name);

describe("Files", () => {
  it("tells what is wrong with a file before it is sent", () => {
    assert.isUndefined(problemOf(file("Log.TXT"), limits));
    assert.isUndefined(problemOf(file("full.png", 2 ** 20), limits));
    assert.deepStrictEqual(problemOf(file("large.png", 2 ** 20 + 1), limits), {
      _tag: "Misshapen",
      shape: "file_size",
    });
    assert.isUndefined(problemOf(file("run.exe"), { ...limits, types: null }));
    for (const name of ["run.exe", "txt", "log.txt.exe", "png"]) {
      assert.deepStrictEqual(problemOf(file(name), limits), { _tag: "Misshapen", shape: "file_type" });
    }
  });

  it("takes only as many as a message can have", () => {
    const most = Array.makeBy(limits.most, (index) => file(`${index}.txt`));
    assert.isUndefined(problemOfAll(most, limits));
    assert.isDefined(problemOfAll([...most, file("more.txt")], limits));
    const isAccepted = Schema.is(Enclosures);
    assert.isTrue(isAccepted({ files: most, limits }));
    assert.isFalse(isAccepted({ files: [...most, file("more.txt")], limits }));
    assert.isFalse(isAccepted({ files: [file("run.exe")], limits }));
  });

  it.effect("are not kept with the page", () =>
    Effect.gen(function* () {
      const codec = Schema.toCodecJson(Files);
      assert.isNull(yield* Schema.encodeEffect(codec)([file("a.txt")]));
      assert.deepStrictEqual(yield* Schema.decodeEffect(codec)(null), []);
    }),
  );

  it("travel beside the rest of the form", () => {
    const pack = packing(Schema.Struct({ message: Schema.String }));
    const data = pack({ message: "Hello" }, [file("a.txt"), file("b.txt")]);
    assert.strictEqual(data.get("input"), `{"message":"Hello"}`);
    assert.deepStrictEqual(
      Array.map(data.getAll("files"), (each) => (each instanceof File ? each.name : each)),
      ["a.txt", "b.txt"],
    );
  });
});
