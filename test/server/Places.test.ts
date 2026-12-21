import { assert, describe, it, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { CustomerFacts, Profile } from "#domain/Accounts";
import type { Address } from "#domain/Address";
import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { QuoteInput } from "#domain/Quotes";
import { Rate } from "#domain/Rate";
import { onlyRegistrant } from "#domain/Registrant";
import type { TaxRuleInput } from "#domain/TaxRules";
import { CountryCode, CurrencyCode, Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Database } from "#server/database/Database";
import * as Domains from "#server/Domains";
import * as Management from "#server/Management";
import { inquiry, known, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Payments from "#server/Payments";
import { areaOf, verifyArea } from "#server/Places";
import * as Quotes from "#server/Quotes";
import * as Settings from "#server/Settings";
import * as TaxRules from "#server/TaxRules";

import { answerOf } from "../support/desk.ts";
import * as World from "../support/world.ts";

const japan = CountryCode.make("JP");

const tokyo = (area: string): Address => ({
  country: japan,
  area,
  locality: "千代田区",
  district: "",
  postcode: "100-0005",
  sortingCode: "",
  lines: ["丸の内1-1-1"],
});

describe("The area of an address", () => {
  it.effect("is one of those of its country by its code, where it has a list of them, or none", () =>
    Effect.gen(function* () {
      const places = [
        tokyo("13"),
        tokyo(""),
        { ...tokyo("Bayern"), country: CountryCode.make("DE") },
        null,
        tokyo("JP-13"),
        tokyo("Tokyo"),
        { ...tokyo("ca"), country: CountryCode.make("US") },
      ];
      assert.deepStrictEqual(yield* Effect.forEach(places, (place) => answerOf(verifyArea(place))), [
        "done",
        "done",
        "done",
        "done",
        "address_area_unknown",
        "address_area_unknown",
        "address_area_unknown",
      ]);
    }),
  );

  it("is written by its name in the script of its address, unless the post of its country wants its code", () => {
    const latin = { ...tokyo("13"), locality: "Chiyoda-ku", lines: ["1-1-1 Marunouchi"] };
    const oakland = { ...latin, country: CountryCode.make("US"), area: "CA" };
    assert.deepStrictEqual(Array.map([tokyo("13"), latin, oakland, tokyo("")], areaOf), ["東京都", "Tokyo", "CA", ""]);
  });
});

layer(World.layer, { buildPerTest: true })("An address in an area that its country does not have", (test) => {
  test.effect("is refused wherever it would be kept", () =>
    Effect.gen(function* () {
      const { read } = yield* Database;
      const address = tokyo("JP-13");
      const registrant = { ...World.registrant, address };
      const { customer, domain } = yield* World.holding();
      const profile = Struct.pick(customer, Struct.keys(Profile.fields));
      yield* World.addPayMethod(customer.id);
      const method = yield* known(read.query.payMethods.findFirst({ where: { customerId: customer.id } }));
      const contact = {
        name: "Charles Babbage",
        company: "",
        email: Email.make("charles@example.org"),
        phone: null,
        address: null,
        taxId: "",
        language: "en",
        canSignIn: false,
        permissions: [],
        copies: [],
      } as const;
      const contactId = yield* World.onAccount(customer.id, Accounts.addContact(contact));
      const rule: TaxRuleInput = {
        level: 1,
        name: { en: "Tax" },
        country: japan,
        area: null,
        rate: Rate.make(10_000),
        follows: false,
      };
      const ruleId = yield* operation(TaxRules.add(rule));
      const quote: QuoteInput = {
        recipient: {
          _tag: "Prospect",
          currency: CurrencyCode.make("USD"),
          prospect: { name: "青木 愛子", company: "", email: contact.email, address, taxId: "", language: "ja" },
        },
        subject: "Website",
        validUntil: CalendarDate.make("2025-02-14"),
        introduction: "",
        deposit: null,
        notes: "",
        staffNotes: "",
        lines: [
          {
            description: "Design",
            details: "",
            quantity: 1,
            unitPrice: Amount.Amount.make(10_000),
            discount: Rate.make(0),
            taxable: true,
          },
        ],
      };
      const quoteId = yield* operation(Quotes.create({ ...quote, recipient: { _tag: "Customer", id: customer.id } }));
      const { agreed, agreedExtras, expiresOn, gateway, language, notes, registrar, status, years } = yield* inquiry(
        Domains.staffView(domain.id),
      );
      const kept = { agreed, agreedExtras, expiresOn, gateway, language, notes, registrar, status, years };
      const cart = { products: [], domains: [World.cartDomain("tokyo.com")], renewals: [], renewedServices: [] };
      const answers = [
        yield* answerOf(
          operation(Settings.save({ companyCountry: japan, companyAddress: Struct.omit(address, ["country"]) })),
        ),
        yield* answerOf(operation(Settings.save({ domainContact: registrant }))),
        yield* answerOf(operation(TaxRules.add({ ...rule, area: "JP-13" }))),
        yield* answerOf(operation(TaxRules.edit(ruleId, { ...rule, area: "JP-13" }))),
        yield* answerOf(
          operation(Accounts.create({ ...profile, address, email: contact.email, currency: customer.currency })),
        ),
        yield* answerOf(World.onAccount(customer.id, Accounts.changeProfile({ ...profile, address }))),
        yield* answerOf(
          World.onAccount(
            customer.id,
            Accounts.edit({ ...Struct.pick(customer, Struct.keys(CustomerFacts.fields)), address }),
          ),
        ),
        yield* answerOf(World.onAccount(customer.id, Accounts.addContact({ ...contact, address }))),
        yield* answerOf(World.onAccount(customer.id, Accounts.editContact(contactId, { ...contact, address }))),
        yield* answerOf(Payments.edit(customer.id, method.id, { name: "", expires: null, address })),
        yield* answerOf(operation(Quotes.create(quote))),
        yield* answerOf(operation(Quotes.edit(quoteId, quote))),
        yield* answerOf(
          World.onAccount(
            customer.id,
            Orders.place({ cart: { ...cart, promotion: null }, registrant, gateway: null, notes: "", referrer: null }),
          ),
        ),
        yield* answerOf(Management.setContacts(domain, onlyRegistrant(registrant))),
        yield* answerOf(Management.setContacts(domain, { ...onlyRegistrant(World.registrant), tech: registrant })),
        yield* answerOf(World.onAccount(customer.id, Domains.edit(domain.id, { ...kept, registrant }))),
      ];
      assert.deepStrictEqual(answers, Array.replicate("address_area_unknown", answers.length));
    }),
  );
});
