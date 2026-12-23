/**
 * A form of a payment provider on the page, into which people type what only
 * the provider may know, such as the number of a card. It is the provider's
 * own: what is typed into it goes to the provider and never to wsctl. Once it
 * is done, the provider sends the browser to wsctl, which asks the provider
 * what came of it.
 */
import type { Appearance, StripeElements, StripeError } from "@stripe/stripe-js";
import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Element } from "#domain/Payments";

import { Button } from "./Button.ts";
import { loadScript } from "./Script.ts";
import { Words } from "./Words.ts";

/** What the form tells the page. */
const Report = Schema.TaggedUnion({
  Ready: {},
  /** What the provider says went wrong, in the language of the form. */
  Refused: { message: Schema.String },
  /** The provider could not be reached. */
  Unavailable: {},
});
type Report = typeof Report.Type;

const ready: Report = { _tag: "Ready" };
const unavailable: Report = { _tag: "Unavailable" };
const refused = ({ message }: StripeError): Report => ({ _tag: "Refused", message: message ?? "" });

/**
 * The form in the colours and the font of the page. Stripe takes colours as
 * values, so each token is drawn once to read what it is.
 */
const appearanceOf = (node: HTMLElement): Appearance => {
  const probe = node.ownerDocument.createElement("span");
  node.append(probe);
  const drawn = (color: string) => {
    probe.style.color = color;
    return getComputedStyle(probe).color;
  };
  const white = "rgb(255, 255, 255)";
  const isDark = drawn(`light-dark(rgb(0, 0, 0), ${white})`) === white;
  const variables = {
    colorPrimary: drawn("var(--main)"),
    colorBackground: drawn("var(--paper)"),
    colorText: drawn("var(--ink)"),
    colorDanger: drawn("var(--bad-strong)"),
    fontFamily: getComputedStyle(node).fontFamily,
  };
  probe.remove();
  return { theme: isDark ? "night" : "stripe", variables };
};

/**
 * Stripe's script is loaded from Stripe, as only that one may see what is typed. The address has the version for which
 * the types of `@stripe/stripe-js` are made, and changes with them.
 */
export const stripeScript = "https://js.stripe.com/endive/stripe.js";

/** Stripe's form, which confirms each time that the page asks for it once more. */
const StripeForm = Mount.makeStream(
  "StripeForm",
  { args: { ...Element.cases.Stripe.fields, tries: Schema.Int } },
  (node: HTMLDivElement, first, changes) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const { clientSecret, intent, locale, publishableKey, returnUrl } = first;
        // Another form may have loaded it before.
        if (window.Stripe === undefined) yield* loadScript(stripeScript);
        const stripe = window.Stripe?.(publishableKey, { locale });
        if (stripe === undefined) return Stream.make(unavailable);
        const elements: StripeElements = stripe.elements({ clientSecret, appearance: appearanceOf(node) });
        const form = elements.create("payment");
        yield* Effect.acquireRelease(
          Effect.sync(() => form.mount(node)),
          () => Effect.sync(() => form.destroy()),
        );
        const loaded = Stream.callback<Report>((queue) =>
          Effect.sync(() => {
            form.on("ready", () => Queue.offerUnsafe(queue, ready));
            form.on("loaderror", ({ error }) => Queue.offerUnsafe(queue, refused(error)));
          }),
        );
        const confirmParams = { return_url: returnUrl };
        // It only comes back if something went wrong. Otherwise Stripe has sent the browser on.
        const confirmed = changes.pipe(
          Stream.map(({ tries }) => tries),
          Stream.changes,
          Stream.filter((tries) => tries !== first.tries),
          Stream.mapEffect(() =>
            Effect.tryPromise({
              try: () =>
                intent === "payment"
                  ? stripe.confirmPayment({ elements, confirmParams })
                  : stripe.confirmSetup({ elements, confirmParams }),
              catch: () => unavailable,
            }).pipe(
              Effect.map(({ error }) => refused(error)),
              Effect.orElseSucceed(() => unavailable),
            ),
          ),
        );
        return Stream.merge(loaded, confirmed);
      }).pipe(Effect.orElseSucceed(() => Stream.make(unavailable))),
    ),
);

const State = Schema.Literals(["loading", "ready", "confirming"]);

const Message = UiSchema.TaggedEnum({ Reported: { report: Report }, Pressed: {} });

/** The form of the provider, and the button that sends it, which says what it does. */
export const ProviderForm = Html.component({
  name: "ProviderForm",
  props: Schema.Struct({ element: Element, label: Schema.String }),
  model: Schema.Struct({ state: State, tries: Schema.Int, problem: Schema.NullOr(Report) }),
  message: Message,
  reads: { words: Words },
}).make({
  init: () => ({ state: "loading", tries: 0, problem: null }),
  update: {
    Reported: ($, { report }) =>
      report._tag === "Ready" ? { ...$.model, state: "ready" } : { ...$.model, state: "ready", problem: report },
    Pressed: ($) =>
      $.model.state === "ready" ? { state: "confirming", tries: $.model.tries + 1, problem: null } : $.model,
  },
  view: (h, { problem, state, tries }) => {
    const { words } = h.reads;
    const { element, label } = h.props;
    const unreachable = words.messages.common.providerUnavailable;
    return h.div.class("stack").children(
      h.div
        .class("element")
        .attr("aria-busy", state === "loading" ? "true" : undefined)
        .onMount(StripeForm({ ...element, tries }).pipe(Mount.map((report) => Message.Reported({ report })))),
      problem !== null &&
        h.p
          .class("element-problem")
          .attr("role", "alert")
          .children(problem._tag === "Refused" && problem.message !== "" ? problem.message : unreachable),
      h.div.class("row").children(
        Button(h, {
          label,
          look: "main",
          isBusy: state !== "ready",
          onPress: Message.Pressed(),
        }).attr("aria-busy", state === "confirming" ? "true" : undefined),
      ),
    );
  },
});
