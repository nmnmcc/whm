/** Who gets into the control panel of a website with a pass, for how long, and who can give one. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Duration, Effect, Redacted, Ref, String } from "effect";
import { TestClock } from "effect/testing";

import type { CustomerId, PassId, ServiceId, UserId } from "#domain/Ids";
import type { PassInput } from "#domain/Passes";
import { Email, HostName } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as EntryLinks from "#server/EntryLinks";
import * as Erasure from "#server/Erasure";
import * as Holdings from "#server/Holdings";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Passes from "#server/Passes";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const nora = Email.make("nora@example.net");
const asUser = (id: UserId) => Effect.provideService(Actor, { _tag: "User", id, contactId: null, ip: "198.51.100.7" });
const { answerOf } = Desk;

interface Site {
  readonly customerId: CustomerId;
  readonly ownerId: UserId;
  readonly id: ServiceId;
}

/** A customer with a website at example.com. */
const site = (values: Parameters<typeof World.addCustomer>[1] = {}) =>
  Effect.gen(function* () {
    const { id: customerId } = yield* World.addCustomer("Ada Lovelace", values);
    const { id: ownerId } = yield* World.ownerOf(customerId);
    const { id } = yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
    return { customerId, ownerId, id } satisfies Site;
  });

const give = ({ customerId, id, ownerId }: Site, giver = ownerId, input: Partial<PassInput> = {}) =>
  World.onAccount(customerId, Passes.give(giver, id, { email: nora, hours: 24, ...input })).pipe(asUser(giver));
const passesOf = ({ customerId, id }: Site) => inquiry(ofAccount(customerId)(Passes.list(id)));
const withdraw = ({ id }: Site, customerId: CustomerId, pass: PassId) =>
  answerOf(World.onAccount(customerId, Passes.withdraw(id, pass)));
const enter = (token: Redacted.Redacted) => answerOf(Passes.signIn(token, null));

/** Gives a pass, and answers with what is in the link of its mail. */
const linkOf = (...given: Parameters<typeof give>) => Effect.andThen(give(...given), World.lastLink);

const isOver = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  assert.isNull(yield* inquiry(Passes.view(token)));
  assert.strictEqual(yield* enter(token), "link_expired");
});

const deeds = (customerId: CustomerId) =>
  Effect.map(
    Database.use(({ read }) => read.query.activities.findMany({ where: { customerId }, orderBy: { id: "asc" } })),
    Array.flatMap(({ activity, actor }) =>
      String.startsWith("Pass")(activity._tag) || (activity._tag === "ServiceActed" && activity.action === "login")
        ? [[actor, activity._tag]]
        : [],
    ),
  );

