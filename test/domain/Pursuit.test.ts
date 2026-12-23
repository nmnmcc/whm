/** What happens to a renewal that nobody pays, along the days around the one on which it is due. */
import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { flowOf, type FlowRules } from "#domain/Pursuit";

const rules: FlowRules = {
  invoiceDaysBefore: { months: 7, years: 30, domains: 21 },
  remindDaysBefore: 3,
  chargeDaysBefore: 1,
  chargeAgain: { every: 2, times: 2 },
  overdueNoticeDays: [5, 1],
  lateFee: null,
  suspendAfter: 5,
  terminateAfter: 30,
  domainsDueBefore: 4,
};
const told = (...given: Parameters<typeof flowOf>) => Array.map(flowOf(...given), ({ day, step }) => `${day} ${step}`);

describe("The flow of a renewal", () => {
  it("goes from its invoice to the end of the service, in the order of the days", () => {
    assert.deepStrictEqual(told(rules, "months"), [
      "-7 invoice",
      "-3 reminder",
      "-1 charge",
      "1 charge",
      "1 notice",
      "3 charge",
      "5 notice",
      "5 suspension",
      "30 termination",
    ]);
    assert.strictEqual(told(rules, "years")[0], "-30 invoice");
  });

  it("ends for a domain when it expires, as nobody suspends one", () => {
    assert.deepStrictEqual(Array.takeRight(told(rules, "domains"), 2), ["4 expiry", "5 notice"]);
  });

  it("does nothing that is off, and has nothing late on the day on which it is due", () => {
    const quiet = {
      ...rules,
      remindDaysBefore: null,
      chargeAgain: null,
      overdueNoticeDays: [],
      suspendAfter: 0,
      terminateAfter: null,
    };
    assert.deepStrictEqual(told(quiet, "months"), ["-7 invoice", "-1 charge", "1 suspension"]);
  });
});
