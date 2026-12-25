import { assert, describe, layer } from "@effect/vitest";
import { Certificates, type Gateway } from "@nmnmcc/wsctl/plugin";
import {
  complete,
  computer,
  database,
  failureOf,
  money,
  open,
  payable,
  problemsOf,
  type Received,
  telephone,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Layer, Option, pipe, Record, type Schema, String, Struct } from "effect";
import { Digest, KeyFormat, SecureRandom, Signature } from "effect/crypto";
import { TestClock } from "effect/testing";

import { unionpay as published } from "../src/Authorities.ts";
import * as Fake from "../src/fake/index.ts";
import { merchantCertificate, merchantKey, unionpayCertificate, unionpayKey } from "../src/fake/keys.ts";
import plugin, { make, unionpay } from "../src/index.ts";
import { chainOf, rsa, sign } from "../src/Messages.ts";
import { forgedCertificate, forgedKey } from "./forged.ts";
import { answer } from "./vector.ts";

const crypto = Layer.mergeAll(Digest.layerWebCrypto, Signature.layerWebCrypto).pipe(
  Layer.provideMerge(SecureRandom.layerWebCrypto),
);

/** An empty database for each test, which the modules that it opens share. */
const tables = database(new URL("../drizzle", import.meta.url));

/** The module as it believes the fake. */
const played = make(Fake.authorities);

const yuan = (amount: number) => money(amount, "CNY", 2);

const invoice: Gateway.Payable = {
  ...payable,
  amount: yuan(123_45),
  notifyUrl: new URL("https://my.example.com/api/gateways/unionpay/notifications"),
};

const today = DateTime.makeUnsafe("2026-12-21T06:00:00Z");

const at = (moment: DateTime.Utc) => TestClock.setTime(DateTime.toEpochMillis(moment));

/** The fake, and the module that talks to it with the fake's settings, some of them changed. */
const setUp = Effect.fnUntraced(function* (changed: Readonly<Record<string, Schema.Json>> = {}) {
  yield* at(today);
  const fake = yield* Fake.make;
  const { opened, received } = yield* open(played, { ...Fake.settings, ...changed }, fake.answer);
  return { fake, gateway: complete(opened), received };
});

type World = Effect.Success<ReturnType<typeof setUp>>;

const form = (body: string) => Record.fromEntries(new URLSearchParams(body));

/** A checkout whose form the browser posts to UnionPay's page. */
const checkedOut = Effect.fnUntraced(function* ({ fake, gateway }: World, visitor: Gateway.Visitor = computer) {
  const checkout = yield* gateway.checkout(invoice, visitor);
  assert(checkout._tag === "Posted");
  const { body } = yield* fake.answer({
    method: "POST",
    url: checkout.url,
    headers: {},
    body: new URLSearchParams(checkout.fields).toString(),
    isVerified: true,
    isGuarded: false,
    pinned: null,
  });
  assert.include(body, "respCode=00");
  return checkout.fields["orderId"] ?? "";
});

const queryIdOf = ({ body }: Gateway.Notification) => form(body)["queryId"] ?? "";

const paid = (reference: string): Gateway.Event => ({
  _tag: "Paid",
  payableId: invoice.payableId,
  reference,
  amount: yuan(123_45),
  fee: null,
  kept: null,
});

/** The fields of a notification signed anew with another key and its certificate, some of them changed. */
const resigned = Effect.fnUntraced(function* (
  notification: Gateway.Notification,
  key: string,
  certificate: string,
  changed: Readonly<Record<string, string>> = {},
) {
  const signing = yield* KeyFormat.decodePrivate(KeyFormat.pem(KeyFormat.pkcs8), rsa, key);
  const fields = yield* sign(signing, { ...form(notification.body), ...changed, signPubKeyCert: certificate });
  return { ...notification, body: new URLSearchParams(fields).toString() };
}, Effect.orDie);