layer(World.layer, { buildPerTest: true })("A pass for the panel of a website", (test) => {
  test.effect("lets whoever has its link in as often as they want, and the log tells them from the customer", () =>
    Effect.gen(function* () {
      const mine = yield* site();
      const token = yield* linkOf(mine);
      World.isWith((yield* inquiry(Passes.view(token))) ?? {}, { customer: "Ada Lovelace" });
      assert.strictEqual((yield* Passes.signIn(token, "files")).hostname, "panel.example");
      assert.strictEqual(yield* enter(token), "done");

      const [pass, ...others] = yield* passesOf(mine);
      World.isWith(pass ?? {}, { email: nora, uses: 2, isOpen: true });
      assert.lengthOf(others, 0);
      const calls = yield* World.Outside.use((outside) => Ref.get(outside.calls));
      assert.lengthOf(Array.filter(calls, String.startsWith("login ")), 2);
      assert.deepStrictEqual(yield* deeds(mine.customerId), [
        ["customer", "PassGiven"],
        ["system", "PassUsed"],
        ["system", "PassUsed"],
      ]);
    }),
  );

  test.effect("is over after its time, once it is taken back, and for whoever made a link up", () =>
    Effect.gen(function* () {
      const mine = yield* site();
      const token = yield* linkOf(mine, mine.ownerId, { hours: 1 });
      yield* TestClock.adjust(Duration.minutes(59));
      assert.strictEqual(yield* enter(token), "done");
      yield* TestClock.adjust(Duration.minutes(1));
      yield* isOver(token);
      yield* isOver(Redacted.make("made-up"));

      const second = yield* linkOf(mine);
      const [latest] = yield* passesOf(mine);
      const pass = yield* Effect.fromNullishOr(latest);
      const { id: stranger } = yield* World.addCustomer("Charles Babbage");
      assert.strictEqual(yield* withdraw(mine, stranger, pass.id), "NotFound");
      assert.strictEqual(yield* enter(second), "done");
      assert.strictEqual(yield* withdraw(mine, mine.customerId, pass.id), "done");
      yield* isOver(second);
      assert.strictEqual(yield* withdraw(mine, mine.customerId, pass.id), "NotFound");
      const known = yield* passesOf(mine);
      assert.deepStrictEqual(
        Array.map(known, ({ isOpen }) => isOpen),
        [false, false],
      );
    }),
  );

  test.effect("lasts no longer than the right of the member who gave it", () =>
    Effect.gen(function* () {
      const mine = yield* site();
      const rights = World.rightsTo("services", "services.access");
      const kim = yield* Desk.addMember(mine.customerId, { rights });
      const token = yield* linkOf(mine, kim.userId);
      assert.strictEqual(yield* enter(token), "done");
      yield* World.onAccount(mine.customerId, Contacts.editRights(kim.id, World.rightsTo("services")));
      yield* isOver(token);
      yield* World.onAccount(mine.customerId, Contacts.editRights(kim.id, rights));
      assert.strictEqual(yield* enter(token), "done");
      // One who gets to another website only lets nobody into this one.
      const elsewhere = { ...rights, website: HostName.make("other.example") };
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.contacts).set({ rights: elsewhere }).where(eq(tables.contacts.id, kim.id)),
        ),
      );
      yield* isOver(token);
      yield* World.onAccount(mine.customerId, Contacts.editRights(kim.id, rights));
      yield* World.onAccount(mine.customerId, Contacts.remove(kim.id));
      yield* isOver(token);
    }),
  );

  test.effect("ends with a new password, with the service, and with its customer", () =>
    Effect.gen(function* () {
      const mine = yield* site();
      const first = yield* linkOf(mine);
      yield* operation(Sessions.endOthers({ _tag: "User", id: mine.ownerId }, null)).pipe(asUser(mine.ownerId));
      yield* isOver(first);

      const second = yield* linkOf(mine);
      const turn = (status: "active" | "suspended") =>
        operation(
          Writer.use((writer) => writer.update(tables.services).set({ status }).where(eq(tables.services.id, mine.id))),
        );
      yield* turn("suspended");
      yield* isOver(second);
      yield* turn("active");
      assert.strictEqual(yield* enter(second), "done");

      const { id: next } = yield* World.addCustomer("Charles Babbage");
      yield* operation(
        Holdings.give({
          customerId: next,
          services: [mine.id],
          domains: [],
          tickets: [],
          isRekeyed: false,
          isMailed: false,
        }),
      );
      yield* isOver(second);
      // Whom somebody else had let in is none of the next one's business.
      assert.lengthOf(yield* passesOf({ ...mine, customerId: next }), 0);
    }),
  );

  test.effect("is given by nobody whose address is not confirmed, and not too often", () =>
    Effect.gen(function* () {
      const theirs = yield* site({ isProven: false });
      assert.strictEqual(yield* answerOf(give(theirs)), "email_not_verified");
      const mine = yield* site();
      const each = Array.makeBy(20, (index) => give(mine, mine.ownerId, { email: Email.make(`${index}@example.net`) }));
      yield* Effect.all(each);
      assert.strictEqual((yield* Effect.flip(give(mine)))._tag, "TooMany");
    }),
  );

  test.effect("is given for no panel that would show all that the customer has there", () =>
    Effect.gen(function* () {
      const mine = yield* site();
      const token = yield* linkOf(mine);
      yield* World.atPanelOfOneUser(mine.id);
      yield* isOver(token);
      assert.strictEqual(yield* answerOf(give(mine)), "module_unavailable");
    }),
  );

  test.effect("does not lead into the account of the customer by the links in its panel", () =>
    Effect.gen(function* () {
      const panelLinks = [{ page: "invoices", name: {} }] as const;
      yield* World.setRules({ panelLinks });
      const mine = yield* site();
      const token = yield* linkOf(mine);
      assert.strictEqual(yield* enter(token), "done");
      // From now on whoever is in the panel comes in here as the owner.
      yield* World.setRules({ panelLinks, entryLinks: true });
      yield* isOver(token);
      assert.strictEqual(yield* answerOf(give(mine)), "module_unavailable");
      yield* World.onAccount(mine.customerId, EntryLinks.allow(false));
      assert.strictEqual(yield* enter(token), "done");
    }),
  );

  test.effect("is forgotten with the address that it was sent to, and with the account", () =>
    Effect.gen(function* () {
      const mine = yield* site();
      yield* give(mine);
      yield* operation(Erasure.forgetCopies([nora]));
      assert.lengthOf(yield* passesOf(mine), 0);
      yield* give(mine);
      yield* World.onAccount(mine.customerId, Erasure.erase(false));
      assert.lengthOf(yield* Database.use(({ read }) => read.query.passes.findMany()), 0);
    }),
  );
});
