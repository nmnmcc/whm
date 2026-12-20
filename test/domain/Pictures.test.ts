import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { PictureId } from "#domain/Ids";
import { markOf, pictureAt, pictureTypeOf, withAddresses } from "#domain/Pictures";

const id = PictureId.make("0199aaaa-bbbb-7ccc-8ddd-eeeeeeeeeeee");
const bytes = (...values: ReadonlyArray<number>) => new Uint8Array([...values, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe("Pictures", () => {
  it("are found by what stands for them in a text, and by nothing else", () => {
    assert.strictEqual(markOf({ id, name: "a [1]].png" }), `![a 1.png](pictures/${id})`);
    assert.deepStrictEqual(pictureAt(`pictures/${id}`), Option.some(id));
    for (const other of [`/pictures/${id}`, `pictures/${id}/x`, "pictures/1", `https://a.example/pictures/${id}`]) {
      assert.deepStrictEqual(pictureAt(other), Option.none(), other);
    }
  });

  it("get whole addresses only where a picture or a link stands", () => {
    const text = `![a](pictures/${id}) pictures/${id} [b](pictures/${id}) ![c](pictures/x)`;
    assert.strictEqual(
      withAddresses(text, (picture) => `https://a.example/${picture}`),
      `![a](https://a.example/${id}) pictures/${id} [b](https://a.example/${id}) ![c](pictures/x)`,
    );
  });

  it("are told by their first bytes", () => {
    assert.deepStrictEqual(
      pictureTypeOf(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
      Option.some("image/png"),
    );
    assert.deepStrictEqual(pictureTypeOf(bytes(0xff, 0xd8, 0xff)), Option.some("image/jpeg"));
    assert.deepStrictEqual(pictureTypeOf(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)), Option.some("image/gif"));
    const webp = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50);
    assert.deepStrictEqual(pictureTypeOf(webp), Option.some("image/webp"));
    const markup = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>");
    assert.deepStrictEqual(pictureTypeOf(markup), Option.none());
    assert.deepStrictEqual(pictureTypeOf(new Uint8Array()), Option.none());
  });
});