/** The name of the last refund that the module asked for. */
const lastRefund = (received: Effect.Effect<ReadonlyArray<Received>>) =>
  Effect.map(received, (all) =>
    pipe(
      all,
      Array.map(({ body, url }) => ({ path: url.pathname, fields: form(body) })),
      Array.filter(({ fields, path }) => path === "/gateway/api/backTransReq.do" && fields["txnType"] === "04"),
      Array.last,
      Option.flatMap(({ fields }) => Record.get(fields, "orderId")),
      Option.getOrElse(() => ""),
    ),
  );

layer(Layer.merge(crypto, tables), { buildPerTest: true })("UnionPay", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it("answers UnionPay's notifications with ok", () => {
    assert.deepStrictEqual(unionpay.taken, { type: "text/plain", body: "ok" });
  });

  describe("signatures", () => {
    it.effect("ships UnionPay's middle certificates, each issued by its root", () =>
      Effect.gen(function* () {
        for (const authority of [published.production, published.test]) {
          const { middle, root } = yield* chainOf(authority);
          assert.isTrue(yield* Certificates.isIssuedBy(middle, root));
          assert.isTrue(yield* Certificates.isIssuedBy(root, root));
        }
      }),
    );

    it.effect("believes what UnionPay's test environment signed, by UnionPay's own certificates", () =>
      Effect.gen(function* () {
        yield* at(DateTime.makeUnsafe("2026-12-21T07:00:00Z"));
        const { calls, opened } = yield* open(unionpay, Fake.settings, () => ({ body: answer }));
        // UnionPay's answer is believed, and it says that it does not know the fake's merchant key.
        const { detail, reason } = yield* failureOf(complete(opened).trial);
        assert.strictEqual(reason, "Refused");
        assert.include(detail, "[9100004]Signature verification failed (11)");
        assert.deepStrictEqual(yield* calls, ["POST /gateway/api/queryTrans.do"]);
      }),
    );

    it.effect("does not believe a certificate of the test environment in production", () =>
      Effect.gen(function* () {
        yield* at(DateTime.makeUnsafe("2026-12-21T07:00:00Z"));
        const { opened } = yield* open(unionpay, { ...Fake.settings, sandbox: false }, () => ({ body: answer }));
        assert.deepStrictEqual(yield* failureOf(complete(opened).trial), {
          reason: "Refused",
          detail: "UnionPay’s certificate is not issued by the authority of this environment.",
        });
      }),
    );

    it.effect("signs requests as UnionPay asks, which the fake verifies", () =>
      Effect.gen(function* () {
        const { gateway, received } = yield* setUp();
        yield* gateway.trial;
        const [query] = yield* received;
        assert.strictEqual(query?.url.href, "https://gateway.test.cup.com.cn/gateway/api/queryTrans.do");
        assert.deepStrictEqual(Struct.omit(form(query?.body ?? ""), ["orderId", "signature"]), {
          version: "5.1.0",
          encoding: "UTF-8",
          signMethod: "01",
          accessType: "0",
          merId: Fake.merchantNumber,
          certId: "1066500001",
          txnType: "00",
          txnSubType: "00",
          bizType: "000000",
          txnTime: "20261221140000",
        });
      }),
    );

    it.effect("tells when UnionPay does not take the signing key", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setUp({ signingKey: forgedKey });
        const { detail, reason } = yield* failureOf(gateway.trial);
        assert.strictEqual(reason, "Refused");
        assert.include(detail, "do not belong together");
      }),
    );

    it.effect("takes the key and the certificate as openssl writes them out of a PFX file", () =>
      Effect.gen(function* () {
        const bag = "Bag Attributes\n    localKeyID: 01 00 00 00 \n    friendlyName: sign\n";
        const { gateway } = yield* setUp({
          signingKey: `${bag}Key Attributes: <No Attributes>\n${merchantKey}\n`,
          signingCertificate: `${bag}subject=C=cn\nissuer=C=CN\n${merchantCertificate}\n`,
        });
        yield* gateway.trial;
      }),
    );

    it.effect("does not open with a key that is not in PEM", () =>
      Effect.gen(function* () {
        assert.deepStrictEqual(yield* failureOf(setUp({ signingKey: "000000" })), {
          reason: "Refused",
          detail: "The signing key is not a private key in PEM without a password.",
        });
      }),
    );
  });

  describe("checkout", () => {
    it.effect("posts a signed form to UnionPay's page for computers", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const checkout = yield* world.gateway.checkout(invoice, computer);
        assert(checkout._tag === "Posted");
        assert.strictEqual(checkout.url.href, "https://gateway.test.cup.com.cn/gateway/api/frontTransReq.do");
        assert.match(checkout.fields["orderId"] ?? "", /^[0-9a-f]{32}$/);
        assert.deepStrictEqual(Struct.omit(checkout.fields, ["orderId", "signature"]), {
          version: "5.1.0",
          encoding: "UTF-8",
          signMethod: "01",
          accessType: "0",
          merId: Fake.merchantNumber,
          certId: "1066500001",
          txnType: "01",
          txnSubType: "01",
          bizType: "000201",
          channelType: "07",
          currencyCode: "156",
          txnAmt: "12345",
          txnTime: "20261221140000",
          payTimeout: "20261221141500",
          frontUrl: invoice.returnUrl.href,
          backUrl: invoice.notifyUrl.href,
          reqReserved: invoice.payableId,
        });
        // The fake learns of a trade when the browser posts its form.
        const orderId = yield* checkedOut(world);
        assert.deepStrictEqual(yield* world.fake.waiting, [
          { trade: orderId, code: null, amount: "123.45", currency: "CNY", subject: "" },
        ]);
      }),
    );

    it.effect("posts to UnionPay's page for telephones on a telephone, also with codes on computers", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setUp({ qrCode: true });
        const checkout = yield* gateway.checkout(invoice, telephone);
        assert(checkout._tag === "Posted");
        assert.strictEqual(checkout.fields["channelType"], "08");
        assert.strictEqual(checkout.fields["bizType"], "000201");
      }),
    );

    it.effect("shows a code on a computer, which the customer pays with 云闪付", () =>
      Effect.gen(function* () {
        const { fake, gateway, received } = yield* setUp({ qrCode: true });
        const checkout = yield* gateway.checkout(invoice, computer);
        assert(checkout._tag === "Scan");
        assert.strictEqual(checkout.code, "https://qr.unionpay.example/000000000000000000001");
        assert.deepStrictEqual(checkout.expiresAt, DateTime.add(today, { days: 1 }));
        assert.strictEqual(checkout.text["zh-Hans"], "请使用云闪付或银行 App 扫码付款。");
        const [asked] = yield* received;
        assert.strictEqual(asked?.url.pathname, "/gateway/api/backTransReq.do");
        assert.deepStrictEqual(
          Struct.pick(form(asked?.body ?? ""), ["txnSubType", "bizType", "channelType", "payTimeout"]),
          {
            txnSubType: "07",
            bizType: "000000",
            channelType: "08",
            payTimeout: "20261222140000",
          },
        );
        const [waiting] = yield* fake.waiting;
        assert.strictEqual(waiting?.code, checkout.code);
        const notification = yield* fake.pay(waiting?.trade ?? "");
        assert.deepStrictEqual(yield* gateway.notified(notification), [paid(queryIdOf(notification))]);
      }),
    );

    it.effect("takes yuan only", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setUp();
        assert.deepStrictEqual(yield* failureOf(gateway.checkout(payable, computer)), {
          reason: "Refused",
          detail: "UnionPay takes yuan only, not USD.",
        });
      }),
    );
  });

  describe("notifications", () => {
    it.effect("books a payment once, however often UnionPay tells of it", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        assert.strictEqual(notification.url.href, invoice.notifyUrl.href);
        const events = yield* world.gateway.notified(notification);
        assert.deepStrictEqual(events, [paid(queryIdOf(notification))]);
        // The core books by the reference, so the same events again change nothing.
        assert.deepStrictEqual(yield* world.gateway.notified(notification), events);
      }),
    );

    it.effect("books the payment of an older trade after a new checkout", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const older = yield* checkedOut(world);
        yield* checkedOut(world);
        const notification = yield* world.fake.pay(older);
        assert.deepStrictEqual(yield* world.gateway.notified(notification), [paid(queryIdOf(notification))]);
      }),
    );

    it.effect("refuses a notification that is not as UnionPay signed it", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        const changed = { ...notification, body: String.replace("txnAmt=12345", "txnAmt=1")(notification.body) };
        assert.deepStrictEqual(yield* failureOf(world.gateway.notified(changed)), {
          reason: "Refused",
          detail: "UnionPay’s signature does not fit the message.",
        });
      }),
    );

    it.effect("refuses a forged certificate with UnionPay's name", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        const forged = yield* resigned(notification, forgedKey, forgedCertificate);
        assert.deepStrictEqual(yield* failureOf(world.gateway.notified(forged)), {
          reason: "Refused",
          detail: "UnionPay’s certificate is not issued by the authority of this environment.",
        });
      }),
    );

    it.effect("does not read a certificate without end", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        const endless = `${forgedCertificate}${String.repeat(20_000)("\n")}`;
        const forged = yield* resigned(notification, forgedKey, endless);
        assert.deepStrictEqual(yield* failureOf(world.gateway.notified(forged)), {
          reason: "Refused",
          detail: "The certificate is too long.",
        });
      }),
    );

    it.effect("refuses a certificate that the same authority issued to a merchant", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        const forged = yield* resigned(notification, merchantKey, merchantCertificate);
        assert.deepStrictEqual(yield* failureOf(world.gateway.notified(forged)), {
          reason: "Refused",
          detail: "The message is signed with a certificate that is not UnionPay’s.",
        });
      }),
    );

    it.effect("refuses UnionPay's certificate after its end", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        yield* at(DateTime.makeUnsafe("2035-01-02T00:00:00Z"));
        assert.deepStrictEqual(yield* failureOf(world.gateway.notified(notification)), {
          reason: "Refused",
          detail: "UnionPay’s certificate is not valid now.",
        });
      }),
    );

    it.effect("books nothing for another merchant, or a trade that it does not know", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        const other = yield* resigned(notification, unionpayKey, unionpayCertificate, { merId: "777290058110097" });
        assert.deepStrictEqual(yield* world.gateway.notified(other), []);
        const unknown = yield* resigned(notification, unionpayKey, unionpayCertificate, {
          orderId: "0123456789abcdef",
        });
        assert.deepStrictEqual(yield* world.gateway.notified(unknown), []);
      }),
    );

    it.effect("refuses a payment of another amount than its trade asked for", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const orderId = yield* checkedOut(world);
        const notification = yield* world.fake.pay(orderId);
        const less = yield* resigned(notification, unionpayKey, unionpayCertificate, { txnAmt: "100" });
        assert.deepStrictEqual(yield* failureOf(world.gateway.notified(less)), {
          reason: "Refused",
          detail: `UnionPay tells of 100 fen for order ${orderId}, which asked for 12345.`,
        });
      }),
    );
  });

  describe("the way back", () => {
    it.effect("finds a payment by asking UnionPay, and believes nothing that comes back with the customer", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const older = yield* checkedOut(world);
        yield* checkedOut(world);
        const told = { orderId: older, respCode: "00", queryId: "1" };
        assert.deepStrictEqual(yield* world.gateway.returned(invoice, told), []);
        // UnionPay's notification does not arrive.
        const notification = yield* world.fake.pay(older);
        assert.deepStrictEqual(yield* world.gateway.returned(invoice, told), [paid(queryIdOf(notification))]);
      }),
    );
  });

  describe("refunds", () => {
    /** A payment of the invoice that UnionPay told of. */
    const paidUp = Effect.fnUntraced(function* (world: World) {
      const notification = yield* world.fake.pay(yield* checkedOut(world));
      yield* world.gateway.notified(notification);
      return queryIdOf(notification);
    });

    it.effect("pays back in parts up to the payment, each once UnionPay tells that it went back", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const payment = yield* paidUp(world);
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(100_00), "first"), []);
        const asked = Array.findFirst(yield* world.received, ({ body }) => form(body)["txnType"] === "04");
        assert.deepStrictEqual(
          Struct.pick(form(Option.getOrElse(Option.map(asked, Struct.get("body")), () => "")), [
            "txnSubType",
            "bizType",
            "channelType",
            "origQryId",
            "txnAmt",
            "backUrl",
          ]),
          {
            txnSubType: "00",
            bizType: "000201",
            channelType: "07",
            origQryId: payment,
            txnAmt: "10000",
            backUrl: invoice.notifyUrl.href,
          },
        );
        const done = yield* world.fake.settle(yield* lastRefund(world.received), true);
        assert.deepStrictEqual(yield* world.gateway.notified(done), [
          { _tag: "Refunded", payment, reference: queryIdOf(done), amount: yuan(100_00) },
        ]);
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(23_45), "second"), []);
        assert.deepStrictEqual(yield* failureOf(world.gateway.refund(payment, yuan(1), "third")), {
          reason: "Refused",
          detail: "UnionPay: 交易金额超限 (33)",
        });
      }),
    );

    it.effect("tells of a refund that fails after UnionPay took it, which is made anew when asked for again", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const payment = yield* paidUp(world);
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(123_45), "same"), []);
        const first = yield* lastRefund(world.received);
        const failed = yield* world.fake.settle(first, false);
        assert.deepStrictEqual(yield* world.gateway.notified(failed), [
          { _tag: "RefundFailed", payment, reference: queryIdOf(failed), reason: "交易失败" },
        ]);
        // Nothing was booked, so the core asks with the same key again.
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(123_45), "same"), []);
        const second = yield* lastRefund(world.received);
        assert.notStrictEqual(second, first);
        const done = yield* world.fake.settle(second, true);
        assert.deepStrictEqual(yield* world.gateway.notified(done), [
          { _tag: "Refunded", payment, reference: queryIdOf(done), amount: yuan(123_45) },
        ]);
      }),
    );

    it.effect("asks UnionPay about a refund that is asked for again, instead of making another", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const payment = yield* paidUp(world);
        const refunds = Effect.map(
          world.received,
          Array.filter(({ body }) => form(body)["txnType"] === "04"),
        );
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(50_00), "same"), []);
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(50_00), "same"), []);
        const done = yield* world.fake.settle(yield* lastRefund(world.received), true);
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(50_00), "same"), [
          { _tag: "Refunded", payment, reference: queryIdOf(done), amount: yuan(50_00) },
        ]);
        assert.lengthOf(yield* refunds, 1);
      }),
    );

    it.effect("pays back only payments of this module", () =>
      Effect.gen(function* () {
        const { gateway } = yield* setUp();
        assert.deepStrictEqual(yield* failureOf(gateway.refund("000000000000000000009", yuan(1_00), "first")), {
          reason: "Refused",
          detail: "The payment 000000000000000000009 is not one of this module.",
        });
      }),
    );
  });

  describe("opened again", () => {
    it.effect("remembers its trades, their payments and the refunds that were asked for", () =>
      Effect.gen(function* () {
        const world = yield* setUp();
        const notification = yield* world.fake.pay(yield* checkedOut(world));
        const payment = queryIdOf(notification);
        yield* world.gateway.notified(notification);
        assert.deepStrictEqual(yield* world.gateway.refund(payment, yuan(50_00), "same"), []);
        const { opened, received } = yield* open(played, Fake.settings, world.fake.answer);
        const again = complete(opened);
        assert.deepStrictEqual(yield* again.returned(invoice, {}), [paid(payment)]);
        assert.deepStrictEqual(yield* again.refund(payment, yuan(50_00), "same"), []);
        assert.isFalse(Array.some(yield* received, ({ body }) => form(body)["txnType"] === "04"));
      }),
    );
  });
});
