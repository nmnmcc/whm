import { assert, describe, it } from "@effect/vitest";
import { Array, Result, Schema } from "effect";

import { CaptchaInput } from "#domain/Captcha";
import * as Problem from "#domain/Problem";

const decode = Schema.decodeResult(CaptchaInput, { errors: "all", reportInput: true });

const wrong = (kind: CaptchaInput["kind"], siteKey: string) =>
  Result.match(decode({ kind, siteKey, places: ["signIn"], who: "visitors" }), {
    onFailure: ({ issue }) => Array.fromIterable(Problem.ofIssue(issue)),
    onSuccess: () => [],
  });

describe("What shows that a person is there", () => {
  it("needs the key of its service for the pages, if it is a service", () => {
    assert.deepStrictEqual(wrong("hcaptcha", ""), [["siteKey", { _tag: "Missing" }]]);
    assert.deepStrictEqual(wrong("turnstile", " "), [["siteKey", { _tag: "Missing" }]]);
    assert.deepStrictEqual(wrong("turnstile", "site"), []);
    assert.deepStrictEqual(wrong("work", ""), []);
  });
});
