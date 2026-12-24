import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Record, Schema, String, Struct } from "effect";

import { Language } from "#domain/Language";
import { ExpiryMessage, kinds } from "#domain/Message";
import { facts, keyed, lists, TemplateName, Variable, variablesOf } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";
import { check, fill } from "#server/mail/Template";

const all = Array.flatMap(Language.literals, (language) =>
  Array.map(TemplateName.literals, (name) => ({
    language,
    name,
    draft: catalogs[language].mail.draft[name],
    at: `${language} ${name}`,
  })),
);

/** Facts that can be found again in a text. */
const marks = Record.map(catalogs.en.mail.variable, (_, variable) => `<${variable}>`);

/** What a message may lack. */
const optional = (name: TemplateName): ReadonlyArray<Variable> => {
  if (name === "StaffFailure") return ["subject"];
  if (name === "InvoiceOverdue") return ["suspendOn"];
  if (name === "QuoteAccepted") return ["deposit", "rest", "restOn"];
  if (name === "StaffEvent") return ["details", "link"];
  if (name === "OrderConfirmation" || name === "QuoteDelivered" || kinds[name] === "support") return ["link"];
  if (Schema.is(ExpiryMessage)(name)) return ["link"];
  if (kinds[name] === "domain") return ["expiresOn"];
  return kinds[name] === "product"
    ? ["domain", "ip", "nameservers", "password", "resumesOn", "server", "username"]
    : [];
};

describe("The templates of mails", () => {
  it.effect("refer to nothing but what their message has", () =>
    Effect.forEach(all, ({ draft, name }) => check(draft, variablesOf(name)), { discard: true }),
  );

  it("tell every fact in every language", () => {
    for (const { at, draft, name } of all) {
      const text = fill(`${draft.subject}\n${draft.body}`, marks);
      // A list says what a fact says as well, in the words of the operator, who also has custom fields.
      const said = Array.filter(facts[name], (fact) => !(fact in lists) && !Array.contains<Variable>(keyed, fact));
      for (const fact of said) assert.include(text, marks[fact], at);
      assert.notInclude(text, "{{", at);
      if (kinds[name] !== "staff") {
        assert.isTrue(String.startsWith(marks.greeting)(fill(draft.body, marks)), at);
        assert.isTrue(String.endsWith(marks.signature)(fill(draft.body, marks)), at);
      }
    }
  });

  it("name what each mail is about in its subject", () => {
    for (const { at, draft, name } of all) {
      const needed = Array.filter(["invoice", "order", "quote", "domain"] as const, (variable) =>
        Array.contains<Variable>(facts[name], variable),
      );
      for (const variable of needed) assert.include(fill(draft.subject, marks), marks[variable], at);
    }
  });

  it("say nothing of what is not there", () => {
    for (const { at, draft, name } of all) {
      const left = Record.map(marks, (mark, variable) => (Array.contains(optional(name), variable) ? "" : mark));
      const text = fill(`${draft.subject}\n${draft.body}`, left);
      // A label without what it is for, or the traces of a sentence that was left out.
      assert.notMatch(text, /[:：]( *\n\s*(?![\s<])|\s*(<signature>|$))/, at);
      assert.notMatch(text, / {2}|\( *\)|（）| [.,;](\s|$)/, at);
    }
  });

  it("are not left in English", () => {
    for (const { at, draft, language, name } of all) {
      const { body, subject } = catalogs.en.mail.draft[name];
      if (language !== "en") {
        assert.notStrictEqual(draft.body, body, at);
        // A subject that is nothing but variables has no words to translate.
        if (/\p{L}/u.test(String.replaceAll(/{{\w+}}/g, "")(subject)))
          assert.notStrictEqual(draft.subject, subject, at);
      }
    }
  });

  it("say how long a link that lets someone in works", () => {
    for (const language of Language.literals) {
      const { Invitation, VerifyEmail } = catalogs[language].mail.draft;
      assert.include(Invitation.body, "7", language);
      assert.include(VerifyEmail.body, "24", language);
    }
  });

  it("have a name for every message and an explanation for every variable", () => {
    for (const language of Language.literals) {
      const { title, variable } = catalogs[language].mail;
      const names = Struct.keys(title);
      assert.strictEqual(Array.dedupe(Array.map(names, (name) => title[name])).length, names.length, language);
      const explained = Array.map(Variable.literals, (name) => variable[name]);
      assert.strictEqual(Array.dedupe(explained).length, explained.length, language);
    }
  });
});
