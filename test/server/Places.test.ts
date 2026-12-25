import { assert, describe, it, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { Profile } from "#domain/Accounts";
import type { Address } from "#domain/Address";
import { areaOf } from "#domain/Places";
import { onlyRegistrant } from "#domain/Registrant";
import { CountryCode } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Database } from "#server/database/Database";
import * as Management from "#server/Management";
import { known, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import { placeOf, verifyArea } from "#server/Places";
import * as Settings from "#server/Settings";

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
    const areas = Array.map([tokyo("13"), latin, oakland, tokyo("")], (address) =>
      areaOf(address, placeOf(address.country)),
    );
    assert.deepStrictEqual(areas, ["東京都", "Tokyo", "CA", ""]);
  });
});

layer(World.layer, { buildPerTest: true })("An address in an area that its country does not have", (test) => {
  test.effect("is refused where it would be kept or handed on", () =>
    Effect.gen(function* () {
      const { read } = yield* Database;
      const address = tokyo("JP-13");
      const { customer, domain } = yield* World.holding();
      const profile = Struct.pick(customer, [...Struct.keys(Profile.to.fields), "receiving"]);
      yield* World.addPayMethod(customer.id);
      const method = yield* known(read.query.payMethods.findFirst({ where: { customerId: customer.id } }));
      const answers = [
        yield* answerOf(World.onAccount(customer.id, Accounts.changeProfile({ ...profile, address }))),
        yield* answerOf(Payments.edit(customer.id, method.id, { name: "", expires: null, address })),
        yield* answerOf(
          Management.setContacts(domain, {
            ...onlyRegistrant(World.registrant),
            tech: { ...World.registrant, address },
          }),
        ),
        yield* answerOf(operation(Settings.save({ companyAddress: address }))),
      ];
      assert.deepStrictEqual(answers, Array.replicate("address_area_unknown", answers.length));
    }),
  );
});
