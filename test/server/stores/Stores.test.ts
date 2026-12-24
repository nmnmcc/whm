import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Option, Order, Redacted, Ref, Stream, String } from "effect";

import type { StoreId } from "#domain/Ids";
import type { FileKind, Homes, StoreInput } from "#domain/Stores";
import { Email } from "#domain/Text";
import { withFiles } from "#server/Attachments";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Look from "#server/Look";
import { inquiry, office, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as Stores from "#server/stores/Stores";
import * as Support from "#server/Support";

import { addAdmin, addDepartment, answerOf, asAdmin, stored, upload } from "../../support/desk.ts";
import * as S3 from "../../support/s3.ts";
import * as World from "../../support/world.ts";

const encoder = new TextEncoder();

const bucket = (values: Partial<StoreInput> = {}): StoreInput => ({
  name: "Frankfurt",
  endpoint: new URL("https://s3.eu-central-1.example"),
  region: "eu-central-1",
  pathStyle: false,
  accessKey: S3.keys.accessKey,
  secretKey: S3.keys.secretKey,
  bucket: "wsctl-files",
  prefix: "",
  ...values,
});

const nowhere: Homes = {
  attachments: null,
  mails: null,
  downloads: null,
  pictures: null,
  look: null,
  accounts: null,
  portraits: null,
};
const goTo = (homes: Partial<Homes>) => operation(Stores.saveHomes({ ...nowhere, ...homes }));

const kindOf = (kind: FileKind) =>
  Effect.map(inquiry(Stores.view), ({ kinds }) => Array.findFirst(kinds, (found) => found.kind === kind));

/** What the object store holds, by host and path. */
const objects = S3.ObjectStore.use(({ objects: all }) =>
  Effect.map(Ref.get(all), (found) => Array.sort(Array.fromIterable(HashMap.keys(found)), Order.String)),
);
const setDown = (isDown: boolean) => S3.ObjectStore.use((store) => Ref.set(store.isDown, isDown));

/** Opens tickets as a guest, each with a file that holds a text. */
const asking = Effect.map(
  addDepartment("Support"),
  (departmentId) => (text: string) =>
    Support.openAsGuest(
      {
        name: "Ada",
        email: Email.make("ada@example.com"),
        language: "en",
        departmentId,
        subject: "Help",
        message: "Please",
        answers: {},
      },
      [upload("a.txt", text)],
    ),
);

/** Begins a project that keeps a file that holds a text. */
const planning = (text: string) =>
  Effect.gen(function* () {
    yield* World.setRules({ projects: true });
    const lead = { id: yield* addAdmin("Lead"), permissions: ["all"] as const };
    const project = yield* operation(
      Projects.create(
        {
          title: "Move",
          customerId: null,
          assigneeId: null,
          status: "open",
          dueOn: null,
          serviceId: null,
          draft: null,
          ticketId: null,
          taskListId: null,
        },
        lead,
      ),
    ).pipe(asAdmin(lead.id));
    yield* withFiles(
      [upload("plan.txt", text)],
      (files) => operation(Projects.addFiles(project, files, lead)),
      "attachments",
    ).pipe(asAdmin(lead.id));
  });

/** What the files of tickets and projects hold, wherever they lie. */
const attached = Effect.gen(function* () {
  const { read } = yield* Database;
  const rows = [
    ...(yield* read.select().from(tables.attachments)),
    ...(yield* read.select().from(tables.projectFiles)),
    ...(yield* read.select().from(tables.quoteFiles)),
  ];
  return yield* Effect.forEach(rows, (row) => Stream.mkString(Stream.decodeText(Stores.contentOf(row))));
});

const megabytes = (count: number) => Stream.take(Stream.forever(Stream.make(new Uint8Array(1_000_000).fill(7))), count);

const textOf = (file: Stores.Kept) => Stream.mkString(Stream.decodeText(Stores.contentOf(file)));

layer(World.layer, { buildPerTest: true })("Stores", (test) => {
  test.effect("saves a bucket only once it has written, read, listed and removed a file there", () =>
    Effect.gen(function* () {
      yield* Stores.add(bucket());
      assert.deepStrictEqual(yield* objects, []);

      World.isWith(yield* Effect.flip(Stores.add(bucket({ name: "Guessed", secretKey: Redacted.make("guess") }))), {
        reason: "Refused",
      });
      yield* setDown(true);
      World.isWith(yield* Effect.flip(Stores.add(bucket({ name: "Down" }))), { reason: "Unreachable" });
      yield* setDown(false);
      assert.strictEqual(yield* answerOf(Stores.add(bucket())), "stores_name_taken");

      const { stores } = yield* inquiry(Stores.view);
      assert.deepStrictEqual(
        Array.map(stores, ({ name }) => name),
        ["Frankfurt"],
      );
    }),
  );

  test.effect("keeps a secret that is not sent again, and tries what is changed", () =>
    Effect.gen(function* () {
      const id = yield* Stores.add(bucket());
      const { endpoint, pathStyle, region } = bucket();
      const reach = { endpoint, pathStyle, region, accessKey: S3.keys.accessKey };
      World.isWith(yield* Effect.flip(Stores.edit(id, { ...reach, name: "Other", accessKey: "somebody" })), {
        reason: "Refused",
      });
      yield* Stores.edit(id, { ...reach, name: "Frankfurt 2" });
      const { stores } = yield* inquiry(Stores.view);
      World.isWith(stores[0], { name: "Frankfurt 2", accessKey: S3.keys.accessKey, files: 0 });
    }),
  );

  test.effect("writes new files where their kind goes, and moves those that lie elsewhere", () =>
    Effect.gen(function* () {
      const id = yield* Stores.add(bucket({ prefix: "wsctl/" }));
      const ask = yield* asking;
      yield* ask("on the machine");
      yield* planning("planned on the machine");
      assert.lengthOf(yield* stored, 2);

      yield* goTo({ attachments: id });
      assert.deepStrictEqual(yield* World.waiting, ["move"]);
      World.isWith(Option.getOrUndefined(yield* kindOf("attachments")), { home: id, files: 2, elsewhere: 2 });
      yield* World.work;
      World.isWith(Option.getOrUndefined(yield* kindOf("attachments")), { home: id, files: 2, elsewhere: 0 });
      assert.deepStrictEqual(yield* stored, []);

      yield* ask("in the bucket");
      assert.deepStrictEqual(yield* stored, []);
      const keys = yield* objects;
      assert.lengthOf(keys, 3);
      assert.isTrue(Array.every(keys, String.startsWith("wsctl-files.s3.eu-central-1.example/wsctl/")));
      const all = ["on the machine", "planned on the machine", "in the bucket"];
      assert.sameMembers(yield* attached, all);

      yield* goTo({});
      yield* World.work;
      assert.lengthOf(yield* stored, 3);
      assert.deepStrictEqual(yield* objects, []);
      assert.sameMembers(yield* attached, all);

      const logged = yield* Database.use(({ read }) => read.query.activities.findMany({ columns: { activity: true } }));
      const tags = Array.map(logged, ({ activity }) => activity._tag);
      assert.includeMembers(tags, ["RecordSaved", "FileHomeChanged", "FilesMoved"]);
    }),
  );

  test.effect("takes up a move that failed where it stopped", () =>
    Effect.gen(function* () {
      const id = yield* Stores.add(bucket());
      const ask = yield* asking;
      yield* ask("one");
      yield* ask("two");
      yield* setDown(true);
      yield* goTo({ attachments: id });
      yield* World.work;
      World.isWith(Option.getOrUndefined(yield* kindOf("attachments")), { elsewhere: 2 });
      assert.lengthOf(yield* stored, 2);

      yield* setDown(false);
      assert.strictEqual(yield* operation(Stores.resume), 2);
      assert.deepStrictEqual(yield* World.waiting, ["move"]);
      yield* World.work;
      World.isWith(Option.getOrUndefined(yield* kindOf("attachments")), { elsewhere: 0 });
      assert.deepStrictEqual(yield* stored, []);
      assert.sameMembers(yield* attached, ["one", "two"]);
    }),
  );

  test.effect("sends a large file in parts, to a bucket named in the path", () =>
    Effect.gen(function* () {
      const id = yield* Stores.add(bucket({ endpoint: new URL("http://minio.example:9000"), pathStyle: true }));
      const large = { storeId: id, storedAs: "large" };
      assert.strictEqual(yield* Stores.write(large, megabytes(9)), 9_000_000);
      const size = yield* Stream.runFold(
        Stores.contentOf(large),
        () => 0,
        (sum, bytes) => sum + bytes.length,
      );
      assert.strictEqual(size, 9_000_000);
      assert.deepStrictEqual(yield* objects, ["minio.example:9000/wsctl-files/large"]);

      // What breaks off is not left half in the bucket.
      yield* Effect.flip(
        Stores.write({ storeId: id, storedAs: "broken" }, Stream.concat(megabytes(9), Stream.fail("gone"))),
      );
      assert.deepStrictEqual(yield* objects, ["minio.example:9000/wsctl-files/large"]);
      assert.strictEqual(HashMap.size(yield* S3.ObjectStore.use(({ uploads }) => Ref.get(uploads))), 0);
    }),
  );

  test.effect("moves the files of the look, and keeps a bucket that holds any of them", () =>
    Effect.gen(function* () {
      const id = yield* Stores.add(bucket());
      yield* Look.save(
        "logo",
        Stream.make(encoder.encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"/>')),
      );
      yield* goTo({ look: id });
      yield* World.work;
      const { settings } = yield* office;
      const logo = settings.lookFiles.logo;
      assert.isNotNull(logo);
      assert.strictEqual(logo?.storeId, id);
      assert.deepStrictEqual(yield* stored, []);
      assert.lengthOf(yield* objects, 1);

      yield* goTo({});
      assert.strictEqual(yield* answerOf(operation(Stores.remove(id))), "in_use");
      yield* World.work;
      assert.strictEqual(yield* answerOf(operation(Stores.remove(id))), "done");
    }),
  );

  test.effect("removes no bucket into which files go or in which they lie", () =>
    Effect.gen(function* () {
      const id = yield* Stores.add(bucket());
      yield* goTo({ attachments: id });
      assert.strictEqual(yield* answerOf(operation(Stores.remove(id))), "in_use");
      const ask = yield* asking;
      yield* ask("there");
      yield* goTo({});
      assert.strictEqual(yield* answerOf(operation(Stores.remove(id))), "in_use");
      yield* World.work;
      assert.strictEqual(yield* answerOf(operation(Stores.remove(id))), "done");
    }),
  );

  test.effect("sweeps every store, and keeps what a record refers to wherever it lies", () =>
    Effect.gen(function* () {
      const id: StoreId = yield* Stores.add(bucket());
      yield* goTo({ attachments: id });
      const ask = yield* asking;
      yield* ask("kept");
      const content = Stream.make(encoder.encode("left behind"));
      yield* Stores.write({ storeId: id, storedAs: "0190a9b8-1234-7abc-8def-0123456789ab" }, content);
      yield* Stores.write({ storeId: null, storedAs: "0190a9b8-1234-7abc-8def-0123456789ac" }, content);
      // Names that wsctl does not give are not its own, as the bucket may hold more.
      yield* Stores.write({ storeId: id, storedAs: "notes.txt" }, content);
      yield* Stores.sweep;
      assert.lengthOf(yield* objects, 3);
      assert.lengthOf(yield* stored, 1);

      yield* World.setDay("2090-01-01");
      yield* Stores.sweep;
      assert.lengthOf(yield* objects, 2);
      assert.isTrue(Array.some(yield* objects, String.endsWith("/notes.txt")));
      assert.deepStrictEqual(yield* stored, []);
      assert.deepStrictEqual(yield* attached, ["kept"]);
      assert.strictEqual(yield* textOf({ storeId: id, storedAs: "notes.txt" }), "left behind");
    }),
  );
});
