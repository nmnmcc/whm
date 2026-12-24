/**
 * Payments through Authorize.net. Customers pay on its page, and keep cards
 * and bank accounts on another one, in a profile of theirs there. The browser
 * asks for each with a form that it posts, which wsctl hands it. Renewals are
 * charged from a payment profile of that customer profile.
 *
 * Its API takes JSON that it turns into XML, so the members of a request are
 * in the order of its reference. It answers most failures with success, and
 * tells them in what it answers.
 *
 * A notification only names what has changed, which is then asked of
 * Authorize.net. wsctl does not need the key that signs them, and one that
 * someone else sends tells nothing that Authorize.net does not say itself.
 *
 * An account takes one currency, which is the only one that wsctl offers it.
 * Authorize.net notifies neither chargebacks nor bank payments that come
 * back. One that is found returned when it is asked about, as a notification
 * that comes late may find it, is a dispute that is lost at once.
 */
import { Domain, Failure, Gateway, Http, Money, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Record, Redacted, Schema, String } from "effect";
import { HttpClientRequest } from "effect/http";

const Settings = Schema.Struct({
  apiLoginId: Setting.Line,
  /** Authorize.net takes one currency for each account, one of these. Most of its accounts take US dollars. */
  currency: Setting.Choice(["USD", "AUD", "CAD", "CHF", "DKK", "EUR", "GBP", "NOK", "NZD", "PLN", "SEK", "ZAR"]),
  sandbox: Setting.Flag,
  keepMethods: Setting.Flag,
  transactionKey: Setting.Secret,
});
type Settings = typeof Settings.Type;

const placesOf = ({ sandbox }: Settings) =>
  sandbox
    ? { api: "https://apitest.authorize.net/xml/v1/request.api", pages: "https://test.authorize.net" }
    : { api: "https://api.authorize.net/xml/v1/request.api", pages: "https://accept.authorize.net" };

/** Authorize.net writes amounts as decimal numbers, with two decimals in all of its currencies. */
const decimalOf = (money: Money.Money) => Money.toDecimal(money, 2);

/** The names of Authorize.net for transactions and profiles, which are numbers. */
const Id = Schema.String.check(Schema.isPattern(/^\d{1,20}$/));

/** Some numbers come as numbers of JSON in some places, and as strings in others. */
const Written = Schema.Union([Schema.String, Schema.Finite]);

const Message = Schema.Struct({ code: Schema.String, text: Schema.String });

const Outcome = Schema.Struct({
  messages: Schema.Struct({
    resultCode: Schema.String,
    message: Schema.Union([Schema.Array(Message), Message]),
  }),
});

const Token = Schema.Struct({ token: Schema.String });

const Created = Schema.Struct({ customerProfileId: Id });

const Means = Schema.Struct({
  creditCard: Schema.optionalKey(
    Schema.Struct({
      cardNumber: Schema.String,
      expirationDate: Schema.optionalKey(Schema.String),
      cardType: Schema.optionalKey(Schema.String),
    }),
  ),
  bankAccount: Schema.optionalKey(
    Schema.Struct({ accountNumber: Schema.String, bankName: Schema.optionalKey(Schema.String) }),
  ),
});

const PaymentProfile = Schema.Struct({ customerPaymentProfileId: Id, payment: Means });

const Profile = Schema.Struct({
  profile: Schema.Struct({
    customerProfileId: Id,
    description: Schema.optionalKey(Schema.String),
    paymentProfiles: Schema.optionalKey(Schema.Array(PaymentProfile)),
  }),
});
type Profile = (typeof Profile.Type)["profile"];

const Transaction = Schema.Struct({
  transId: Id,
  refTransId: Schema.optionalKey(Schema.String),
  transactionType: Schema.String,
  transactionStatus: Schema.String,
  authAmount: Written,
  settleAmount: Written,
  order: Schema.optionalKey(Schema.Struct({ description: Schema.optionalKey(Schema.String) })),
  payment: Schema.optionalKey(Means),
  profile: Schema.optionalKey(Schema.Struct({ customerProfileId: Id, customerPaymentProfileId: Id })),
});
type Transaction = typeof Transaction.Type;

const Details = Schema.Struct({ transaction: Transaction });

const Transacted = Schema.Struct({
  transactionResponse: Schema.optionalKey(
    Schema.Struct({
      responseCode: Schema.optionalKey(Schema.String),
      transId: Schema.optionalKey(Schema.String),
      errors: Schema.optionalKey(Schema.Array(Schema.Struct({ errorCode: Schema.String, errorText: Schema.String }))),
    }),
  ),
});

