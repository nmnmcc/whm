/** The rules that the reference names are those with which a call can be refused. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import { rules } from "#website/Rules";

layer(NodeServices.layer)("The rules in the reference", (it) => {
  it.effect("are those that the source names on the way of a call, and those of what it writes", () =>
    Effect.gen(function* () {
      const rulesOf = yield* rules;
      // In what answers it, in what that uses, and in the database.
      assert.includeMembers(
        [...rulesOf("customers.add")],
        ["address_unproven", "address_area_unknown", "currency_not_offered", "field_answer", "users_email_taken"],
      );
      // A trigger changes what the customer has in credit.
      assert.include(rulesOf("staffBilling.adjustCredit"), "customers_credit_covers");
      // Both sides share what answers it.
      assert.include(rulesOf("self.changePassword"), "password_wrong");
      // What takes part in it is not known there, but that it can refuse is.
      assert.include(rulesOf("customers.erase"), "plugin_refused");
      // A product of the group needs it.
      assert.deepStrictEqual(rulesOf("catalog.removeGroup"), ["in_use"]);
      assert.deepStrictEqual(rulesOf("orders.list"), []);
    }),
  );
});
