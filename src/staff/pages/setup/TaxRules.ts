/** The taxes: the rules for them, what customers pay by these, how they are calculated, and who checks tax numbers. */
import { Array, Number, Option, Order, pipe, Result, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PlaceForm } from "#components/Address";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Front } from "#components/Front";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { ConnectionView } from "#domain/Connections";
import { memberStates } from "#domain/EuropeanUnion";
import { TaxRuleId } from "#domain/Ids";
import type { ModuleView } from "#domain/Modules";
import type { SettingsForm as Rules } from "#domain/Settings";
import type { TaxRuleView } from "#domain/TaxRules";

import { commands } from "../../Client.ts";
import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { At, State } from "./ConnectionParts.ts";
import {
  GetSettings,
  GetSettingsDraft,
  GetUnionRules,
  ListAuthorities,
  ListConnections,
  ListTaxRules,
} from "./Parts.ts";
import { DraftSettings, filled as filledRules, saying, SectionForm } from "./SectionForm.ts";
import { SectionHead } from "./SectionHead.ts";
import { AddForm, blank, EditForm, filled, layers, ruleFields, unionFields, UnionForm } from "./TaxRuleForms.ts";
import { TaxTrial } from "./TaxTrial.ts";

class RemoveTaxRule extends UiHttpApi.CommandService<RemoveTaxRule>()("staff/RemoveTaxRule", {
  ...commands,
  group: "setup",
  endpoint: "removeTaxRule",
}) {}

const Menu = More.make("Menu", TaxRuleId, {
  remove: More.doing({
    command: RemoveTaxRule,
    needs: "settings.delete",
    args: (id: TaxRuleId) => ({ params: { id } }),
  }),
});