const Notice = Schema.Struct({
  eventType: Schema.String,
  payload: Schema.Struct({
    id: Written,
    customerProfileId: Schema.optionalKey(Written),
    paymentProfiles: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Written }))),
  }),
});

const Json = Schema.fromJsonString(Schema.Unknown);

/**
 * The reference shows the details of a transaction wrapped in an object that
 * is named after the answer, and every other answer without one. Both are read.
 */
const Wrapped = Schema.Struct({ getTransactionDetailsResponse: Schema.Unknown });

const unwrapped = (said: unknown) =>
  Option.match(Schema.decodeUnknownOption(Wrapped)(said), {
    onNone: () => said,
    onSome: ({ getTransactionDetailsResponse: inner }) => inner,
  });

/** A record that is not there, such as a transaction or a profile of another account. */
const missing = "E00040";

/** How long Authorize.net takes a request that comes again for a repeat, which it does not carry out twice. */
const repeats = { settingName: "duplicateWindow", settingValue: "28800" };

/**
 * The payable is named in the description of the order, which is the only
 * field that Authorize.net gives back and that is long enough for it.
 */
const descriptionOf = ({ description, payableId }: Gateway.Payable) =>
  `${String.slice(0, 200)(description)} [${payableId}]`;

const payableOf = ({ order }: Transaction) =>
  Gateway.payableIn(
    Option.getOrUndefined(
      Option.flatMapNullishOr(String.match(/\[([\da-f-]{36})\]$/)(order?.description ?? ""), (found) => found[1]),
    ),
  );

/** The fields of an order. Its number is shown on the page of Authorize.net, and has at most 20 characters. */
const orderOf = (payable: Gateway.Payable) => ({
  ...(payable.number.length <= 20 ? { invoiceNumber: payable.number } : {}),
  description: descriptionOf(payable),
});

/** A payment profile and the customer profile that it is in, which is what charging it needs. */
const tokenOf = (profile: string, payment: string) => Redacted.make(`${profile}/${payment}`);

const lastOf = (number: string) => String.slice(-4)(number);

/** How the holder knows a payment profile. Only a card ends, which Authorize.net tells if it is asked to. */
const keptOf = (
  profile: string,
  { customerPaymentProfileId: id, payment }: typeof PaymentProfile.Type,
): Gateway.Kept => {
  const { bankAccount: bank, creditCard: card } = payment;
  if (card !== undefined) {
    return {
      token: tokenOf(profile, id),
      label: String.trim(`${card.cardType ?? ""} •••• ${lastOf(card.cardNumber)}`),
      expires: Option.getOrNull(Schema.decodeOption(Gateway.Month)(card.expirationDate ?? "")),
    };
  }
  return {
    token: tokenOf(profile, id),
    label: String.trim(`${bank?.bankName ?? ""} •••• ${lastOf(bank?.accountNumber ?? "")}`),
    expires: null,
  };
};

/**
 * What a charge of a payment profile says of who started it, as the guide to
 * cards on file has it: the customer with what the merchant stored, a
 * recurring payment, or one that the merchant starts otherwise.
 */
const storedAs = {
  customer: { transactionSettings: { setting: [repeats] }, processingOptions: { isStoredCredentials: "true" } },
  renewal: { transactionSettings: { setting: [repeats, { settingName: "recurringBilling", settingValue: "true" }] } },
  unscheduled: { transactionSettings: { setting: [repeats] }, processingOptions: { isSubsequentAuth: "true" } },
} satisfies Record<Gateway.Started, object>;

/** Statuses of a payment whose money is coming or has come. One that could not be voided is still there. */
const collected = ["capturedPendingSettlement", "settledSuccessfully", "couldNotVoid"];

/** Statuses of a payment that someone still looks at, or that waits to be taken. */
const underway = [
  "FDSPendingReview",
  "FDSAuthorizedPendingReview",
  "underReview",
  "approvedReview",
  "authorizedPendingCapture",
];

/** Statuses of a refund that Authorize.net has taken. */
const refunded = ["refundPendingSettlement", "refundSettledSuccessfully"];

/** Reads what Authorize.net answered. */
const understood = <S extends Schema.Constraint>(schema: S, said: unknown) =>
  Schema.decodeUnknownEffect(schema)(said).pipe(
    Effect.mapError(
      () => new Failure.ModuleError({ reason: "Unreachable", detail: "Authorize.net answered something unexpected." }),
    ),
  );

