/** Leads from an empty installation to the first customer. What is there says by itself which steps are done. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Meter } from "#components/Control";
import { Front } from "#components/Front";
import type { IconName } from "#components/Icon";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { isRequired, RequiredStep, type Step, type StepState, stepsLeft } from "#domain/Health";
import { MailAccountId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { connectionsOf } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { NewProduct } from "../catalog/NewProduct.ts";
import { GetFirstSteps } from "./Counts.ts";
import { CompanyStep, MailStep, PaymentStep } from "./StepForms.ts";

interface Place {
  readonly icon: IconName;
  /** The page that has what comes of the step. Whoever may not open it has nothing to do in the step either. */
  readonly tag: StaffRoute["_tag"];
  /** Where the step is done, or, once it is, where there is what came of it. */
  readonly href: (isDone: boolean) => string;
}

/** What is asked for in a step, in front of the list of them. */
const here = (step: RequiredStep) => () => StaffRoute.FirstSteps.href({ search: { step } });

const places: Readonly<Record<Step, Place>> = {
  company: { icon: "domain", tag: "Settings", href: here("company") },
  security: { icon: "shield", tag: "Security", href: () => StaffRoute.Security.href() },
  mail: { icon: "send", tag: "Connections", href: here("mail") },
  taxes: {
    icon: "percent",
    tag: "Settings",
    href: () => StaffRoute.Settings.href({ params: { section: "taxes" } }),
  },
  currencies: {
    icon: "currency",
    tag: "Currencies",
    href: (isDone) => StaffRoute.Currencies.href(isDone ? {} : { search: { edit: "new" } }),
  },
  payment: { icon: "payment", tag: "Connections", href: here("payment") },
  server: {
    icon: "server",
    tag: "Servers",
    href: (isDone) => (isDone ? StaffRoute.Servers : StaffRoute.NewServer).href(),
  },
  product: {
    icon: "coupon",
    tag: "Products",
    href: (isDone) => (isDone ? StaffRoute.Products.href() : here("product")()),
  },
  registrar: {
    icon: "domain",
    tag: "Connections",
    href: (isDone) =>
      isDone ? connectionsOf("registrar") : StaffRoute.NewConnection.href({ search: { kind: "registrar" } }),
  },
  extensions: { icon: "domain", tag: "Extensions", href: () => StaffRoute.Extensions.href() },
  colleagues: {
    icon: "team",
    tag: "Admins",
    href: (isDone) => StaffRoute.Admins.href(isDone ? {} : { search: { form: "invite" } }),
  },
  order: {
    icon: "order",
    tag: "Orders",
    href: (isDone) => (isDone ? StaffRoute.Orders : CustomerRoute.Store).href(),
  },
};

/** Whoever may open a page. */
interface Seeing {
  readonly sees: (tag: StaffRoute["_tag"]) => boolean;
}

/** Whether they may open the page at an address of ours. Those of customers are open to all. */
const isOpenTo = (visit: Seeing, address: string) =>
  Option.match(StaffRoute.parse(address), { onNone: () => true, onSome: ({ _tag }) => visit.sees(_tag) });

/** A line for each step, which leads to where it is done and says whether it is. */
const Steps = <M>(
  h: Html.H<M>,
  { texts, visit }: { readonly texts: StaffTexts; readonly visit: Seeing },
  label: string,
  steps: ReadonlyArray<StepState>,
) => {
  const { first: own } = texts.health;
  return Lines(
    h,
    label,
    Array.map(steps, ({ isDone, step }) => {
      const { href, icon, tag } = places[step];
      const address = href(isDone);
      return {
        key: step,
        name: own.step[step],
        icon,
        href: visit.sees(tag) && isOpenTo(visit, address) ? address : undefined,
        end: isDone ? Status(h, "good", own.done) : isRequired(step) && Status(h, "warn", own.open),
      };
    }),
  );
};

/** The steps that are still to be done, on the page of all that is set up, until none is left. */
export const OpenSteps = <M>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly visit: Seeing },
  steps: ReadonlyArray<StepState>,
) => {
  const { texts } = reads;
  const { first: own } = texts.health;
  const left = stepsLeft(steps);
  return (
    Array.isReadonlyArrayNonEmpty(left) &&
    Part(
      h,
      { title: texts.titles.FirstSteps, more: h.a.attr("href", StaffRoute.FirstSteps.href()).children(own.all) },
      Steps(
        h,
        reads,
        texts.titles.FirstSteps,
        Array.map(left, (step) => ({ step, isDone: false })),
      ),
    )
  );
};

const { FirstSteps: list, MailAccount: account } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  /** What was asked for is there, and another step is next, unless none is left. */
  Did: { next: Schema.NullOr(RequiredStep) },
  Waits: { id: MailAccountId },
});

export const FirstSteps = Html.component({
  name: "FirstSteps",
  props: Schema.Struct({ route: StaffRoute.subset(["FirstSteps"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { steps: { query: GetFirstSteps, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      Did: ($, { next }) => $.run(list.push(next === null ? {} : { search: { step: next } }).pipe(Command.asNoop)),
      Waits: ($, { id }) => $.run(account.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog, health, titles } = texts;
      const { first: own } = health;
      const { step, way } = h.props.route.search;
      const open = way === undefined ? step : "payment";

      return Page(h, {
        props: { title: titles.FirstSteps },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.steps, (steps) => {
              const left = stepsLeft(steps);
              const says = Array.isReadonlyArrayEmpty(left) ? own.ready : own.left(words.format.count(left.length));
              const did = () =>
                Message.Did({
                  // What was just done may not have come back from the server yet.
                  next: Option.getOrNull(Array.findFirst(left, (one) => one !== open)),
                });
              const { length: all } = RequiredStep.literals;
              return h.div.class("stack stack-l").children(
                h.div.class("stack").children(
                  Meter(h, { label: says, value: all - left.length, most: all }),
                  Steps(
                    h,
                    h.reads,
                    titles.FirstSteps,
                    Array.filter(steps, (one) => isRequired(one.step)),
                  ),
                ),
                Part(
                  h,
                  { title: own.later },
                  Steps(
                    h,
                    h.reads,
                    own.later,
                    Array.filter(steps, (one) => !isRequired(one.step)),
                  ),
                ),
                Front(h, {
                  key: "step",
                  props: {
                    title: open === undefined ? null : open === "product" ? catalog.products.add : own.step[open],
                    name: way === undefined ? "step" : "way",
                  },
                  slots: {
                    form:
                      open === undefined
                        ? null
                        : {
                            company: () => CompanyStep(h, { onEmit: { Did: did } }),
                            mail: () => MailStep(h, { onEmit: { Did: did, Waits: ({ id }) => Message.Waits({ id }) } }),
                            payment: () => PaymentStep(h, { props: { way: way ?? null }, onEmit: { Did: did } }),
                            product: () =>
                              NewProduct(h, {
                                props: { isAddon: false, status: "listed", back: StaffRoute.FirstSteps.href() },
                                onEmit: { Started: did },
                              }),
                          }[open](),
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetFirstSteps.layer]));
