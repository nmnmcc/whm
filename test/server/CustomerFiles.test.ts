import { assert, layer } from "@effect/vitest";
import { Array, Effect, Stream, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { FileInput, OwnFileInput } from "#domain/CustomerFiles";
import type { CustomerFileId, CustomerId } from "#domain/Ids";
import * as Attachments from "#server/Attachments";
import * as CustomerFiles from "#server/CustomerFiles";
import { inquiry, ofAccount } from "#server/Operation";
import * as Stores from "#server/stores/Stores";

import { answerOf, telling, upload } from "../support/desk.ts";
import * as World from "../support/world.ts";

const fileOf = (title: string, standing: FileInput["standing"], values: Partial<FileInput> = {}): FileInput => ({
  title,
  standing,
  signBy: null,
  serviceId: null,
  ...values,
});

const keep = (customerId: CustomerId, input: FileInput, files = [upload("contract.pdf", "signed")]) =>
  Attachments.withFiles(files, (stored) => World.onAccount(customerId, CustomerFiles.add(input, stored)), "accounts");

const send = (customerId: CustomerId, input: Partial<OwnFileInput> = {}, files = [upload("paper.pdf", "by hand")]) =>
  Attachments.withFiles(
    files,
    (stored) => World.onAccount(customerId, CustomerFiles.send({ answersId: null, serviceId: null, ...input }, stored)),
    "accounts",
  );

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
      const contract = yield* keep(id, fileOf("Contract 2025", "shared"));
      const memo = yield* keep(id, fileOf("Credit check", "internal"), [upload("check.txt", "fine")]);
      assert.deepStrictEqual(
        Array.map(yield* inquiry(CustomerFiles.list(id)), ({ standing, title }) => [title, standing]),
        [
          ["Credit check", "internal"],
          ["Contract 2025", "shared"],
        ],
      );
      assert.deepStrictEqual(Array.map(yield* asCustomer(id, CustomerFiles.ownList), Struct.get("title")), [
        "Contract 2025",
      ]);
      assert.strictEqual(yield* contentOf(id, contract), "signed");
      assert.strictEqual(yield* answerOf(contentOf(id, memo)), "NotFound");

      yield* World.onAccount(id, CustomerFiles.edit(memo, fileOf("Credit check", "shared")));
      assert.strictEqual(yield* contentOf(id, memo), "fine");
    }),
  );

  test.effect("belong to their account", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const contract = yield* keep(id, fileOf("Contract", "shared"));
      assert.strictEqual(yield* answerOf(contentOf(other, contract)), "NotFound");
      assert.strictEqual(yield* answerOf(inquiry(CustomerFiles.download(other, contract))), "NotFound");
      assert.strictEqual(yield* answerOf(World.onAccount(other, CustomerFiles.remove(contract))), "NotFound");
      yield* World.onAccount(id, CustomerFiles.remove(contract));
      assert.deepStrictEqual(yield* asCustomer(id, CustomerFiles.ownList), []);
    }),
  );

  test.effect("are signed by the customer who sends them back", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: serviceId } = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const signBy = CalendarDate.make("2025-02-01");
      const contract = yield* keep(id, fileOf("Contract", "internal", { signBy, serviceId }));
      const wanted = fileOf("Contract", "to_sign", { signBy, serviceId });
      const edit = (input: FileInput) => World.onAccount(id, CustomerFiles.edit(contract, input));
      assert.deepStrictEqual(yield* telling(edit(wanted)), ["SignatureWanted to Customer"]);
      // Nothing is asked for twice.
      assert.deepStrictEqual(yield* telling(edit(wanted)), []);
      World.isWith((yield* asCustomer(id, CustomerFiles.ownList))[0], { standing: "to_sign", signBy });

      assert.deepStrictEqual(yield* telling(send(id, { answersId: contract })), ["StaffFileReceived to Staff"]);
      const [answer, before] = yield* asCustomer(id, CustomerFiles.ownList);
      World.isWith(before, { id: contract, standing: "signed", signBy: null });
      World.isWith(answer, { title: "Contract", standing: "signed", isSent: true, answersId: contract });
      assert.strictEqual(answer?.service?.id, serviceId);
      assert.strictEqual(yield* answerOf(send(id, { answersId: contract })), "signature_not_wanted");
      World.isWith((yield* inquiry(CustomerFiles.list(id)))[0], { author: "Ada Lovelace" });
    }),
  );

  test.effect("that customers send are about what they have, and answer what they see", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const { id: theirs } = yield* World.running(other, yield* World.addProduct({ prices: { monthly: 1000 } }));
      const memo = yield* keep(id, fileOf("Credit check", "internal"));
      const foreign = yield* keep(other, fileOf("Contract", "to_sign"));
      assert.strictEqual(yield* answerOf(send(id, { serviceId: theirs })), "NotFound");
      assert.strictEqual(yield* answerOf(send(id, { answersId: memo })), "NotFound");
      assert.strictEqual(yield* answerOf(send(id, { answersId: foreign })), "NotFound");
      assert.strictEqual(yield* answerOf(send(id, {}, [])), "file_missing");
      assert.deepStrictEqual(yield* asCustomer(id, CustomerFiles.ownList), []);

      const paper = yield* send(id);
      World.isWith((yield* asCustomer(id, CustomerFiles.ownList))[0], { title: "paper.pdf", standing: "shared" });
      assert.strictEqual(yield* contentOf(id, paper), "by hand");
    }),
  );

  test.effect("take one file, and are counted where files lie", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      assert.strictEqual(yield* answerOf(keep(id, fileOf("Nothing", "internal"), [])), "file_missing");
      assert.strictEqual(
        yield* answerOf(keep(id, fileOf("Two", "internal"), [upload("one.txt"), upload("two.txt")])),
        "attachments_too_many",
      );
      yield* keep(id, fileOf("Contract", "internal"));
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
