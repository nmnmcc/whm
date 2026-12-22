import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Redacted, Result, Schema, Struct } from "effect";

import { ContactInput, CustomerEdit, NewCustomer, Profile, Registration } from "#domain/Accounts";
import { NewcomerRegistration } from "#domain/Identities";
import { format, Phone, reachable } from "#domain/Phone";
import * as Problem from "#domain/Problem";
import { Registrant } from "#domain/Registrant";
import { Settings, SettingsForm } from "#domain/Settings";
import { AccountOpening } from "#domain/Users";

const Person = reachable(
  Schema.Struct({
    phone: Schema.NullOr(Phone),
    address: Schema.NullOr(Schema.Struct({ country: Schema.String })),
  }),
);
const decode = Schema.decodeResult(Person, { errors: "all", reportInput: true });

/** What is kept of a number that somebody in a country writes down, or what is wrong with it. */
const kept = (phone: string, country: string | null) =>
  Result.match(decode({ phone, address: country === null ? null : { country } }), {
    onFailure: ({ issue }) => Problem.ofIssue(issue).get("phone"),
    onSuccess: ({ phone: number }): string | null => number,
  });

const misshapen: Problem.Problem = { _tag: "Misshapen", shape: "phone" };

const number = Phone.make("+81312345678");

/** Somebody in Japan, with all that any form asks of a person. */
const hanako = {
  name: "山田花子",
  givenName: "花子",
  familyName: "山田",
  company: "",
  organization: "",
  email: "hanako@example.com",
  phone: "03-1234-5678",
  address: {
    country: "JP",
    area: "13",
    locality: "",
    district: "",
    postcode: "150-0001",
    sortingCode: "",
    lines: ["渋谷区神宮前1-2-3"],
  },
  taxId: "",
  language: "ja",
  timeZone: null,
  marketing: false,
  currency: "JPY",
} as const;

describe("A telephone number", () => {
  it("is taken as it is dialled in the country of the address", () => {
    assert.strictEqual(kept("03-1234-5678", "JP"), number);
    assert.strictEqual(kept("０３（１２３４）５６７８", "JP"), number);
    assert.strictEqual(kept("030 901820", "DE"), "+4930901820");
    assert.strictEqual(kept("(415) 555-0132", "US"), "+14155550132");
    // From one country into another, as it is dialled there.
    assert.strictEqual(kept("00 81 3 1234 5678", "DE"), number);
    assert.strictEqual(format(number), "+81 3 1234 5678");
  });

  it("is that of its calling code, wherever the address is", () => {
    assert.strictEqual(kept("+81 3 1234 5678", "DE"), number);
    assert.strictEqual(kept("+81 3 1234 5678", null), number);
  });

  it("is refused where nothing tells its country, and where it is none", () => {
    assert.deepStrictEqual(kept("03-1234-5678", null), misshapen);
    // Nobody has chosen the country yet.
    assert.deepStrictEqual(kept("03-1234-5678", ""), misshapen);
    assert.deepStrictEqual(kept("12", "JP"), misshapen);
    assert.deepStrictEqual(kept("", "JP"), { _tag: "Missing" });
  });

  it("leaves nothing untold that is wrong with the rest", () => {
    const blank = {
      ...hanako,
      name: "",
      email: "",
      phone: "12",
      address: { ...hanako.address, country: "", lines: [] },
      password: Redacted.make(""),
    };
    const wrong = Result.match(Schema.decodeResult(Registration, { errors: "all", reportInput: true })(blank), {
      onFailure: ({ issue }) => Array.fromIterable(Problem.ofIssue(issue).keys()),
      onSuccess: () => [],
    });
    assert.sameMembers(wrong, ["name", "email", "phone", "address.country", "address.lines", "password"]);
  });

  it.effect("is read so wherever somebody writes down a person", () =>
    Effect.gen(function* () {
      const password = Redacted.make("correct horse battery staple");
      const contact = { ...hanako, canSignIn: false, permissions: [], copies: [] };
      const customer = {
        ...hanako,
        groupId: null,
        taxExempt: false,
        lateFeeExempt: false,
        overdueExempt: false,
        separateInvoices: false,
        noticeExempt: false,
        chargeExempt: false,
        staysActive: false,
        gateway: null,
        entryLinks: false,
        separateLines: false,
        receiving: { format: null, leitwegId: null, reference: "", peppolId: null },
      };
      const people = [
        yield* Schema.decodeEffect(AccountOpening)(hanako),
        yield* Schema.decodeEffect(ContactInput)(contact),
        yield* Schema.decodeEffect(CustomerEdit)(customer),
        yield* Schema.decodeEffect(NewCustomer)(hanako),
        yield* Schema.decodeEffect(NewcomerRegistration)(hanako),
        yield* Schema.decodeEffect(Profile)(hanako),
        yield* Schema.decodeEffect(Registrant)(hanako),
        yield* Schema.decodeEffect(Registration)({ ...hanako, password }),
      ];
      assert.deepStrictEqual(
        Array.map(people, Struct.get("phone")),
        Array.map(people, () => number),
      );
    }),
  );

  it.effect("is that of the company where it is", () =>
    Effect.gen(function* () {
      const usual = yield* Schema.encodeEffect(SettingsForm)(yield* Schema.decodeEffect(Settings)({}));
      const { invoicePhone } = yield* Schema.decodeEffect(SettingsForm)({
        ...usual,
        companyAddress: hanako.address,
        invoicePhone: hanako.phone,
      });
      assert.strictEqual(invoicePhone, number);
    }),
  );
});
