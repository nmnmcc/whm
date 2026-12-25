import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, HashMap, Option, Schema } from "effect";

import { Amount } from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { Rights } from "#domain/ContactRights";
import { Refused } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { Email, HostName } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";
import * as OwnAccounts from "#server/OwnAccounts";
import * as Quotes from "#server/Quotes";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const charles = Email.make("charles@example.org");
const one = HostName.make("one.example.com");
const two = HostName.make("two.example.com");
const nothing = { services: null, unpaid: null, quotes: null };

const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const list = (id: UserId, needsSecondStep = false) => inquiry(OwnAccounts.list({ id, needsSecondStep }));
/** What somebody is told of one of their accounts. */
const about = (id: UserId, customerId: CustomerId) =>
  Effect.map(list(id), (accounts) =>
    Option.getOrThrow(
      HashMap.get(HashMap.fromIterable(Array.map(accounts, (account) => [account.id, account] as const)), customerId),
    ),
  );
const leaving = (id: UserId, customerId: CustomerId, needsSecondStep = false) =>
  inquiry(OwnAccounts.leaving({ id, needsSecondStep }, customerId));

/** An account with a service of each of two websites and one that waits for its payment, two invoices and a quote. */
const busy = Effect.gen(function* () {
  yield* World.setDay("2025-01-15");
  const { id } = yield* World.addCustomer();
  const free = yield* World.addProduct({ prices: { monthly: 0 } });
  const paid = yield* World.addProduct({ prices: { monthly: 1000 } });
  yield* Effect.forEach([one, two], (domain) =>
    World.running(id, free, { products: [{ ...World.cartProduct(free), domain }] }),
  );
  yield* World.order(id, { products: [World.cartProduct(paid)] });
  yield* World.setDay("2025-02-20");
  yield* World.order(id, { products: [World.cartProduct(paid)] });
  const quote = yield* operation(
    Quotes.create({
      recipient: { _tag: "Customer", id },
      subject: "A new shop",
      validUntil: CalendarDate.make("2025-02-28"),
      introduction: "",
      deposit: null,
      steps: [],
      notes: "",
      staffNotes: "",
      lines: [
        {
          description: "Design",
          details: "",
          quantity: 1,
          unitPrice: Amount.make(1000),
          discount: Rate.zero,
          taxable: false,
        },
      ],
    }),
  );
  return { id, quote };
});

layer(World.layer, { buildPerTest: true })("The accounts of a person", (test) => {
  test.effect("show what waits in each, as far as they may see it there", () =>
    Effect.gen(function* () {
      const { id, quote } = yield* busy;
      const { id: owner } = yield* World.ownerOf(id);
      assert.strictEqual((yield* about(owner, id)).quotes, 0, "nobody has been sent it yet");
      yield* operation(Quotes.send(quote));
      World.isWith(yield* about(owner, id), {
        isOwner: true,
        owner: "Ada Lovelace",
        rights: null,
        services: 4,
        unpaid: { count: 2, overdue: 1, amount: World.dollars(2000) },
        quotes: 1,
      });

      const rights = World.rightsTo("services", "billing", "quotes");
      const member = yield* Desk.addMember(id, { email: charles, rights });
      const seen = about(member.userId, id);
      const change = (values: Partial<Rights>) =>
        operation(
          Writer.use((writer) =>
            writer
              .update(tables.contacts)
              .set({ rights: { ...rights, ...values } })
              .where(eq(tables.contacts.id, member.id)),
          ),
        );
      World.isWith(yield* seen, { isOwner: false, owner: "Ada Lovelace", rights, services: 4, quotes: 1 });
      yield* change({ permissions: ["support"] });
      World.isWith(yield* seen, nothing);
      yield* change({ permissions: ["services"], website: one });
      World.isWith(yield* seen, { ...nothing, services: 1 });

      const before = yield* World.addCustomer("Grace Hopper", { ownerId: member.userId });
      yield* World.setDay("2025-03-01");
      World.isWith(yield* about(owner, id), { quotes: 0 });
      World.isWith(yield* about(member.userId, before.id), { services: 0, quotes: 0, enteredAt: null });
      assert.deepStrictEqual(
        Array.map(yield* list(member.userId), ({ name }) => name),
        ["Ada Lovelace", "Grace Hopper"],
      );
    }),
  );

  test.effect("say nothing of what waits there before a second step is set up", () =>
    Effect.gen(function* () {
      const { id } = yield* busy;
      const { id: owner } = yield* World.ownerOf(id);
      World.isWith((yield* list(owner, true))[0], { name: "Ada Lovelace", ...nothing });

      const rights: Rights = { ...World.rightsTo("services", "billing"), needsSecondStep: true };
      const { userId } = yield* Desk.addMember(id, { email: charles, rights, copies: ["invoice"] });
      World.isWith(yield* about(userId, id), { needsSecondStep: true, ...nothing });
      assert.deepStrictEqual(yield* leaving(userId, id), { email: null, kinds: [] });
    }),
  );

  test.effect("say when they came into each", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: owner } = yield* World.ownerOf(ada.id);
      const own = yield* World.addCustomer("Analytical Engines", { ownerId: owner });
      const actor = { _tag: "User", id: owner, contactId: null, ip: "" } as const;
      const token = yield* operation(Sessions.begin({ _tag: "User", id: owner }, ["password"])).pipe(
        Effect.provideService(Actor, actor),
      );
      assert.isNull((yield* about(owner, own.id)).enteredAt);
      yield* operation(Sessions.choose(owner, token, own.id)).pipe(Effect.provideService(Actor, actor));
      assert.isNotNull((yield* about(owner, own.id)).enteredAt);
      assert.isNull((yield* about(owner, ada.id)).enteredAt);
    }),
  );

  test.effect("tell who leaves one which mails go to its address from then on", () =>
    Effect.gen(function* () {
      yield* World.setRules({ chooseMails: true });
      const { email, id } = yield* World.addCustomer();
      const member = yield* Desk.addMember(id, { email: charles, copies: ["invoice", "support"] });
      yield* Desk.addMember(id, { email: Email.make("books@example.org"), copies: ["support"] });
      yield* Effect.forEach(["invoice", "support"] as const, (kind) =>
        World.onAccount(id, Accounts.chooseMails({ kind, isWanted: false })),
      );
      assert.deepStrictEqual(yield* leaving(member.userId, id), { email, kinds: ["invoice"] });

      const { id: owner } = yield* World.ownerOf(id);
      assert.strictEqual(yield* outcome(leaving(owner, id)), "NotFound");
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      assert.strictEqual(yield* outcome(leaving(member.userId, other)), "NotFound");
    }),
  );
});