const { TaxRules: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** From so many on, states in which nobody is stand in one row. */
const few = 4;

type Row =
  | { readonly _tag: "Others"; readonly rules: Array.NonEmptyReadonlyArray<TaxRuleView> }
  | { readonly _tag: "Rule"; readonly rule: TaxRuleView };

/** What a row says of one rule, and of several if it is the same for all of them. */
const told =
  (say: (rule: TaxRuleView) => string) =>
  (row: Row): string =>
    row._tag === "Rule" ? say(row.rule) : Array.join(Array.dedupe(Array.map(row.rules, say)), " · ");

const single = (rule: TaxRuleView): Row => ({ _tag: "Rule", rule });

/** The rules in rows. Those for the states of the European Union in which no customer is are told in one. */
const rowsOf = (rules: ReadonlyArray<TaxRuleView>, home: string | null, isUnfolded: boolean): ReadonlyArray<Row> => {
  const [shown, quiet] = Array.partition(rules, (rule) =>
    rule.area === null &&
    rule.level === 1 &&
    rule.customers === 0 &&
    rule.country !== home &&
    Array.some(memberStates, (state) => state === rule.country)
      ? Result.succeed(rule)
      : Result.fail(rule),
  );
  return isUnfolded || quiet.length < few || !Array.isReadonlyArrayNonEmpty(quiet)
    ? Array.map(rules, single)
    : [...Array.map(shown, single), { _tag: "Others", rules: quiet }];
};

export const TaxRules = Html.component({
  name: "TaxRules",
  props: Schema.Struct({ route: StaffRoute.subset(["TaxRules"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    rules: { query: ListTaxRules, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    missing: { query: GetUnionRules, args: () => ({}) },
    authorities: { query: ListAuthorities, args: () => ({}) },
    connections: { query: ListConnections, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, connections: linked, setup, titles } = texts;
      const own = setup.taxRules;
      const { format, language, translate } = words;
      const { common } = words.messages;
      const { country, edit, product, states, union } = h.props.route.search;
      const levels = { 1: own.first, 2: own.second };
      const said = saying(texts);

      const placeOf = ({ area, country: at, id }: TaxRuleView) => {
        const link = h.a.attr("href", StaffRoute.TaxRules.href({ search: { edit: id } }));
        return at === null
          ? link.children(own.everywhere)
          : h.div.children(
              h.div(link.children(format.country(at))),
              area !== null &&
                PlaceForm(h, {
                  key: id,
                  props: { country: Option.some(at), language },
                  view: ({ place }) =>
                    h.div.class("faint small").children(
                      pipe(
                        place,
                        Option.flatMap(({ areas }) => Array.findFirst(areas, ({ code }) => code === area)),
                        Option.match({ onNone: () => area, onSome: ({ name }) => name }),
                      ),
                    ),
                }),
            );
      };
      const sourceOf = ({ country: at, source }: TaxRuleView) =>
        source._tag === "Fixed"
          ? own.fixed
          : source.country === at
            ? own.published
            : own.publishedIn(format.country(source.country));

      const list = (rules: ReadonlyArray<TaxRuleView>, home: string | null) => {
        return Table(h, words, {
          rows: rowsOf(rules, home, states === "all"),
          key: (row) => (row._tag === "Rule" ? row.rule.id : "others"),
          empty: { add: null, text: own.empty },
          columns: [
            {
              name: own.place,
              cell: (row) =>
                row._tag === "Rule"
                  ? placeOf(row.rule)
                  : h.a
                      .attr("href", StaffRoute.TaxRules.href({ search: { states: "all" } }))
                      .children(own.otherStates(format.count(row.rules.length))),
            },
            { name: setup.name, cell: told(({ name }) => translate(name)) },
            { name: own.source, cell: told(sourceOf) },
            {
              name: own.rate,
              isNumber: true,
              cell: (row) => {
                if (row._tag === "Rule") return format.rate(row.rule.rate);
                const rates = Array.map(row.rules, ({ rate }) => rate);
                const [least, most] = [Array.min(rates, Order.Number), Array.max(rates, Order.Number)];
                return least === most ? format.rate(least) : own.range(format.rate(least), format.rate(most));
              },
            },
            {
              name: titles.Customers,
              isNumber: true,
              cell: (row) =>
                format.number(
                  row._tag === "Rule"
                    ? row.rule.customers
                    : Number.sumAll(Array.map(row.rules, ({ customers }) => customers)),
                ),
            },
            // Nearly nobody has a second tax, and then this says nothing.
            ...(Array.some(rules, ({ level }) => level === 2)
              ? [{ name: own.level, cell: (row: Row) => (row._tag === "Rule" ? levels[row.rule.level] : own.first) }]
              : []),
            {
              name: null,
              cell: (row) => {
                if (row._tag === "Others") return null;
                const { id, name } = row.rule;
                return Menu(h, {
                  key: id,
                  props: {
                    subject: id,
                    label: translate(name),
                    entries: [
                      {
                        name: "remove",
                        label: common.remove,
                        icon: "delete",
                        isBad: true,
                        doubt: { question: catalog.question(translate(name)), consequence: catalog.consequence },
                      },
                    ],
                  },
                });
              },
            },
          ],
        });
      };

      const calculation = (now: Rules) =>
        SectionForm(h, {
          props: { subject: { section: "taxes" }, initial: filledRules(now) },
          view: (form) => {
            const fields = Fields.of(h, words, form, "rows");
            const { cell } = fields;
            const box = (
              name:
                | "taxCompound"
                | "taxDomains"
                | "taxes"
                | "taxInclusive"
                | "taxLateFees"
                | "taxPerLine"
                | "taxWrittenLines",
            ) => fields.checkbox(cell(name), said(name));
            const { taxes } = form.whole.value;
            return fields.sheet(
              fields.group(
                "calculation",
                { label: own.calculation },
                box("taxes"),
                // The others say how taxes are charged.
                ...(taxes ? [box("taxInclusive"), box("taxCompound"), box("taxPerLine")] : []),
              ),
              taxes &&
                fields.group(
                  "taxed",
                  { label: own.taxed },
                  box("taxDomains"),
                  box("taxLateFees"),
                  box("taxWrittenLines"),
                ),
              fields.save(),
            );
          },
        });

      const checks = (authorities: ReadonlyArray<ModuleView>, connections: ReadonlyArray<ConnectionView>) => {
        const connectionOf = (name: string) =>
          Array.findFirst(
            connections,
            ({ what }) => what._tag === "Module" && what.kind === "authority" && what.name === name,
          );
        const all = Array.map(authorities, ({ label, name }) => ({ label, name, connection: connectionOf(name) }));
        return Table(h, words, {
          rows: all,
          key: ({ name }) => name,
          empty: { add: null },
          columns: [
            {
              name: own.authority,
              cell: ({ label, name }) => h.a.attr("href", modulePlace.authority(name).href).children(translate(label)),
            },
            {
              name: own.lastAnswer,
              cell: ({ connection }) =>
                pipe(
                  connection,
                  Option.flatMap(({ succeededAt }) => Option.fromNullOr(succeededAt)),
                  Option.match({ onNone: () => "–", onSome: (at) => At(h, words, at) }),
                ),
            },
            {
              name: catalog.state,
              cell: ({ connection }) =>
                Option.match(connection, {
                  onNone: () => Status(h, "quiet", linked.states.off),
                  onSome: (found) => State(h, words, texts, found),
                }),
            },
          ],
        });
      };

      const changes = Option.match(AsyncResult.value(h.queries.draft), {
        onNone: () => [],
        onSome: (draft) => draft.changes,
      });
      const missing = Option.filter(AsyncResult.value(h.queries.missing), ({ countries }) =>
        Array.isReadonlyArrayNonEmpty(countries),
      );
      const ruled = AsyncResult.all({
        rules: h.queries.rules,
        draft: h.queries.draft,
        settings: h.queries.settings,
      });

      return Page(h, {
        props: { title: titles.TaxRules },
        view: (page) =>
          h.section.class("stack stack-l").children(
            SectionHead(h, words, texts, {
              title: page.title(h.h1),
              section: "taxes",
              changes,
              more: [
                Option.isSome(missing) &&
                  Opening(h, {
                    key: "union",
                    props: {
                      label: own.union,
                      href: StaffRoute.TaxRules.href({ search: { union: "new" } }),
                      look: "side",
                    },
                  }),
                Opening(h, {
                  key: "add",
                  props: {
                    label: own.add,
                    href: StaffRoute.TaxRules.href({ search: { edit: "new" } }),
                    look: "side",
                    icon: "add",
                  },
                }),
              ],
            }),
            Loaded(h, words, ruled, ({ draft, rules, settings }) => {
              const now = { ...settings, ...draft.rules };
              const { companyAddress } = now;
              const home = companyAddress?.country ?? null;
              return h.div.class("stack stack-l").children(
                // The first one is the default one, in which the operator thinks.
                Option.match(Array.head(visit.site.currencies), {
                  onNone: () => null,
                  onSome: (currency) => {
                    const around = { currency, rules, home: companyAddress, settings: now };
                    return h.div.class("stack stack-l").children(
                      Editing(h, edit, rules, {
                        adding: {
                          title: own.add,
                          form: () =>
                            AddForm(h, {
                              props: { subject: null, initial: blank },
                              onEmit: { Sent: () => Message.Saved() },
                              view: (form) => ruleFields(h, words, texts, form, around),
                            }),
                        },
                        changing: {
                          title: own.edit,
                          form: (rule) =>
                            EditForm(h, {
                              props: { subject: rule.id, initial: filled(rule) },
                              onEmit: { Sent: () => Message.Saved() },
                              view: (form) => ruleFields(h, words, texts, form, around),
                            }),
                        },
                      }),
                      Front(h, {
                        props: { title: union === "new" && Option.isSome(missing) ? own.union : null, name: "union" },
                        slots: {
                          form: Option.match(missing, {
                            onNone: () => null,
                            onSome: (proposal) =>
                              UnionForm(h, {
                                props: { subject: null, initial: { name: proposal.name, rateOf: null } },
                                onEmit: { Sent: () => Message.Saved() },
                                view: (form) => unionFields(h, words, texts, form, { missing: proposal, home }),
                              }),
                          }),
                        },
                      }),
                      Part(h, { title: own.rules }, list(rules, home)),
                      !now.taxes && h.p.class("notice notice-warn").children(Icon(h, "info"), h.span(own.areOff)),
                      companyAddress !== null &&
                        now.taxes &&
                        TaxTrial(h, {
                          props: {
                            home: { country: companyAddress.country, area: companyAddress.area },
                            currency,
                            calculation: now,
                            rules,
                            ...(product === undefined ? {} : { product }),
                            ...(country === undefined ? {} : { country }),
                          },
                        }),
                    );
                  },
                }),
                calculation(now),
              );
            }),
            Part(
              h,
              { title: own.checks },
              Loaded(
                h,
                words,
                AsyncResult.all({ authorities: h.queries.authorities, connections: h.queries.connections }),
                ({ authorities, connections }) => checks(authorities, connections),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListTaxRules.layer,
      GetSettings.layer,
      GetSettingsDraft.layer,
      DraftSettings.layer,
      GetUnionRules.layer,
      ListAuthorities.layer,
      ListConnections.layer,
      RemoveTaxRule.layer,
      ...layers,
    ]),
  );
