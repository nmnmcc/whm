import { assert, describe, it } from "@effect/vitest";
import { Array, Record, Redacted, Result, Schema, String } from "effect";

import {
  answersOf,
  type AskedField,
  type NewField,
  FieldKey,
  givenTo,
  keyOf,
  type Question,
  type Shape,
} from "#domain/CustomFields";
import * as Problem from "#domain/Problem";
import { Questions, NewSoundField } from "#domain/Questions";

const key = (text: string) => FieldKey.make(text);

type Text = Extract<Question, { readonly _tag: "Text" }>;

const line = (value: string, pattern: string | null = null): Text => ({
  _tag: "Text",
  key: key("customer_number"),
  required: "always",
  shape: { _tag: "Line", most: 10, pattern },
  value,
});

const asked = (name: string, shape: Shape): AskedField => ({
  key: key(name),
  name: { en: name },
  description: {},
  shape,
  required: "never",
});

const problemsOf = (questions: ReadonlyArray<Question>) =>
  // As forms do, which tell every problem with what was typed.
  Result.match(Schema.decodeResult(Questions)(questions, { errors: "all", reportInput: true }), {
    onFailure: ({ issue }) => Record.fromEntries(Problem.ofIssue(issue)),
    onSuccess: () => ({}),
  });

const field: NewField = {
  owner: { _tag: "Customers" },
  key: key("panel_password"),
  name: { en: "Password" },
  description: {},
  shape: { _tag: "Password", pattern: null },
  staffOnly: false,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  enabled: true,
};

/** What is wrong with a field that staff define, as their form tells it. */
const wrongWith = (input: typeof NewSoundField.Encoded) =>
  Result.match(Schema.decodeResult(NewSoundField)(input, { errors: "all", reportInput: true }), {
    onFailure: ({ issue }) => Record.fromEntries(Problem.ofIssue(issue)),
    onSuccess: () => ({}),
  });

/** The same of one without a key, whose values have to match a pattern. */
const wrongIn = (pattern: string) => wrongWith({ ...field, key: "", shape: { _tag: "Lines", pattern } });

const legal = (value: string): ReadonlyArray<Question> => [
  {
    _tag: "Text",
    key: key("legal_form"),
    required: "always",
    shape: {
      _tag: "Choice",
      choices: [
        { value: "person", text: {} },
        { value: "company", text: { en: "Company" } },
      ],
    },
    value,
  },
  {
    _tag: "Text",
    key: key("company_number"),
    required: { when: key("legal_form"), is: ["company"] },
    shape: { _tag: "Line", most: 30, pattern: null },
    value: "",
  },
];

const secret = (typed: string, isStored: boolean): Question => ({
  _tag: "Secret",
  key: key("panel_password"),
  required: "always",
  shape: { _tag: "Password", pattern: null },
  value: Redacted.make(typed),
  isStored,
});

