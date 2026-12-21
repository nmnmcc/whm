/** Leads from an empty installation to the first customer. What is there says by itself which steps are done. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Badge } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { isRequired, type Step, type StepState } from "#domain/Health";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetFirstSteps } from "./Counts.ts";

/** The pages on which a step is done. */
type Place = readonly [label: string, tag: StaffRoute["_tag"], href: string];

const places = ({ settings, titles }: StaffTexts): Readonly<Record<Step, ReadonlyArray<Place>>> => {
  const page = (
    tag: StaffRoute["_tag"] & keyof StaffTexts["titles"],
    route: { readonly href: () => string },
  ): Place => [titles[tag], tag, route.href()];
  const rules = (section: "company" | "mails" | "taxes"): Place => [
    settings.section[section],
    "Settings",
    StaffRoute.Settings.href({ params: { section } }),
  ];
  return {
    company: [rules("company")],
    security: [page("Security", StaffRoute.Security)],
    mail: [page("MailAccounts", StaffRoute.MailAccounts), rules("mails")],
    taxes: [rules("taxes"), page("TaxRules", StaffRoute.TaxRules)],
    currencies: [page("Currencies", StaffRoute.Currencies)],
    payment: [page("Gateways", StaffRoute.Gateways)],
    server: [page("Servers", StaffRoute.Servers)],
    product: [page("ProductGroups", StaffRoute.ProductGroups), page("Products", StaffRoute.Products)],
    registrar: [page("Registrars", StaffRoute.Registrars)],
    extensions: [page("Extensions", StaffRoute.Extensions)],
    colleagues: [page("Roles", StaffRoute.Roles), page("Admins", StaffRoute.Admins)],
    order: [page("Orders", StaffRoute.Orders)],
  };
};

/** Whoever may open a page. */
interface Seeing {
  readonly sees: (tag: StaffRoute["_tag"]) => boolean;
}

/** Each step, with whether it is done and the pages on which it is done. */
const cards = <M>(h: Html.H<M>, texts: StaffTexts, visit: Seeing, steps: ReadonlyArray<StepState>) => {
  const { first: own } = texts.health;
  return Array.map(steps, ({ isDone, step }) => {
    const { text, title } = own.step[step];
    return h.section
      .key(step)
      .class("card stack")
      .children(
        h.div
          .class("row")
          .children(
            h.h2(title),
            isDone
              ? Badge(h, "good", own.done)
              : isRequired(step)
                ? Badge(h, "warn", own.open)
                : Badge(h, "quiet", own.optional),
          ),
        h.p(text),
        h.p.class("row").children(
          ...Array.map(
            Array.filter(places(texts)[step], ([, tag]) => visit.sees(tag)),
            ([label, , href]) => h.a.key(href).attr("href", href).children(label),
          ),
        ),
      );
  });
};

const leftOf = (steps: ReadonlyArray<StepState>) =>
  Array.countBy(steps, ({ isDone, step }) => !isDone && isRequired(step));

/** The steps that are still to be done, on the page of all that is set up, until none is left. */
export const OpenSteps = <M>(
  h: Html.H<M>,
  { texts, visit, words }: { readonly texts: StaffTexts; readonly visit: Seeing; readonly words: Wording },
  steps: ReadonlyArray<StepState>,
) => {
  const { first: own } = texts.health;
  const left = leftOf(steps);
  return (
    left > 0 &&
    Part(
      h,
      { title: texts.titles.FirstSteps, more: h.a.attr("href", StaffRoute.FirstSteps.href()).children(own.all) },
      h.p.class("notice").children(own.left(words.format.count(left))),
      ...cards(
        h,
        texts,
        visit,
        Array.filter(steps, ({ isDone, step }) => !isDone && isRequired(step)),
      ),
    )
  );
};

export const FirstSteps = Html.component({
  name: "FirstSteps",
  props: Schema.Struct({ route: StaffRoute.subset(["FirstSteps"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { steps: { query: GetFirstSteps, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const { first: own } = texts.health;

      return Page(h, {
        props: { title: titles.FirstSteps },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Loaded(h, words, h.queries.steps, (steps) => {
              const left = leftOf(steps);
              return h.div
                .class("stack")
                .children(
                  h.p.class("notice").children(left === 0 ? own.ready : own.left(words.format.count(left))),
                  ...cards(h, texts, visit, steps),
                );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetFirstSteps.layer]));
