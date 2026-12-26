/** The days around the expiry of a domain. */
import { assert, describe, it } from "@effect/vitest";

import { domainDaysOf, type DomainRules, meetsIcann } from "#domain/DomainDays";

const usual: DomainRules = {
  domainNoticesBefore: [30, 7],
  domainNoticesAfter: [3],
  domainsDueBefore: 5,
  invoiceDaysBefore: { months: 14, years: 14, domains: 21 },
};

describe("A domain that nobody renews", () => {
  it("is invoiced before the day on which that is due, which is before the expiry", () => {
    assert.deepStrictEqual(domainDaysOf(usual), [
      { step: "notice", day: -30 },
      { step: "invoice", day: -26 },
      { step: "notice", day: -7 },
      { step: "due", day: -5 },
      { step: "expiry", day: 0 },
      { step: "notice", day: 3 },
    ]);
  });

  it("is announced as ICANN demands by default, and not if one of the three notices is missing", () => {
    assert.isTrue(meetsIcann(usual));
    assert.isTrue(meetsIcann({ domainNoticesBefore: [60, 35, 4], domainNoticesAfter: [5, 20] }));
    assert.isFalse(meetsIcann({ ...usual, domainNoticesBefore: [30] }));
    assert.isFalse(meetsIcann({ ...usual, domainNoticesBefore: [14, 7] }));
    assert.isFalse(meetsIcann({ ...usual, domainNoticesAfter: [10] }));
    assert.isFalse(meetsIcann({ ...usual, domainNoticesAfter: [] }));
  });
});