describe("Custom fields", () => {
  it("are checked each at its own place, by the rules of their field", () => {
    assert.deepStrictEqual(problemsOf([line("AB-12", "[A-Z]{2}-[0-9]+")]), {});
    assert.deepStrictEqual(problemsOf([line("")]), { "0.value": { _tag: "Missing" } });
    assert.deepStrictEqual(problemsOf([line("ab-12", "[A-Z]{2}-[0-9]+")]), {
      "0.value": { _tag: "Misshapen", shape: "field_pattern" },
    });
    assert.deepStrictEqual(problemsOf([line("ABCDEFGHIJK")]), { "0.value": { _tag: "TooLong", most: 10 } });
  });

  it("match a pattern with the whole value, not with a part", () => {
    assert.deepStrictEqual(problemsOf([line("XAB-12", "[A-Z]{2}-[0-9]+")]), {
      "0.value": { _tag: "Misshapen", shape: "field_pattern" },
    });
  });

  it("can be required as soon as another field has some value", () => {
    assert.deepStrictEqual(problemsOf(legal("person")), {});
    assert.deepStrictEqual(problemsOf(legal("company")), { "1.value": { _tag: "Missing" } });
    assert.deepStrictEqual(problemsOf(legal("partner")), { "0.value": { _tag: "Misshapen", shape: "choice" } });
  });

  it("keep a password that is stored when none is typed, and send none then", () => {
    assert.deepStrictEqual(problemsOf([secret("", true)]), {});
    assert.deepStrictEqual(problemsOf([secret("", false)]), { "0.value": { _tag: "Missing" } });
    assert.deepStrictEqual(answersOf([secret("", true)]), {});
    const [sent] = Record.values(answersOf([secret("hunter2", true)]));
    assert.isTrue(Redacted.isRedacted(sent));
  });

  it("are never passwords where they are shown, on invoices or in the report of where customers come from", () => {
    const shown = { _tag: "Misshapen", shape: "shown_not_secret" };
    assert.deepStrictEqual(wrongWith({ ...field, onInvoice: true, origin: true }), { onInvoice: shown, origin: shown });
  });

  it("refuse patterns that RE2 cannot read, such as back-references", () => {
    const unreadable = { "shape.pattern": { _tag: "Misshapen", shape: "pattern" } };
    // Whatever else is wrong with the field is told at the same time.
    const other = { key: { _tag: "Missing" } };
    assert.deepStrictEqual(wrongIn("[A-Z]{2}[0-9]{6}"), other);
    assert.deepStrictEqual(wrongIn(".{0,400}"), other);
    assert.deepStrictEqual(wrongIn("(a)\\1"), { ...unreadable, ...other });
    assert.deepStrictEqual(wrongIn("(?=a)a"), { ...unreadable, ...other });
    // It is short, and a value of 10,000 characters would keep a server busy for a minute.
    assert.deepStrictEqual(wrongIn(String.repeat(40)(".{0,1000}")), { ...unreadable, ...other });
    assert.deepStrictEqual(wrongIn(""), { "shape.pattern": { _tag: "Missing" }, ...other });
  });

  it("take time in proportion to the text, whatever the pattern", () => {
    const started = performance.now();
    const typed = `${String.repeat(20_000)("a")}!`;
    const problems = problemsOf([
      { ...line("", "(a+)+$"), shape: { _tag: "Lines", pattern: "(a+)+$" }, value: typed },
      { ...line("", "(a|aa)*b"), key: key("other"), shape: { _tag: "Lines", pattern: "(a|aa)*b" }, value: typed },
    ]);
    assert.deepStrictEqual(Record.keys(problems).length, 2);
    assert.isBelow(performance.now() - started, 1000);
  });

  it("take what the address of a page gives, but never a password from there", () => {
    const fields = [
      asked("tax_office", { _tag: "Line", most: 40, pattern: null }),
      asked("newsletter", { _tag: "Tick" }),
      asked("old_panel", { _tag: "Password", pattern: null }),
    ];
    const answersTo = (...given: ReadonlyArray<string>) =>
      Record.map(answersOf(givenTo(fields, given)), (answer) =>
        Redacted.isRedacted(answer) ? Redacted.value(answer) : answer,
      );
    assert.deepStrictEqual(answersTo("tax_office:Berlin: Mitte", "newsletter:1", "old_panel:hunter2", "other:x"), {
      tax_office: "Berlin: Mitte",
      newsletter: true,
    });
    assert.deepStrictEqual(answersTo(), { tax_office: "", newsletter: false });
  });

  it("are called by what their name leaves of Latin letters", () => {
    const names = ["Zweck der Website", "Où est-ce ?", "2. Kontakt!", "用途", String.repeat(9)("Straße ")];
    assert.deepStrictEqual(Array.map(names, keyOf), [
      "zweck_der_website",
      "ou_est_ce",
      "kontakt",
      "",
      "strasse_strasse_strasse_strasse_strasse",
    ]);
  });
});