/** Why Authorize.net did not do it. Only a failure of its own may pass. */
const refusal = ({ code, text }: { readonly code: string; readonly text: string }) => {
  if (code === "E00007") return Failure.refused("Authorize.net does not accept the API login ID and transaction key.");
  return code === "E00001" ? Failure.unreachable(text) : Failure.refused(text);
};

/** The payment profile of a token, as Authorize.net knows it now. */
const paymentProfileIn = (profile: Profile, id: string) =>
  Array.findFirst(profile.paymentProfiles ?? [], ({ customerPaymentProfileId }) => customerPaymentProfileId === id);

/** The customer whose profile it is, which wsctl names in its description. */
const holderIn = (profile: Profile) => Schema.decodeOption(Gateway.CustomerId)(profile.description ?? "");

/** Settings of a page of Authorize.net, whose values are JSON in a string. */
const settingsOf = (values: Readonly<Record<string, unknown>>) =>
  Effect.forEach(Record.toEntries(values), ([settingName, value]) =>
    Effect.map(Effect.orDie(Schema.encodeEffect(Json)(value)), (settingValue) => ({ settingName, settingValue })),
  );

export const authorizenet = Gateway.make({
  settings: Settings,
  means: "card",
  notifications: {
    events: [
      "net.authorize.payment.authcapture.created",
      "net.authorize.payment.refund.created",
      "net.authorize.payment.void.created",
      "net.authorize.payment.fraud.held",
      "net.authorize.payment.fraud.approved",
      "net.authorize.payment.fraud.declined",
      "net.authorize.customer.deleted",
      "net.authorize.customer.paymentProfile.created",
      "net.authorize.customer.paymentProfile.updated",
      "net.authorize.customer.paymentProfile.deleted",
    ],
    before: "sandbox",
  },
  open: Effect.fnUntraced(function* (settings) {
    const { verifying: client } = yield* Http.Http;
    const { api, pages } = placesOf(settings);
    const { apiLoginId, keepMethods, transactionKey } = settings;
    const currency = Domain.CurrencyCode.make(settings.currency);

    /** An amount that Authorize.net wrote, which is in the currency of the account, as it names none. */
    const moneyOf = (value: string | number) => Money.fromDecimal(`${value}`, currency, 2, "Authorize.net");

    /**
     * Sends a request, and answers what it says along with whether it
     * succeeded. Authorize.net puts a mark of the byte order in front of it.
     */
    const ask = Effect.fn("AuthorizeNet.ask")(function* (request: string, body: object) {
      const authentication = { name: apiLoginId, transactionKey: Redacted.value(transactionKey) };
      const answer = yield* Http.exchange(
        client,
        HttpClientRequest.post(api).pipe(
          HttpClientRequest.acceptJson,
          HttpClientRequest.bodyJsonUnsafe({ [request]: { merchantAuthentication: authentication, ...body } }),
        ),
      );
      if (!Http.isSuccess(answer))
        return yield* Gateway.failure(answer.status, `Authorize.net answered ${answer.status}.`);
      const said = yield* Schema.decodeEffect(Json)(String.replace(/^\uFEFF/, "")(answer.text)).pipe(
        Effect.map(unwrapped),
        Effect.mapError(
          () => new Failure.ModuleError({ reason: "Unreachable", detail: "Authorize.net answered no JSON." }),
        ),
      );
      const { messages } = yield* understood(Outcome, said);
      const [first] = Array.ensure(messages.message);
      return { said, isOk: messages.resultCode === "Ok", code: first?.code ?? "", text: first?.text ?? "" };
    });

    /** What a request answers, or nothing if what it asks about is not there. */
    const find = Effect.fnUntraced(function* <S extends Schema.Constraint>(schema: S, request: string, body: object) {
      const result = yield* ask(request, body);
      if (result.isOk) return Option.some(yield* understood(schema, result.said));
      return result.code === missing ? Option.none() : yield* refusal(result);
    });

    const done = Effect.fnUntraced(function* <S extends Schema.Constraint>(schema: S, request: string, body: object) {
      const result = yield* ask(request, body);
      return result.isOk ? yield* understood(schema, result.said) : yield* refusal(result);
    });

    const detailsOf = (transId: string) =>
      Effect.map(
        find(Details, "getTransactionDetailsRequest", { transId }),
        Option.map(({ transaction }) => transaction),
      );

    const profileOf = (customerProfileId: string) =>
      Effect.map(
        find(Profile, "getCustomerProfileRequest", { customerProfileId, unmaskExpirationDate: "true" }),
        Option.map(({ profile }) => profile),
      );

    /**
     * The profile of a customer, made the first time. Authorize.net refuses a
     * second one with the same description and address, and names the first.
     */
    const profileFor = Effect.fn("AuthorizeNet.profileFor")(function* (customer: Gateway.Holder) {
      const result = yield* ask("createCustomerProfileRequest", {
        profile: { description: customer.id, email: customer.email },
      });
      if (result.isOk) return (yield* understood(Created, result.said)).customerProfileId;
      const first = Option.flatMapNullishOr(String.match(/\d+/)(result.text), ([id]) => id);
      if (result.code !== "E00039" || Option.isNone(first)) return yield* refusal(result);
      const found = yield* profileOf(first.value);
      return Option.isSome(found) && Option.contains(holderIn(found.value), customer.id)
        ? found.value.customerProfileId
        : yield* Failure.refused("Authorize.net named the profile of someone else.");
    });

    /** What a payment profile of a profile is, if it is still there. */
    const keptIn = Effect.fnUntraced(function* (profile: string, payment: string) {
      const found = yield* profileOf(profile);
      return Option.flatMap(found, (one) =>
        Option.map(paymentProfileIn(one, payment), (kept) => ({ holder: holderIn(one), kept: keptOf(profile, kept) })),
      );
    });

    /** What has become of a transaction for a payable of wsctl, and of the money in it. */
    const outcomeOf = Effect.fn("AuthorizeNet.outcomeOf")(function* (transaction: Transaction) {
      const { transId: reference, transactionStatus: status } = transaction;
      if (transaction.transactionType === "refundTransaction") {
        const original = transaction.refTransId ?? "";
        if (!Array.contains(refunded, status) || !Schema.is(Id)(original)) return [];
        const paid = yield* detailsOf(original);
        if (Option.isNone(paid) || Option.isNone(payableOf(paid.value))) return [];
        const amount = yield* moneyOf(transaction.authAmount);
        return [{ _tag: "Refunded", payment: original, reference, amount } satisfies Gateway.Event];
      }
      const payableId = payableOf(transaction);
      if (Option.isNone(payableId)) return [];
      const own = { payableId: payableId.value, reference };
      if (Array.contains(underway, status)) return [{ _tag: "Pending", ...own } satisfies Gateway.Event];
      const settled = yield* moneyOf(transaction.settleAmount);
      const kept =
        keepMethods && transaction.profile !== undefined
          ? Option.getOrNull(
              Option.map(
                yield* keptIn(transaction.profile.customerProfileId, transaction.profile.customerPaymentProfileId),
                ({ kept: one }) => one,
              ),
            )
          : null;
      if (Array.contains(collected, status))
        return [{ _tag: "Paid", ...own, amount: settled, fee: null, kept } satisfies Gateway.Event];
      if (status === "voided") {
        // Nothing was settled. What was taken is paid back at once, even if the books never had it.
        const amount = yield* moneyOf(transaction.authAmount);
        return [
          { _tag: "Paid", ...own, amount, fee: null, kept: null },
          { _tag: "Refunded", payment: reference, reference: `void-${reference}`, amount },
        ] satisfies ReadonlyArray<Gateway.Event>;
      }
      if (status === "returnedItem") {
        return [
          { _tag: "Paid", ...own, amount: settled, fee: null, kept: null },
          {
            _tag: "Disputed",
            payment: reference,
            reference: `return-${reference}`,
            amount: settled,
            reason: status,
            state: "lost",
            dueBy: null,
            fee: null,
            takesBack: true,
          },
        ] satisfies ReadonlyArray<Gateway.Event>;
      }
      return [{ _tag: "Failed", ...own, reason: status } satisfies Gateway.Event];
    });

    /**
     * Makes a transaction, and tells what has become of it: approved, held
     * for review, or why not. A transaction that Authorize.net takes for a
     * repeat names the first one.
     */
    const transact = Effect.fn("AuthorizeNet.transact")(function* (transactionRequest: object) {
      const result = yield* ask("createTransactionRequest", { transactionRequest });
      const { transactionResponse: response } = yield* understood(Transacted, result.said);
      const transId = response?.transId ?? "";
      const [error] = response?.errors ?? [];
      if (!Schema.is(Id)(transId) || transId === "0")
        return yield* error === undefined ? refusal(result) : Failure.refused(error.errorText);
      const isRepeat = error?.errorCode === "11";
      return {
        transId,
        isDone: response?.responseCode === "1" || isRepeat,
        isHeld: response?.responseCode === "4",
        error,
      };
    });

    /** Pays back, or says why Authorize.net would not. One that it looks at first is told by notification. */
    const payBack = Effect.fnUntraced(function* (transactionRequest: object, payment: string, money: Money.Money) {
      const { error, isDone, isHeld, transId } = yield* transact(transactionRequest);
      if (isDone) return [{ _tag: "Refunded", payment, reference: transId, amount: money } satisfies Gateway.Event];
      return isHeld ? [] : yield* Failure.refused(error?.errorText ?? "Authorize.net declined it.");
    });

    const keeps = keepMethods
      ? {
          charge: Effect.fn("AuthorizeNet.charge")(function* (
            payable: Gateway.Payable,
            token: Redacted.Redacted,
            started: Gateway.Started,
          ) {
            const [profile, payment = ""] = String.split(Redacted.value(token), "/");
            const customerProfileId = yield* Gateway.named(Id, profile);
            const paymentProfileId = yield* Gateway.named(Id, payment);
            const { transId } = yield* transact({
              transactionType: "authCaptureTransaction",
              amount: yield* decimalOf(payable.amount),
              currencyCode: payable.amount.currency.code,
              profile: { customerProfileId, paymentProfile: { paymentProfileId } },
              order: orderOf(payable),
              ...storedAs[started],
            });
            const transaction = yield* detailsOf(transId);
            if (Option.isNone(transaction))
              return yield* Failure.unreachable("Authorize.net does not know its own payment.");
            if (!Option.contains(payableOf(transaction.value), payable.payableId))
              return yield* Failure.refused("Authorize.net took the charge for a repeat of another one.");
            return yield* outcomeOf(transaction.value);
          }),

          forget: Effect.fn("AuthorizeNet.forget")(function* (token: Redacted.Redacted) {
            const [profile, payment = ""] = String.split(Redacted.value(token), "/");
            yield* find(Schema.Struct({}), "deleteCustomerPaymentProfileRequest", {
              customerProfileId: yield* Gateway.named(Id, profile),
              customerPaymentProfileId: yield* Gateway.named(Id, payment),
            });
          }),

          keep: Effect.fn("AuthorizeNet.keep")(function* ({ customer, returnUrl }: Gateway.Keeping) {
            const customerProfileId = yield* profileFor(customer);
            const { token } = yield* done(Token, "getHostedProfilePageRequest", {
              customerProfileId,
              hostedProfileSettings: {
                setting: [{ settingName: "hostedProfileReturnUrl", settingValue: returnUrl.href }],
              },
            });
            return {
              _tag: "Posted",
              url: new URL(`${pages}/customer/addPayment`),
              fields: { token },
              held: customerProfileId,
            } as const;
          }),

          kept: Effect.fn("AuthorizeNet.kept")(function* (
            customer: Gateway.Holder,
            _parameters: unknown,
            held: string | null,
          ) {
            if (held === null) return yield* Failure.refused("Nothing was begun at Authorize.net on this visit.");
            const profile = yield* profileOf(yield* Gateway.named(Id, held));
            if (Option.isNone(profile) || !Option.contains(holderIn(profile.value), customer.id))
              return yield* Failure.refused("The profile is someone else's.");
            const { customerProfileId: id, paymentProfiles = [] } = profile.value;
            return Array.map(
              paymentProfiles,
              (one) => ({ _tag: "Kept", customerId: customer.id, kept: keptOf(id, one) }) satisfies Gateway.Event,
            );
          }),
        }
      : {};

    /** What a notification about a payment profile tells, as Authorize.net knows it now. */
    const changedProfile = Effect.fnUntraced(function* (eventType: string, profile: string, payment: string) {
      if (!Schema.is(Id)(profile) || !Schema.is(Id)(payment)) return [];
      const now = yield* keptIn(profile, payment);
      if (Option.isNone(now)) return [{ _tag: "Lapsed", token: tokenOf(profile, payment) } satisfies Gateway.Event];
      const { holder, kept } = now.value;
      if (eventType === "net.authorize.customer.paymentProfile.updated")
        return [{ _tag: "Renewed", kept } satisfies Gateway.Event];
      if (eventType !== "net.authorize.customer.paymentProfile.created" || Option.isNone(holder) || !keepMethods)
        return [];
      return [{ _tag: "Kept", customerId: holder.value, kept } satisfies Gateway.Event];
    });

    return {
      currencies: [currency],
      isTest: settings.sandbox,

      trial: Effect.asVoid(done(Schema.Struct({}), "authenticateTestRequest", {})).pipe(
        Effect.withSpan("AuthorizeNet.trial"),
      ),

      checkout: Effect.fn("AuthorizeNet.checkout")(function* (payable) {
        const { cancelUrl, holder, payer, returnUrl } = payable;
        const amount = yield* decimalOf(payable.amount);
        // With a profile, the page offers to save what the customer pays with, which renewals are charged from then.
        const profile =
          keepMethods && holder !== null ? { profile: { customerProfileId: yield* profileFor(holder) } } : {};
        const { token } = yield* done(Token, "getHostedPaymentPageRequest", {
          transactionRequest: {
            transactionType: "authCaptureTransaction",
            amount,
            currencyCode: payable.amount.currency.code,
            ...profile,
            order: orderOf(payable),
            customer: { email: payer.email },
          },
          hostedPaymentSettings: {
            setting: yield* settingsOf({
              hostedPaymentReturnOptions: { showReceipt: true, url: returnUrl.href, cancelUrl: cancelUrl.href },
            }),
          },
        });
        return { _tag: "Posted", url: new URL(`${pages}/payment/payment`), fields: { token } } as const;
      }),

      notified: Effect.fn("AuthorizeNet.notified")(function* (notification) {
        const { eventType, payload } = yield* Gateway.notice(Notice)(notification);
        const id = `${payload.id}`;
        if (String.startsWith("net.authorize.payment.")(eventType)) {
          if (!Schema.is(Id)(id)) return [];
          const transaction = yield* detailsOf(id);
          return Option.isSome(transaction) ? yield* outcomeOf(transaction.value) : [];
        }
        if (String.startsWith("net.authorize.customer.paymentProfile.")(eventType))
          return yield* changedProfile(eventType, `${payload.customerProfileId ?? ""}`, id);
        // All of a profile goes with it, but only if it is gone.
        if (eventType === "net.authorize.customer.deleted" && Schema.is(Id)(id)) {
          if (Option.isSome(yield* profileOf(id))) return [];
          return Array.map(
            payload.paymentProfiles ?? [],
            ({ id: one }) => ({ _tag: "Lapsed", token: tokenOf(id, `${one}`) }) satisfies Gateway.Event,
          );
        }
        return [];
      }),

      refund: Effect.fn("AuthorizeNet.refund")(function* (reference, money, key) {
        const id = yield* Gateway.named(Id, reference);
        const found = yield* detailsOf(id);
        if (Option.isNone(found)) return yield* Failure.refused("Authorize.net knows no such payment.");
        const { payment, settleAmount, transactionStatus: status } = found.value;
        const card = payment?.creditCard;
        if (card === undefined)
          return yield* Failure.refused(
            "Pay back what was paid from a bank account in the Merchant Interface of Authorize.net.",
          );
        const amount = yield* decimalOf(money);
        if (status === "capturedPendingSettlement") {
          // Until it is settled, which is within a day, a payment can only be voided as a whole.
          if (amount !== (yield* decimalOf(yield* moneyOf(settleAmount))))
            return yield* Failure.refused(
              "Authorize.net pays back a part of a payment only once it is settled, within a day.",
            );
          const voided = yield* payBack({ transactionType: "voidTransaction", refTransId: id }, id, money);
          return Array.map(voided, (event) => ({ ...event, reference: `void-${id}` }));
        }
        if (status !== "settledSuccessfully")
          return yield* Failure.refused(`The payment is ${status} at Authorize.net.`);
        return yield* payBack(
          {
            transactionType: "refundTransaction",
            amount,
            // That of the payment, which Authorize.net refuses if the account takes another one by now.
            currencyCode: money.currency.code,
            payment: { creditCard: { cardNumber: lastOf(card.cardNumber), expirationDate: "XXXX" } },
            refTransId: id,
            // A refund that is asked for again carries the same number, which makes it a repeat.
            order: { invoiceNumber: String.slice(-20)(key) },
            transactionSettings: { setting: [repeats] },
          },
          id,
          money,
        );
      }),

      ...keeps,
    } satisfies Gateway.Gateway;
  }),
});
