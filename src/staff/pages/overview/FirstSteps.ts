/** Leads from an empty installation to the first customer. What is there says by itself which steps are done. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Words } from "#components/Words";
import { isRequired, type Step } from "#domain/Health";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetFirstSteps } from "./Counts.ts";

/** The pages on which a step is done. */
const places: Readonly<Record<Step, () => ReadonlyArray<readonly [tag: keyof StaffTexts["titles"], href: string]>>> = {
  company: () => [["Settings", StaffRoute.Settings.href({ search: { section: "company" } })]],
  security: () => [["Security", StaffRoute.Security.href()]],
  mail: () => [["MailTemplates", StaffRoute.MailTemplates.href()]],
  taxes: () => [
    ["Settings", StaffRoute.Settings.href({ search: { section: "taxes" } })],
    ["TaxRules", StaffRoute.TaxRules.href()],
  ],
  currencies: () => [["Currencies", StaffRoute.Currencies.href()]],
  payment: () => [["Gateways", StaffRoute.Gateways.href()]],
  server: () => [["Servers", StaffRoute.Servers.href()]],
  product: () => [
    ["ProductGroups", StaffRoute.ProductGroups.href()],
    ["Products", StaffRoute.Products.href()],
  ],
  registrar: () => [["Registrars", StaffRoute.Registrars.href()]],
  extensions: () => [["Extensions", StaffRoute.Extensions.href()]],
  colleagues: () => [
    ["Roles", StaffRoute.Roles.href()],
    ["Admins", StaffRoute.Admins.href()],
  ],
  order: () => [["Orders", StaffRoute.Orders.href()]],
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
              const left = Array.countBy(steps, ({ isDone, step }) => !isDone && isRequired(step));
              return h.div.class("stack").children(
                h.p.class("notice").children(left === 0 ? own.ready : own.left(words.format.count(left))),
                ...Array.map(steps, ({ isDone, step }) => {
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
                          Array.filter(places[step](), ([tag]) => visit.sees(tag)),
                          ([tag, href]) => h.a.key(tag).attr("href", href).children(titles[tag]),
                        ),
                      ),
                    );
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetFirstSteps.layer]));
