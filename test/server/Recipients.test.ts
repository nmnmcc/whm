import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Schema } from "effect";

import { Refused } from "#domain/Errors";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import { Email } from "#domain/Text";
import type { AccountMailKind } from "#domain/Vocabulary";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import { inquiry, ofAccount } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const asMember =
  ({ id: contactId, userId: id }: { readonly id: ContactId; readonly userId: UserId }) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, Actor, { _tag: "User", id, contactId, ip: "" });

const recipients = (id: CustomerId) => inquiry(ofAccount(id)(Contacts.recipients));

/** The kinds that go to each contact, by their addresses. */
const copied = (id: CustomerId) =>
  Effect.map(recipients(id), ({ contacts }) => Array.map(contacts, ({ copies, email }) => [email, copies] as const));

const books = Email.make("books@example.org");
const agency = Email.make("agency@example.org");

const details = {
  name: "Kanzlei Aydın",
  company: "",
  email: books,
  phone: null,
  address: World.registrant.address,
  taxId: "",
  language: "de" as const,
  copies: ["invoice" as const],
};

layer(World.layer, { buildPerTest: true })("The mails of an account", (test) => {
  test.effect("go to its address, except those that others get if it does not want them", () =>
    Effect.gen(function* () {
      const { email, id } = yield* World.addCustomer();
      const contact = yield* Desk.addContact(id, { email: books });
      const choose = (kind: AccountMailKind, isWanted: boolean) =>
        World.onAccount(id, Accounts.chooseMails({ kind, isWanted }));
      const copy = (kind: AccountMailKind, isWanted: boolean) =>
        World.onAccount(id, Contacts.chooseCopies(contact.id, { kind, isWanted }));
      const account = Effect.map(recipients(id), (found) => found.account);

      yield* copy("invoice", true);
      World.isWith(yield* account, { email });
      assert.include((yield* account).kept, "invoice", "as long as the operator decides");

      yield* World.setRules({ chooseMails: true });
      assert.notInclude((yield* account).kept, "invoice");
      assert.include((yield* account).copies, "invoice");
      yield* choose("invoice", false);
      yield* choose("domain", false);
      assert.notInclude((yield* account).copies, "invoice");
      assert.include((yield* account).copies, "domain", "as nobody else gets them");
      assert.include((yield* account).kept, "domain");

      yield* copy("domain", true);
      yield* copy("invoice", false);
      assert.deepStrictEqual(yield* copied(id), [[books, ["domain"]]]);
      assert.notInclude((yield* account).copies, "domain");
      assert.include((yield* account).copies, "invoice");
    }),
  );

  test.effect("are handed out by nobody who could not read them, nor taken from whoever may do more", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const manager = yield* Desk.addMember(id, {
        rights: World.rightsTo("contacts", "services"),
        email: Email.make("manager@example.org"),
      });
      const plain = yield* Desk.addContact(id, { email: books, copies: ["product"] });
      const readsInvoices = yield* Desk.addContact(id, { email: agency, copies: ["invoice"] });
      const theirs = yield* Desk.addContact(other, { email: books });
      const choosing = (contactId: ContactId, kind: AccountMailKind, isWanted: boolean) =>
        outcome(World.onAccount(id, Contacts.chooseCopies(contactId, { kind, isWanted })).pipe(asMember(manager)));

      assert.strictEqual(yield* choosing(plain.id, "invoice", true), "copies_not_yours");
      assert.strictEqual(yield* choosing(readsInvoices.id, "invoice", false), "copies_not_yours");
      assert.strictEqual(yield* choosing(theirs.id, "product", true), "NotFound");
      assert.strictEqual(yield* choosing(plain.id, "product", false), "done");

      const { contacts } = yield* recipients(id).pipe(asMember(manager));
      assert.sameDeepMembers(
        Array.map(contacts, ({ email, isChangeable }) => [email, isChangeable]),
        [
          [manager.email, true],
          [books, true],
          [agency, false],
        ],
      );
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A contact to whom invoices are written", (test) => {
  test.effect("is one from the start, and only whoever may change the account says so", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const payer = Effect.map(recipients(id), ({ contacts }) =>
        Option.getOrNull(
          Option.map(
            Array.findFirst(contacts, ({ isPayer }) => isPayer),
            ({ email }) => email,
          ),
        ),
      );
      const contact = yield* World.onAccount(id, Contacts.addOwn({ ...details, isPayer: true }));
      assert.strictEqual(yield* payer, books);

      const manager = yield* Desk.addMember(id, {
        rights: World.rightsTo("contacts", "billing"),
        email: Email.make("manager@example.org"),
      });
      const editing = (isPayer: boolean) =>
        outcome(World.onAccount(id, Contacts.edit(contact, { ...details, isPayer })).pipe(asMember(manager)));
      assert.strictEqual(yield* editing(false), "permission_not_yours");
      assert.strictEqual(yield* editing(true), "done");
      assert.strictEqual(yield* payer, books);

      yield* World.onAccount(id, Contacts.edit(contact, { ...details, isPayer: false }));
      assert.isNull(yield* payer);
    }),
  );
});
