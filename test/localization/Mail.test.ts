import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Record, Schema, String, Struct } from "effect";

import { Language } from "#domain/Language";
import { ExpiryMessage, kinds, Purpose } from "#domain/Message";
import { facts, keyed, lists, TemplateName, type Variable, variablesOf } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";
import { setup } from "#localization/catalogs/en/staff/setup";
import { check, fill } from "#server/mail/Template";
import { load } from "#staff/Texts";

const all = Array.flatMap(Language.literals, (language) =>
  Array.map(TemplateName.literals, (name) => ({
    language,
    name,
    draft: catalogs[language].mail.draft[name],
    at: `${language} ${name}`,
  })),
);

/** Facts that can be found again in a text. */
const marks = Record.map(setup.mails.short, (_, variable) => `<${variable}>`);

/** What a message knows that only words of the operator say. */
const forOperators: Partial<Record<TemplateName, ReadonlyArray<Variable>>> = {
  ChargeAhead: ["description"],
  InvoiceOverdue: ["notice"],
  PayMethodEnding: ["description"],
  ServiceWelcome: ["password"],
};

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

  it("tell every fact in every language, unless it is only there for words of the operator", () => {
    for (const { at, draft, name } of all) {
      const text = fill(`${draft.subject}\n${draft.body}`, marks);
      // A list says what a fact says as well, in the words of the operator, who also has custom fields.
      const said = Array.filter(
        facts[name],
        (fact) =>
          !(fact in lists) && !Array.contains<Variable>(keyed, fact) && !Array.contains(forOperators[name] ?? [], fact),
      );
      for (const fact of said) assert.include(text, marks[fact], at);
      assert.notInclude(text, "{{", at);
      // They are records, and no letters.
      assert.notInclude(text, marks.greeting, at);
      assert.notInclude(text, marks.signature, at);
    }
  });

  it("name what each mail is about in its subject", () => {
    for (const { at, draft, name } of all) {
      const needed = Array.filter(["invoice", "order", "quote", "domain"] as const, (variable) =>
        // The invoice for a domain is only among the values.
        Array.contains<Variable>(variable === "invoice" && kinds[name] === "domain" ? [] : facts[name], variable),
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
      if (language === "en") continue;
      // A mail may have nothing but variables, and some words are the same in two languages, but not all of a mail.
      const said = `${subject}\n${body}`;
      if (/\p{L}/u.test(String.replaceAll(/{{[#^/]?\w+}}/g, "")(said)))
        assert.notStrictEqual(`${draft.subject}\n${draft.body}`, said, at);
    }
  });

  it("say how long a link or a code that lets someone in works", () => {
    const passing = [
      "AccountCode",
      "AccountInvitation",
      "Invitation",
      "PhoneCode",
      "ResetPassword",
      "SignInCode",
    ] as const;
    for (const { at, draft, name } of all) {
      if (Array.contains<TemplateName>([...passing, "ServicePassword", "VerifyEmail"], name))
        assert.include(draft.body, "{{until}}", at);
    }
  });

  it.effect("have a name of its own for every message, and for all that a mail can say", () =>
    Effect.forEach(
      Language.literals,
      (language) =>
        Effect.gen(function* () {
          const { title } = catalogs[language].mail;
          const messages = Struct.keys(title);
          assert.strictEqual(
            Array.dedupe(Array.map(messages, (name) => title[name])).length,
            messages.length,
            language,
          );
          const { texts } = yield* Effect.promise(load[language]);
          for (const purpose of Purpose.literals) {
            const names = Array.map(variablesOf(purpose), (variable) => texts.setup.mails.short[variable]);
            const twice = Array.filter(names, (name) => Array.countBy(names, (other) => other === name) > 1);
            assert.deepStrictEqual(twice, [], `${language} ${purpose}`);
          }
        }),
      { discard: true },
    ),
  );
});
