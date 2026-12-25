/** The rule by which the prices of some extensions are made from what they cost. What it would make of them stands beside it. */
import { Array, Option, pipe, Predicate, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { type Effect, Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty, Facts } from "#components/Show";
import { Rows } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import { Kind, type Markup, type PriceRule } from "#domain/Costs";
import { ExtensionPricing, type PriceProposal } from "#domain/ExtensionPrices";
import type { Currency } from "#domain/Money";

import { commands, queries } from "../../Client.ts";
import { MarkupFields } from "../../MarkupFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListExtensions } from "./Parts.ts";

class ProposePrices extends UiHttpApi.QueryService<ProposePrices>()("staff/ProposePrices", {
  ...queries,
  group: "catalog",
  endpoint: "proposePrices",
}) {}
class PriceExtensions extends UiHttpApi.CommandService<PriceExtensions>()("staff/PriceExtensions", {
  ...commands,
  group: "catalog",
  endpoint: "priceExtensions",
}) {}

const PricingForm = Form.make("PricingForm", {
  input: ExtensionPricing,
  command: PriceExtensions,
  args: (payload) => ({ payload }),
});

/** Asks what the rule would make as long as somebody writes it. */
const Proposed = Html.component({
  name: "ProposedPrices",
  props: Schema.Struct({
    /** Nothing before the rule is whole. */
    pricing: Schema.NullOr(ExtensionPricing),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    proposals: {
      query: ProposePrices,
      args: ({ props: { pricing } }) => (pricing === null ? undefined : { payload: pricing }),
      debounce: "400 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { proposals } }) => proposals });

/** Where nobody has given a rule yet. */
const usual: typeof PriceRule.Encoded = {
  markup: { _tag: "Share", rate: 20_000 },
  ending: null,
  years: 10,
  redemption: true,
  onlyRaises: true,
  isAutomatic: false,
};

const decode = Schema.decodeOption(ExtensionPricing);

const { Extensions: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const ExtensionPrices = Html.component({
  name: "ExtensionPrices",
  props: Schema.Struct({ route: StaffRoute.subset(["ExtensionPrices"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { listed: { query: ListExtensions, args: () => ({ query: {} }) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { titles } = texts;
      const { format } = words;
      const { costs: ask, pricing: own, ...extensionTexts } = texts.catalog.extensions;
      const { search } = h.props.route;
      const { extensions = [], kind = "register", registrar = null } = search;
      const [currency] = visit.site.currencies;
      const nameOf = (one: Kind) => (one === "redemption" ? ask.redemption : extensionTexts[one]);

      /** How the price of an extension comes about, up to what customers pay. */
      const Calculation = (
        { extension, steps }: PriceProposal,
        markup: Markup | undefined,
        money: (amount: Amount | null) => string,
      ) => {
        const { [kind]: made } = steps;
        if (made === null) return null;
        const added = markup?._tag === "Share" ? format.rate(markup.rate) : null;
        return Part(
          h,
          { title: own.example(format.host(extension)) },
          Facts(h, [
            [extensionTexts.cost, money(made.cost)],
            [ask.markup, added === null ? money(made.markup) : `${money(made.markup)} (${added})`],
            [own.taxes, made.taxes === 0 ? null : money(made.taxes)],
            [ask.ending, made.raise === 0 ? null : money(made.raise)],
            [nameOf(kind), h.strong(money(made.price))],
          ]),
        );
      };

      const effectsOf = (proposals: ReadonlyArray<PriceProposal>): ReadonlyArray<Effect> => {
        const changed = Array.filter(proposals, ({ after, before }) =>
          Array.some(Kind.literals, (one) => after[one] !== before[one]),
        );
        const [first] = proposals;
        const elsewhere = Array.flatMap(first?.others ?? [], ({ currency: code, prices }) =>
          Option.match(
            Option.all({
              amount: Option.fromNullOr(prices[kind]),
              currency: Array.findFirst(visit.site.currencies, (one) => one.code === code),
            }),
            { onNone: () => [], onSome: (found) => [format.money(found)] },
          ),
        );
        return [
          { icon: "domain", name: own.changed, end: format.number(changed.length) },
          ...(first === undefined || Array.isReadonlyArrayEmpty(elsewhere)
            ? []
            : [
                {
                  icon: "currency" as const,
                  name: own.others(format.host(first.extension)),
                  end: format.list(elsewhere),
                },
              ]),
        ];
      };

      const pricing = (
        known: Array.NonEmptyReadonlyArray<string>,
        start: typeof PriceRule.Encoded,
        standard: Currency,
      ) => {
        const money = (amount: Amount | null) => (amount === null ? "–" : format.money({ amount, currency: standard }));
        return PricingForm(h, {
          key: Array.join(known, " "),
          props: { subject: null, initial: { extensions: known, registrar, rule: start }, success: own.saved },
          onEmit: { Sent: () => Message.Saved() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { value } = form.whole;
            const chosen = fields.cell("extensions");
            const rule = Form.at(form.whole, "rule");
            const isAutomatic = Form.at(rule, "isAutomatic");
            const meantPricing = Option.getOrNull(decode({ ...value, extensions: known }));
            return Proposed(h, {
              props: { pricing: meantPricing },
              view: (found) => {
                const proposals = Option.getOrElse(AsyncResult.value(found), Array.empty<PriceProposal>);
                const meant = Array.filter(proposals, ({ extension }) => Array.contains(chosen.value, extension));
                const example = Option.getOrNull(Array.findFirst(meant, ({ steps }) => steps[kind] !== null));
                return fields.sections(
                  h.div.class("columns columns-l").children(
                    // The fields of a rule are short, so they stand beside each other.
                    h.div.class("form-pairs").children(
                      fields.group(
                        "rule",
                        { label: own.rule },
                        ...MarkupFields(fields, texts, Form.at(rule, "markup"), standard),
                        fields.optionalInteger(Form.at(rule, "ending"), { label: ask.ending, hint: ask.endingHint }),
                        fields.integer(Form.at(rule, "years"), { label: ask.years }),
                        fields.select(
                          {
                            path: isAutomatic.path,
                            value: isAutomatic.value ? "automatic" : "byHand",
                            set: (next) => isAutomatic.set(next === "automatic"),
                          },
                          {
                            label: own.when,
                            options: [
                              { value: "byHand", label: own.byHand },
                              { value: "automatic", label: own.automatic },
                            ],
                          },
                        ),
                        fields.checkbox(Form.at(rule, "onlyRaises"), { label: own.onlyRaises }),
                        fields.checkbox(Form.at(rule, "redemption"), { label: ask.withRedemption }),
                      ),
                    ),
                    h.div
                      .class("stack stack-l")
                      .children(
                        example !== null && Calculation(example, meantPricing?.rule.markup, money),
                        Array.some(meant, ({ steps }) => Array.every(Kind.literals, (one) => steps[one] === null)) &&
                          h.p.class("notice notice-warn").children(own.unknown),
                        Array.isReadonlyArrayNonEmpty(meant) && Effects(h, words, effectsOf(meant)),
                      ),
                  ),
                  Views(
                    h,
                    own.prices,
                    Array.map(Kind.literals, (one) => ({
                      label: nameOf(one),
                      isCurrent: one === kind,
                      href: StaffRoute.ExtensionPrices.href({
                        search: { ...Struct.omit(search, ["kind"]), ...(one === "register" ? {} : { kind: one }) },
                      }),
                    })),
                  ),
                  Loaded(h, words, found, ([first, ...others]) =>
                    first === undefined
                      ? Empty(h, { text: own.unknown })
                      : fields.drawn(chosen, (within, tell) =>
                          Rows(within, words, {
                            rows: [first, ...others],
                            key: ({ extension }) => extension,
                            choosing: {
                              chosen: meant,
                              onChosen: (next) => tell(chosen.set(Array.map(next, Struct.get("extension")))),
                              name: ({ extension }) => format.host(extension),
                            },
                            columns: [
                              { name: extensionTexts.extension, cell: ({ extension }) => format.host(extension) },
                              {
                                name: titles.Domains,
                                isNumber: true,
                                cell: ({ domains }) => format.number(domains),
                              },
                              {
                                name: extensionTexts.cost,
                                isNumber: true,
                                cell: ({ steps }) => money(steps[kind]?.cost ?? null),
                              },
                              {
                                name: ask.byRule,
                                isNumber: true,
                                cell: ({ steps }) => money(steps[kind]?.price ?? null),
                              },
                              { name: own.before, isNumber: true, cell: ({ before }) => money(before[kind]) },
                              {
                                name: own.after,
                                isNumber: true,
                                cell: ({ after, before }) =>
                                  after[kind] === before[kind] ? money(after[kind]) : within.strong(money(after[kind])),
                              },
                              {
                                name: own.marginBefore,
                                isNumber: true,
                                cell: ({ marginsBefore }) => money(marginsBefore[kind]),
                              },
                              {
                                name: own.marginAfter,
                                isNumber: true,
                                cell: ({ marginsAfter }) =>
                                  within.span
                                    .class((marginsAfter[kind] ?? 0) < 0 && "late")
                                    .children(money(marginsAfter[kind])),
                              },
                            ],
                          }),
                        ),
                  ),
                  Array.some(meant, ({ domains }) => domains > 0) &&
                    h.p
                      .class("faint")
                      .children(
                        own.held,
                        visit.may("services.change") && [
                          " · ",
                          h.a.attr("href", StaffRoute.NewPriceChange.href()).children(titles.NewPriceChange),
                        ],
                      ),
                  Array.isReadonlyArrayNonEmpty(chosen.value) && fields.submit(own.save),
                );
              },
            });
          },
        });
      };

      return Page(h, {
        props: { title: titles.ExtensionPrices },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: Array.isReadonlyArrayNonEmpty(extensions) && own.title(format.count(extensions.length)),
            }),
            Loaded(h, words, h.queries.listed, (all) => {
              const rule = pipe(
                Array.filter(all, ({ extension }) => Array.contains(extensions, extension)),
                Array.findFirst(({ rule: kept }) => Predicate.isNotNull(kept)),
                Option.flatMap(({ rule: kept }) => Option.fromNullOr(kept)),
                Option.getOrElse(() => usual),
              );
              return Array.isReadonlyArrayNonEmpty(extensions) && currency !== undefined
                ? pricing(extensions, rule, currency)
                : Empty(h, { text: extensionTexts.nothing });
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListExtensions.layer, ProposePrices.layer, PriceExtensions.layer]));
