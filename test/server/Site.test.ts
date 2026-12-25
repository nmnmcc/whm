import { assert, describe, it, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Layer } from "effect";

import { CustomerRoute } from "#customer/routes";
import { FailureId, InvoiceId, OrderId } from "#domain/Ids";
import { orderReturnPage, returnPage, signInPage, Site, staffFailurePage } from "#server/Site";

const at = (url: string) =>
  Site.layer.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { WSCTL_URL: url } }))));

const invoice = InvoiceId.make("0193f3a4-7d2e-7c44-8b1e-0a4f7f1f2d11");
const order = OrderId.make("0193f3a4-7d2e-7c44-8b1e-0a4f7f1f2d13");
const failure = FailureId.make("0193f3a4-7d2e-7c44-8b1e-0a4f7f1f2d12");

layer(at("https://my.example"))("An installation with a host of its own", (test) => {
  test.effect("is where its links lead", () =>
    Effect.gen(function* () {
      assert.strictEqual((yield* signInPage).href, "https://my.example/login");
      assert.strictEqual(CustomerRoute.Home.href(), "/");
    }),
  );
});

layer(at("https://example.com/billing"))("An installation below a path", (test) => {
  test.effect("is where its links lead", () =>
    Effect.gen(function* () {
      assert.strictEqual((yield* Site).url.href, "https://example.com/billing/");
      assert.strictEqual((yield* signInPage).href, "https://example.com/billing/login");
      assert.strictEqual(
        (yield* staffFailurePage(failure)).href,
        `https://example.com/billing/admin/health/failures/${failure}`,
      );
      assert.strictEqual(
        (yield* returnPage(invoice, "stripe")).href,
        `https://example.com/billing/api/payables/${invoice}/return/stripe`,
      );
      assert.strictEqual(
        (yield* orderReturnPage(order, "stripe")).href,
        `https://example.com/billing/api/orders/${order}/return/stripe`,
      );
    }),
  );
});

describe("An installation", () => {
  it.effect.each([
    "http://example.com",
    "https://example.com/?a=1",
    "https://example.com/a%2Fb",
    "https://example.com/:id",
  ])("does not start at %s", (url) =>
    Effect.gen(function* () {
      assert.isTrue(Exit.isFailure(yield* Effect.exit(Effect.scoped(Layer.build(at(url))))));
    }),
  );
});
