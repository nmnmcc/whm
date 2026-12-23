import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, String, Struct } from "effect";

import { Permission, PermissionArea, turned } from "#domain/Permission";
import { texts } from "#localization/catalogs/en/staff/index";
import * as Format from "#localization/Format";
import { areasOf, changesOf } from "#staff/Permissions";

const format = Format.make({ language: "en", region: null, timeZone: DateTime.zoneMakeOffset(0) });

/** What the page of a role says of its changes. */
const told = (before: ReadonlyArray<Permission>, after: ReadonlyArray<Permission>) =>
  Array.map(changesOf(texts, { format }, before, after), ({ after: now, before: then, name }) => [name, then, now]);

describe("The table of permissions", () => {
  it("has each of them in one place", () => {
    const all = Array.filter(Permission.literals, (each) => each !== "all");
    const areas = areasOf(all);
    assert.deepStrictEqual(Array.map(areas, Struct.get("area")), [...PermissionArea.literals]);
    const placed = Array.flatMap(areas, ({ area, change, delete: gone, look, single }) => [
      ...(area === "reports" ? [] : look),
      ...change,
      ...gone,
      ...single,
    ]);
    assert.sameMembers(placed, all);
    assert.lengthOf(placed, all.length);
  });

  it("says what is not saved yet, by how far one gets and by each single permission", () => {
    assert.deepStrictEqual(told(["customers"], ["customers"]), []);
    assert.deepStrictEqual(told([], ["billing", "billing.change"]), [["Billing", "None", "Change"]]);
    assert.deepStrictEqual(told(["services"], ["services", "services.passwords"]), [
      ["Passwords and transfer codes", "Off", "On"],
    ]);
    assert.deepStrictEqual(told(["all"], []).length, PermissionArea.literals.length + 15);
    const reports = Array.filter(Permission.literals, String.startsWith("reports.")).length;
    assert.deepStrictEqual(told([], ["reports.income"]), [["Reports", "None", `1 / ${reports}`]]);
  });

  it("takes each change back alone", () => {
    const before: ReadonlyArray<Permission> = ["customers", "billing", "billing.refunds"];
    const after = turned(turned(before, ["billing"], false), ["customers.delete"], true);
    assert.deepStrictEqual(after, ["customers", "customers.delete"]);
    const changes = changesOf(texts, { format }, before, after);
    assert.deepStrictEqual(
      Array.map(changes, ({ key, undone }) => [key, undone]),
      [
        ["customers", ["customers"]],
        ["billing", ["customers", "customers.delete", "billing"]],
        ["billing.refunds", ["customers", "customers.delete", "billing", "billing.refunds"]],
      ],
    );
  });
});
