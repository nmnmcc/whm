import { assert, layer } from "@effect/vitest";
import { Domain, Gateway } from "@nmnmcc/wsctl/plugin";
import {
  computer,
  database,
  failureOf,
  holder,
  money,
  ok,
  payable,
  play,
  problemsOf,
  type Reply,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { Headers } from "effect/http";

import { authorizenet } from "../src/AuthorizeNet.ts";
import plugin from "../src/index.ts";

const settings = {
  apiLoginId: "5KP3u95bQpv",
  currency: "USD",
  sandbox: false,
  keepMethods: false,
  transactionKey: "346HZ32z3fP4hTG2",
};
const keeping = { ...settings, keepMethods: true };

const invoiceId = payable.payableId;
const otherInvoiceId = Option.getOrThrow(Gateway.payableIn("019b3a5e-0000-7000-8000-00000000002b"));
const customerId = holder.id;
const transId = "60020981676";
const profileId = "39223758";
const paymentProfileId = "35936989";
const token = "FCfc6VbKGFztf8g4ZkAE+fNmwy7/TqsMh3D6VB+2HJ9v3/Kw==";

// oxlint-disable-next-line effecttsgo/schema-sync -- It is plain JSON that cannot fail.
const written = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

const api = "POST /xml/v1/request.api";
const asked = (request: string) => `${api} ${request}Request`;

/** An answer of the API, which Authorize.net begins with a mark of the byte order. */
const answer = (
  fields: Readonly<Record<string, unknown>>,
  messages: unknown = { resultCode: "Ok", message: [success] },
) => ok(`\uFEFF${written({ ...fields, messages })}`);

const success = { code: "I00001", text: "Successful." };

const error = (code: string, text: string) => answer({}, { resultCode: "Error", message: [{ code, text }] });

const notThere = error("E00040", "The record cannot be found.");

/** A transaction as `getTransactionDetails` describes it, of $123.45 for the payable unless said otherwise. */
const transaction = (fields: Readonly<Record<string, unknown>> = {}) => ({
  transId,
  submitTimeUTC: "2026-11-02T10:00:00.757Z",
  transactionType: "authCaptureTransaction",
  transactionStatus: "capturedPendingSettlement",
  responseCode: 1,
  responseReasonCode: 1,
  responseReasonDescription: "Approval",
  authCode: "LZ6I19",
  order: { invoiceNumber: "2026-0042", description: `Invoice 2026-0042 [${invoiceId}]` },
  authAmount: 123.45,
  settleAmount: 123.45,
  payment: { creditCard: { cardNumber: "XXXX1111", expirationDate: "XXXX", cardType: "Visa" } },
  ...fields,
});

const details = (fields: Readonly<Record<string, unknown>> = {}): Reply => answer({ transaction: transaction(fields) });

/** The details as the reference shows them: wrapped, with one message that is no list, and amounts in strings. */
const wrapped = (fields: Readonly<Record<string, unknown>> = {}): Reply =>
  ok(
    written({
      getTransactionDetailsResponse: {
        "-xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
        "-xmlns": "AnetApi/xml/v1/schema/AnetApiSchema.xsd",
        messages: { resultCode: "Ok", message: success },
        transaction: { ...transaction(fields), authAmount: "123.45", settleAmount: "123.45" },
      },
    }),
  );

const transacted = (fields: Readonly<Record<string, unknown>>, messages?: unknown) =>
  answer(
    {
      transactionResponse: {
        responseCode: "1",
        authCode: "HW617E",
        transId,
        accountNumber: "XXXX1111",
        accountType: "Visa",
        messages: [{ code: "1", description: "This transaction has been approved." }],
        ...fields,
      },
    },
    messages,
  );

const unsuccessful = { resultCode: "Error", message: [{ code: "E00027", text: "The transaction was unsuccessful." }] };

const profile = (description: string = customerId, paymentProfiles: ReadonlyArray<unknown> = [visa]) =>
  answer({
    profile: {
      paymentProfiles,
      profileType: "regular",
      customerProfileId: profileId,
      description,
      email: "ada@example.com",
    },
    subscriptionIds: [],
  });

const visa = {
  customerPaymentProfileId: paymentProfileId,
  customerType: "individual",
  payment: { creditCard: { cardNumber: "XXXX1111", expirationDate: "2028-05", cardType: "Visa" } },
};

const checking = {
  customerPaymentProfileId: "35936990",
  payment: {
    bankAccount: {
      accountType: "checking",
      routingNumber: "XXXX0882",
      accountNumber: "XXXX6789",
      bankName: "First Bank",
    },
  },
};

const amount = money(123_45, "USD", 2);
const paid: Gateway.Event = { _tag: "Paid", payableId: invoiceId, reference: transId, amount, fee: null, kept: null };
const card = { token: Redacted.make(`${profileId}/${paymentProfileId}`), label: "Visa •••• 1111", expires: "2028-05" };

/** A notification as Authorize.net sends it. */
const told = (eventType: string, payload: Readonly<Record<string, unknown>>) => ({
  body: written({
    notificationId: "d0e8e7fe-c3e7-4add-a480-27bc5ce28a18",
    eventType,
    eventDate: "2026-11-02T10:00:02.0080095Z",
    webhookId: "63d6fea2-aa13-4b1d-a204-f5fbc15942b7",
    payload,
  }),
  headers: Headers.fromInput({ "content-type": "application/json", "x-anet-signature": "sha512=00" }),
  url: new URL("https://my.example.com/api/gateways/authorizenet/notifications"),
});

const transactionTold = (eventType: string, id = transId) =>
  told(eventType, {
    responseCode: 1,
    authCode: "LZ6I19",
    avsResponse: "Y",
    authAmount: 123.45,
    entityName: "transaction",
    id,
  });

const paymentProfileTold = (change: string) =>
  told(`net.authorize.customer.paymentProfile.${change}`, {
    customerProfileId: Number(profileId),
    entityName: "customerPaymentProfile",
    id: paymentProfileId,
    customerType: "individual",
  });

const requestsOf = Effect.map(Array.map(([command]: readonly [string, unknown]) => command));

layer(database())("Authorize.net", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("asks for a payment page for the amount, to which the browser posts the token", () =>
    Effect.gen(function* () {
      const { calls, gateway, received } = yield* play(authorizenet, settings, {
        [asked("getHostedPaymentPage")]: answer({ token }),
      });
      assert.deepStrictEqual(yield* gateway.checkout(payable, computer), {
        _tag: "Posted",
        url: new URL("https://accept.authorize.net/payment/payment"),
        fields: { token },
      });
      const [[, body] = []] = yield* calls;
      // The order of the members is that of the reference, as Authorize.net turns them into XML.
      assert.strictEqual(
        written(body),
        written({
          getHostedPaymentPageRequest: {
            merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
            transactionRequest: {
              transactionType: "authCaptureTransaction",
              amount: "123.45",
              currencyCode: "USD",
              order: { invoiceNumber: "2026-0042", description: `Invoice 2026-0042 [${invoiceId}]` },
              customer: { email: "ada@example.com" },
            },
            hostedPaymentSettings: {
              setting: [
                {
                  settingName: "hostedPaymentReturnOptions",
                  settingValue:
                    '{"showReceipt":true,"url":"https://my.example.com/invoices/42/return","cancelUrl":"https://my.example.com/invoices/42"}',
                },
              ],
            },
          },
        }),
      );
      const [sent] = yield* received;
      assert.strictEqual(sent?.url.href, "https://api.authorize.net/xml/v1/request.api");
    }),
  );

  it.effect("uses the sandbox when told to, and takes no other currency than that of the account", () =>
    Effect.gen(function* () {
      const { gateway, offered, received } = yield* play(
        authorizenet,
        { ...settings, sandbox: true },
        { [asked("getHostedPaymentPage")]: answer({ token }) },
      );
      assert.deepInclude(yield* gateway.checkout(payable, computer), {
        url: new URL("https://test.authorize.net/payment/payment"),
      });
      const [sent] = yield* received;
      assert.strictEqual(sent?.url.href, "https://apitest.authorize.net/xml/v1/request.api");
      assert.deepStrictEqual(offered.currencies, [Domain.CurrencyCode.make("USD")]);
      // Customers pay on a page of Authorize.net, not in a form on the page of wsctl.
      assert.isUndefined(offered.element);
    }),
  );

  it.effect("asks for and reads amounts in the one currency of the account", () =>
    Effect.gen(function* () {
      const euros = money(123_45, "EUR", 2);
      const { calls, gateway, offered } = yield* play(
        authorizenet,
        { ...settings, currency: "EUR" },
        {
          [asked("getHostedPaymentPage")]: answer({ token }),
          [asked("getTransactionDetails")]: details(),
        },
      );
      assert.deepStrictEqual(offered.currencies, [Domain.CurrencyCode.make("EUR")]);
      yield* gateway.checkout({ ...payable, amount: euros }, computer);
      const [[, page] = []] = yield* calls;
      assert.include(written(page), `"amount":"123.45","currencyCode":"EUR"`);
      // Authorize.net names no currency in what it answers.
      assert.deepStrictEqual(yield* gateway.notified(transactionTold("net.authorize.payment.authcapture.created")), [
        { ...paid, amount: euros },
      ]);
    }),
  );

  it.effect("offers no profile to somebody who pays for the customer", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, keeping, {
        [asked("getHostedPaymentPage")]: answer({ token }),
      });
      yield* gateway.checkout({ ...payable, holder: null }, computer);
      const [[, page] = []] = yield* calls;
      assert.notInclude(written(page), "customerProfileId");
    }),
  );

  it.effect("offers the customer's profile on the page when it keeps payment methods, and finds the one it made", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, keeping, {
        [asked("createCustomerProfile")]: error("E00039", `A duplicate record with ID ${profileId} already exists.`),
        [asked("getCustomerProfile")]: profile(),
        [asked("getHostedPaymentPage")]: answer({ token }),
      });
      yield* gateway.checkout(payable, computer);
      const [[, create] = [], [, get] = [], [, page] = []] = yield* calls;
      assert.deepStrictEqual(create, {
        createCustomerProfileRequest: {
          merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
          profile: { description: customerId, email: "ada@example.com" },
        },
      });
      assert.deepStrictEqual(get, {
        getCustomerProfileRequest: {
          merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
          customerProfileId: profileId,
          unmaskExpirationDate: "true",
        },
      });
      assert.include(written(page), `"profile":{"customerProfileId":"${profileId}"}`);
    }),
  );

  it.effect("refuses a profile of the same address that another customer made", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(authorizenet, keeping, {
        [asked("createCustomerProfile")]: error("E00039", `A duplicate record with ID ${profileId} already exists.`),
        [asked("getCustomerProfile")]: profile("019b3a5e-0000-7000-8000-000000000008"),
      });
      assert.deepStrictEqual(yield* failureOf(gateway.checkout(payable, computer)), {
        reason: "Refused",
        detail: "Authorize.net named the profile of someone else.",
      });
    }),
  );

  it.effect("tells what a notification names, as Authorize.net knows it now", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, settings, {
        [asked("getTransactionDetails")]: [
          wrapped(),
          details({ transactionStatus: "settledSuccessfully" }),
          details({ transactionStatus: "FDSPendingReview" }),
          details({ transactionStatus: "declined", settleAmount: 0 }),
          details({ transactionStatus: "voided", settleAmount: "0.00" }),
          details({ transactionStatus: "returnedItem" }),
          details({ order: { invoiceNumber: "A-1", description: "Shop order" } }),
        ],
      });
      const all = yield* Effect.forEach(Array.range(1, 7), () =>
        gateway.notified(transactionTold("net.authorize.payment.authcapture.created")),
      );
      assert.deepStrictEqual(all, [
        [paid],
        [paid],
        [{ _tag: "Pending", payableId: invoiceId, reference: transId }],
        [{ _tag: "Failed", payableId: invoiceId, reference: transId, reason: "declined" }],
        [paid, { _tag: "Refunded", payment: transId, reference: `void-${transId}`, amount }],
        [
          paid,
          {
            _tag: "Disputed",
            payment: transId,
            reference: `return-${transId}`,
            amount,
            reason: "returnedItem",
            state: "lost",
            dueBy: null,
            fee: null,
            takesBack: true,
          },
        ],
        // Authorize.net knows payments that are not of wsctl, such as those of a shop of the operator.
        [],
      ]);
      const [[, asking] = []] = yield* calls;
      assert.deepStrictEqual(asking, {
        getTransactionDetailsRequest: {
          merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
          transId,
        },
      });
    }),
  );

  it.effect("tells a refund of a payment of wsctl, and nothing of what it does not know", () =>
    Effect.gen(function* () {
      const refundId = "60020981700";
      const { calls, gateway } = yield* play(authorizenet, settings, {
        [asked("getTransactionDetails")]: [
          details({
            transId: refundId,
            refTransId: transId,
            transactionType: "refundTransaction",
            transactionStatus: "refundPendingSettlement",
            order: { invoiceNumber: "0000-000000000001" },
            authAmount: 10,
            settleAmount: 10,
          }),
          details({ transactionStatus: "settledSuccessfully" }),
          notThere,
        ],
      });
      assert.deepStrictEqual(
        yield* gateway.notified(transactionTold("net.authorize.payment.refund.created", refundId)),
        [{ _tag: "Refunded", payment: transId, reference: refundId, amount: money(10_00, "USD", 2) }],
      );
      assert.deepStrictEqual(yield* gateway.notified(transactionTold("net.authorize.payment.authcapture.created")), []);
      assert.deepStrictEqual(
        yield* gateway.notified(
          told("net.authorize.customer.subscription.created", { entityName: "subscription", id: "1" }),
        ),
        [],
      );
      assert.deepStrictEqual(
        yield* gateway.notified(transactionTold("net.authorize.payment.authcapture.created", "../1")),
        [],
      );
      assert.lengthOf(yield* calls, 3);
    }),
  );

  it.effect("pays back in the currency of the payment, which an account that takes another one by now refuses", () =>
    Effect.gen(function* () {
      const notTaken =
        "The supplied currency code is either invalid, not supported, not allowed for this merchant or doesn't have an exchange rate.";
      const { calls, gateway } = yield* play(
        authorizenet,
        { ...settings, currency: "EUR" },
        {
          [asked("getTransactionDetails")]: details({ transactionStatus: "settledSuccessfully" }),
          [asked("createTransaction")]: transacted(
            { responseCode: "3", transId: "0", errors: [{ errorCode: "39", errorText: notTaken }] },
            unsuccessful,
          ),
        },
      );
      assert.deepStrictEqual(yield* failureOf(gateway.refund(transId, money(10_00, "USD", 2), "back-1")), {
        reason: "Refused",
        detail: notTaken,
      });
      const [, [, body] = []] = yield* calls;
      assert.include(written(body), `"amount":"10.00","currencyCode":"USD"`);
    }),
  );

  it.effect("pays back a settled card payment, once for a request that is repeated", () =>
    Effect.gen(function* () {
      const refundId = "60020981700";
      const { calls, gateway } = yield* play(authorizenet, settings, {
        [asked("getTransactionDetails")]: details({ transactionStatus: "settledSuccessfully" }),
        [asked("createTransaction")]: [
          transacted({ transId: refundId }),
          transacted(
            {
              responseCode: "3",
              transId: refundId,
              errors: [{ errorCode: "11", errorText: "A duplicate transaction has been submitted." }],
            },
            unsuccessful,
          ),
          transacted(
            {
              responseCode: "3",
              transId: "0",
              errors: [
                {
                  errorCode: "55",
                  errorText:
                    "The sum of credits against the referenced transaction would exceed original debit amount.",
                },
              ],
            },
            unsuccessful,
          ),
        ],
      });
      const back = money(10_00, "USD", 2);
      const refunded: Gateway.Event = { _tag: "Refunded", payment: transId, reference: refundId, amount: back };
      // The core tells refunds apart by what is left of the payment.
      const key = "019b3a5e-0000-7000-8000-000000000099:12345";
      assert.deepStrictEqual(yield* gateway.refund(transId, back, key), [refunded]);
      assert.deepStrictEqual(yield* gateway.refund(transId, back, key), [refunded]);
      assert.deepStrictEqual(yield* failureOf(gateway.refund(transId, back, key)), {
        reason: "Refused",
        detail: "The sum of credits against the referenced transaction would exceed original debit amount.",
      });
      const [, [, body] = []] = yield* calls;
      assert.strictEqual(
        written(body),
        written({
          createTransactionRequest: {
            merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
            transactionRequest: {
              transactionType: "refundTransaction",
              amount: "10.00",
              currencyCode: "USD",
              payment: { creditCard: { cardNumber: "1111", expirationDate: "XXXX" } },
              refTransId: transId,
              order: { invoiceNumber: "0-000000000099:12345" },
              transactionSettings: { setting: [{ settingName: "duplicateWindow", settingValue: "28800" }] },
            },
          },
        }),
      );
    }),
  );

  it.effect("voids a whole payment that is not settled yet, and pays back no part of it", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, settings, {
        [asked("getTransactionDetails")]: details(),
        [asked("createTransaction")]: transacted({}),
      });
      assert.deepStrictEqual(yield* gateway.refund(transId, amount, "back-1"), [
        { _tag: "Refunded", payment: transId, reference: `void-${transId}`, amount },
      ]);
      const [, [, body] = []] = yield* calls;
      assert.deepStrictEqual(body, {
        createTransactionRequest: {
          merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
          transactionRequest: { transactionType: "voidTransaction", refTransId: transId },
        },
      });
      assert.deepStrictEqual(yield* failureOf(gateway.refund(transId, money(10_00, "USD", 2), "back-2")), {
        reason: "Refused",
        detail: "Authorize.net pays back a part of a payment only once it is settled, within a day.",
      });
    }),
  );

  it.effect("leaves paying back a bank payment to the Merchant Interface", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(authorizenet, settings, {
        [asked("getTransactionDetails")]: details({
          transactionStatus: "settledSuccessfully",
          payment: { bankAccount: { routingNumber: "XXXX0882", accountNumber: "XXXX6789", echeckType: "WEB" } },
        }),
      });
      assert.deepStrictEqual(yield* failureOf(gateway.refund(transId, amount, "back-1")), {
        reason: "Refused",
        detail: "Pay back what was paid from a bank account in the Merchant Interface of Authorize.net.",
      });
    }),
  );

  it.effect("charges a payment profile, saying who started it, and tells what became of it", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, keeping, {
        [asked("createTransaction")]: [
          transacted({ profile: { customerProfileId: profileId, customerPaymentProfileId: paymentProfileId } }),
          transacted(
            { responseCode: "2", errors: [{ errorCode: "2", errorText: "This transaction has been declined." }] },
            unsuccessful,
          ),
          transacted({}),
        ],
        [asked("getTransactionDetails")]: [
          details({ profile: { customerProfileId: profileId, customerPaymentProfileId: paymentProfileId } }),
          details({ transactionStatus: "declined", settleAmount: 0 }),
          details({ order: { description: `Invoice 2026-0043 [${otherInvoiceId}]` } }),
        ],
        [asked("getCustomerProfile")]: profile(),
      });
      assert.deepStrictEqual(yield* gateway.charge(payable, card.token, "renewal"), [{ ...paid, kept: card }]);
      assert.deepStrictEqual(yield* gateway.charge(payable, card.token, "customer"), [
        { _tag: "Failed", payableId: invoiceId, reference: transId, reason: "declined" },
      ]);
      assert.deepStrictEqual(yield* failureOf(gateway.charge(payable, card.token, "unscheduled")), {
        reason: "Refused",
        detail: "Authorize.net took the charge for a repeat of another one.",
      });
      const charges = Array.filter(yield* calls, ([command]) => command === asked("createTransaction"));
      const [[, body] = [], [, byCustomer] = [], [, unscheduled] = []] = charges;
      // The guide to cards on file: stored credentials that the customer uses, or a merchant who charges them unscheduled.
      assert.include(
        written(byCustomer),
        `"transactionSettings":{"setting":[{"settingName":"duplicateWindow","settingValue":"28800"}]},` +
          `"processingOptions":{"isStoredCredentials":"true"}`,
      );
      assert.include(
        written(unscheduled),
        `"transactionSettings":{"setting":[{"settingName":"duplicateWindow","settingValue":"28800"}]},` +
          `"processingOptions":{"isSubsequentAuth":"true"}`,
      );
      assert.strictEqual(
        written(body),
        written({
          createTransactionRequest: {
            merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
            transactionRequest: {
              transactionType: "authCaptureTransaction",
              amount: "123.45",
              currencyCode: "USD",
              profile: { customerProfileId: profileId, paymentProfile: { paymentProfileId } },
              order: { invoiceNumber: "2026-0042", description: `Invoice 2026-0042 [${invoiceId}]` },
              transactionSettings: {
                setting: [
                  { settingName: "duplicateWindow", settingValue: "28800" },
                  { settingName: "recurringBilling", settingValue: "true" },
                ],
              },
            },
          },
        }),
      );
      const forged = yield* failureOf(gateway.charge(payable, Redacted.make("1/../2"), "renewal"));
      assert.strictEqual(forged.reason, "Refused");
    }),
  );

  it.effect("keeps cards and bank accounts that the customer saves on the page of their profile", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, keeping, {
        [asked("createCustomerProfile")]: answer({
          customerProfileId: profileId,
          customerPaymentProfileIdList: [],
          customerShippingAddressIdList: [],
          validationDirectResponseList: [],
        }),
        [asked("getHostedProfilePage")]: answer({ token }),
        [asked("getCustomerProfile")]: [
          profile(customerId, [visa, checking]),
          profile("019b3a5e-0000-7000-8000-000000000008"),
        ],
      });
      const asking: Gateway.Keeping = {
        customer: holder,
        onPage: true,
        currency: amount.currency.code,
        description: "Payment method for Example Hosting",
        returnUrl: new URL("https://my.example.com/api/payment-methods/customer/1/return/authorizenet"),
        cancelUrl: new URL("https://my.example.com/account/payment-methods"),
        notifyUrl: payable.notifyUrl,
      };
      assert.deepStrictEqual(yield* gateway.keep(asking), {
        _tag: "Posted",
        url: new URL("https://accept.authorize.net/customer/addPayment"),
        fields: { token },
        held: profileId,
      });
      const [, [, page] = []] = yield* calls;
      assert.deepStrictEqual(page, {
        getHostedProfilePageRequest: {
          merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
          customerProfileId: profileId,
          hostedProfileSettings: {
            setting: [
              {
                settingName: "hostedProfileReturnUrl",
                settingValue: "https://my.example.com/api/payment-methods/customer/1/return/authorizenet",
              },
            ],
          },
        },
      });
      assert.deepStrictEqual(yield* gateway.kept(holder, {}, profileId), [
        { _tag: "Kept", customerId, kept: card },
        {
          _tag: "Kept",
          customerId,
          kept: { token: Redacted.make(`${profileId}/35936990`), label: "First Bank •••• 6789", expires: null },
        },
      ]);
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, profileId)), {
        reason: "Refused",
        detail: "The profile is someone else's.",
      });
      assert.deepStrictEqual(yield* failureOf(gateway.kept(holder, {}, null)), {
        reason: "Refused",
        detail: "Nothing was begun at Authorize.net on this visit.",
      });
    }),
  );

  it.effect("tells what became of payment profiles, as Authorize.net knows them now", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, keeping, {
        [asked("getCustomerProfile")]: [profile(), profile(), notThere, notThere],
      });
      const kept: Gateway.Event = { _tag: "Kept", customerId, kept: card };
      assert.deepStrictEqual(yield* gateway.notified(paymentProfileTold("created")), [kept]);
      assert.deepStrictEqual(yield* gateway.notified(paymentProfileTold("updated")), [{ _tag: "Renewed", kept: card }]);
      assert.deepStrictEqual(yield* gateway.notified(paymentProfileTold("deleted")), [
        { _tag: "Lapsed", token: card.token },
      ]);
      // All of a profile goes at once, and only one notification tells it.
      const gone = told("net.authorize.customer.deleted", {
        paymentProfiles: [{ id: paymentProfileId, customerType: "individual" }],
        merchantCustomerId: "cust457",
        description: customerId,
        entityName: "customerProfile",
        id: profileId,
      });
      assert.deepStrictEqual(yield* gateway.notified(gone), [{ _tag: "Lapsed", token: card.token }]);
      assert.deepStrictEqual(yield* requestsOf(calls), Array.replicate(asked("getCustomerProfile"), 4));
    }),
  );

  it.effect("forgets a payment profile", () =>
    Effect.gen(function* () {
      const { calls, gateway } = yield* play(authorizenet, keeping, {
        [asked("deleteCustomerPaymentProfile")]: [answer({}), notThere],
      });
      yield* gateway.forget(card.token);
      yield* gateway.forget(card.token);
      const [[, body] = []] = yield* calls;
      assert.deepStrictEqual(body, {
        deleteCustomerPaymentProfileRequest: {
          merchantAuthentication: { name: "5KP3u95bQpv", transactionKey: "346HZ32z3fP4hTG2" },
          customerProfileId: profileId,
          customerPaymentProfileId: paymentProfileId,
        },
      });
    }),
  );

  it.effect("keeps nothing without the setting", () =>
    Effect.gen(function* () {
      const { offered } = yield* play(authorizenet, settings, {});
      assert.isUndefined(offered.keep);
      assert.isUndefined(offered.charge);
    }),
  );

  it.effect("says when it does not accept the login", () =>
    Effect.gen(function* () {
      const { gateway } = yield* play(authorizenet, settings, {
        [asked("authenticateTest")]: [
          answer({}),
          error("E00007", "User authentication failed due to invalid authentication values."),
        ],
      });
      yield* gateway.trial;
      assert.deepStrictEqual(yield* failureOf(gateway.trial), {
        reason: "Refused",
        detail: "Authorize.net does not accept the API login ID and transaction key.",
      });
    }),
  );
});
