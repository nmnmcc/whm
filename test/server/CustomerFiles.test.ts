import { assert, layer } from "@effect/vitest";
import { Array, Effect, Stream, Struct } from "effect";

import type { FileInput } from "#domain/CustomerFiles";
import type { CustomerFileId, CustomerId } from "#domain/Ids";
import * as Attachments from "#server/Attachments";
import * as CustomerFiles from "#server/CustomerFiles";
import { inquiry, ofAccount } from "#server/Operation";
import * as Stores from "#server/stores/Stores";

import { answerOf, upload } from "../support/desk.ts";
import * as World from "../support/world.ts";

const keep = (customerId: CustomerId, input: FileInput, files = [upload("contract.pdf", "signed")]) =>
  Attachments.withFiles(files, (stored) => World.onAccount(customerId, CustomerFiles.add(input, stored)), "accounts");

const asCustomer = <A, E, R>(customerId: CustomerId, effect: Effect.Effect<A, E, R>) =>
  inquiry(ofAccount(customerId)(effect));

const contentOf = (customerId: CustomerId, id: CustomerFileId) =>
  Effect.flatMap(asCustomer(customerId, CustomerFiles.ownFile(id)), ({ content }) =>
    Stream.mkString(Stream.decodeText(content)),
  );

layer(World.layer, { buildPerTest: true })("Files of an account", (test) => {
  test.effect("are seen by the customer only once they are shared", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const contract = yield* keep(id, { title: "Contract 2025", shared: true });
      const memo = yield* keep(id, { title: "Credit check", shared: false }, [upload("check.txt", "fine")]);
      assert.deepStrictEqual(
        Array.map(yield* inquiry(CustomerFiles.list(id)), ({ shared, title }) => [title, shared]),
        [
          ["Credit check", false],
          ["Contract 2025", true],
        ],
      );
      assert.deepStrictEqual(Array.map(yield* asCustomer(id, CustomerFiles.ownList), Struct.get("title")), [
        "Contract 2025",
      ]);
      assert.strictEqual(yield* contentOf(id, contract), "signed");
      assert.strictEqual(yield* answerOf(contentOf(id, memo)), "NotFound");

      yield* World.onAccount(id, CustomerFiles.edit(memo, { title: "Credit check", shared: true }));
      assert.strictEqual(yield* contentOf(id, memo), "fine");
    }),
  );

  test.effect("belong to their account", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const contract = yield* keep(id, { title: "Contract", shared: true });
      assert.strictEqual(yield* answerOf(contentOf(other, contract)), "NotFound");
      assert.strictEqual(yield* answerOf(inquiry(CustomerFiles.download(other, contract))), "NotFound");
      assert.strictEqual(yield* answerOf(World.onAccount(other, CustomerFiles.remove(contract))), "NotFound");
      yield* World.onAccount(id, CustomerFiles.remove(contract));
      assert.deepStrictEqual(yield* asCustomer(id, CustomerFiles.ownList), []);
    }),
  );

  test.effect("take one file, and are counted where files lie", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* answerOf(keep(id, { title: "Nothing", shared: false }, [])), "file_missing");
      assert.strictEqual(
        yield* answerOf(keep(id, { title: "Two", shared: false }, [upload("one.txt"), upload("two.txt")])),
        "attachments_too_many",
      );
      yield* keep(id, { title: "Contract", shared: false });
      const { kinds } = yield* inquiry(Stores.view);
      assert.deepStrictEqual(
        Array.map(
          Array.filter(kinds, ({ kind }) => kind === "accounts"),
          Struct.pick(["kind", "files"]),
        ),
        [{ kind: "accounts", files: 1 }],
      );
    }),
  );
});
