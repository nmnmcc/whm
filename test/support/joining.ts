/** People who are invited into accounts, and follow the link of the mail. */
import { Effect, Redacted } from "effect";

import type { ContactInput } from "#domain/Accounts";
import type { CustomerId } from "#domain/Ids";
import { Email } from "#domain/Text";
import type { InvitationAnswer } from "#domain/Users";
import * as Contacts from "#server/Contacts";
import * as Joining from "#server/Joining";
import { operation } from "#server/Operation";

import * as World from "./world.ts";

export const charles = Email.make("charles@example.org");
export const password = Redacted.make("correct horse battery");

export const contact: ContactInput = {
  name: "Charles Babbage",
  company: "",
  email: charles,
  phone: null,
  address: null,
  taxId: "",
  language: "fr",
  rights: World.rightsTo("billing"),
  copies: ["invoice"],
};

/** Adds somebody who is invited, and answers what the link in the mail says. */
export const invite = Effect.fnUntraced(function* (customerId: CustomerId, values: Partial<ContactInput> = {}) {
  const id = yield* World.onAccount(customerId, Contacts.add({ ...contact, ...values }));
  return { id, link: yield* World.lastLink };
});

/** Follows the link as somebody new who signs in with the address to which it went. Answers the token of the session. */
export const follow = Effect.fnUntraced(function* (token: Redacted.Redacted, values: Partial<InvitationAnswer> = {}) {
  const begun = yield* operation(Joining.begin(token));
  const answer = { name: "Charles Babbage", language: "fr", key: { password }, token, ...values } as const;
  return yield* Joining.answer(begun, answer);
});
