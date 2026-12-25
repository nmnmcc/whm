/** The mails that wsctl sends and those that the operator has written, along what happens or as a list. */
import { Array, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Doubt } from "#components/Doubt";
import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Chosen, Several, Worked } from "#components/Several";
import { Status } from "#components/Show";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { endonyms, type Language } from "#domain/Language";
import { kinds } from "#domain/Message";
import {
  countedDays,
  needOfTemplate,
  type OwnTemplateView,
  type TemplateEntry,
  type TemplateKey,
  TemplateName,
  TemplatesChange,
} from "#domain/Templates";
import { Line } from "#domain/Text";
import { MailKind } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { StaffRoute, TemplateStanding } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddTemplate, NewTemplateForm } from "./NewTemplateForm.ts";
import { GetSettings } from "./Parts.ts";
import { TemplateFlow } from "./TemplateFlow.ts";
import { ChangeTemplates, ListBeginnings, ListOwnTemplates } from "./TemplateParts.ts";

class ListTemplates extends UiHttpApi.QueryService<ListTemplates>()("staff/ListTemplates", {
  ...queries,
  group: "mailTemplates",
  endpoint: "list",
}) {}
class FindTemplates extends UiHttpApi.QueryService<FindTemplates>()("staff/FindTemplates", {
  ...queries,
  group: "mailTemplates",
  endpoint: "find",
}) {}

const ChangeButton = Action.make("ChangeButton", TemplatesChange, {
  command: ChangeTemplates,
  args: (payload) => ({ payload }),
});

/** Does something with those that are chosen. */
const Changing = Html.component({
  name: "Changing",
  props: Schema.Struct({ subject: TemplatesChange, label: Schema.String, doubt: Schema.optionalKey(Doubt) }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Done: {} }),
}).make({
  init: () => null,
  update: { Done: ($) => $.send(Chosen, Worked({ refused: [] })) },
  view: (h) => ChangeButton(h, { props: h.props, onEmit: { Done: () => ({ _tag: "Done" }) } }),
});

/** A template in the list, whoever has written it. */
interface Row {
  readonly id: TemplateKey;
  readonly name: string;
  readonly kind: MailKind;
  readonly href: string;
  readonly isOwn: boolean;
  readonly isOff: boolean;
  /** The languages in which the operator has written it. */
  readonly written: ReadonlyArray<Language>;
  readonly behind: ReadonlyArray<Language>;
  readonly products: OwnTemplateView["products"];
  readonly sent: number;
}

const isStanding: Readonly<Record<TemplateStanding, (row: Row) => boolean>> = {
  on: ({ isOff }) => !isOff,
  off: ({ isOff }) => isOff,
  changed: ({ isOwn, written }) => !isOwn && Array.isReadonlyArrayNonEmpty(written),
  behind: ({ behind }) => Array.isReadonlyArrayNonEmpty(behind),
};

const isMessage = Schema.is(TemplateName);

const address = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: TemplateId } });

export const MailTemplates = Html.component({
  name: "MailTemplates",
  props: Schema.Struct({ route: StaffRoute.subset(["MailTemplates"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    templates: { query: ListTemplates, args: () => ({}) },
    own: { query: ListOwnTemplates, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
    found: {
      query: FindTemplates,
      args: ({ props: { route } }) =>
        Option.getOrUndefined(
          Option.map(Schema.decodeUnknownOption(Line)(route.search.search), (text) => ({ query: { text } })),
        ),
    },
  },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.OwnTemplate.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, templates: names, titles } = texts;
      const { mails: own, ownTemplates } = setup;
      const { format, messages } = words;
      const { mailKind } = messages.vocabulary;
      const { search } = h.props.route;
      const { form, kind: wantedKind, search: sought = "", state, view } = search;
      const at = (next: typeof search) => StaffRoute.MailTemplates.href({ search: next });
      const list = (languages: ReadonlyArray<Language>) =>
        Array.isReadonlyArrayEmpty(languages) ? "–" : format.list(Array.map(languages, (each) => endonyms[each]));

      const rowsOf = (templates: ReadonlyArray<TemplateEntry>, ownOnes: ReadonlyArray<OwnTemplateView>) => [
        ...Array.map(templates, ({ behind, disabled, kind, lately, message, replaced }): Row => ({
          id: message,
          name: names.title[message],
          kind,
          href: StaffRoute.MailTemplate.href({ params: { message } }),
          isOwn: false,
          isOff: disabled,
          written: replaced,
          behind,
          products: [],
          sent: lately.sent,
        })),
        ...Array.map(ownOnes, ({ drafts, id, lately, name, products, topic }): Row => ({
          id,
          name,
          kind: kinds[topic],
          href: StaffRoute.OwnTemplate.href({ params: { id } }),
          isOwn: true,
          isOff: false,
          written: Struct.keys(drafts),
          behind: [],
          products,
          sent: lately.sent,
        })),
      ];

      const actions = (chosen: ReadonlyArray<Row>) => {
        const ofWsctl = Array.filter(
          Array.map(chosen, ({ id }) => id),
          isMessage,
        );
        // Some let their reader in, and only those with full access decide about them.
        if (
          !Array.isReadonlyArrayNonEmpty(ofWsctl) ||
          ofWsctl.length < chosen.length ||
          !Array.every(ofWsctl, (message) => visit.may(needOfTemplate(message)))
        ) {
          return [];
        }
        const isOn = Array.some(chosen, ({ isOff }) => !isOff);
        const sent = Array.reduce(chosen, 0, (sum, row) => sum + row.sent);
        return [
          Changing(h, {
            key: "switch",
            props: {
              subject: { messages: ofWsctl, change: isOn ? "off" : "on" },
              label: isOn ? own.switchOff : own.switchOn,
              ...(isOn && {
                doubt: { question: own.offQuestion, consequence: own.offConsequence(format.count(sent)) },
              }),
            },
          }),
          Array.some(chosen, isStanding.changed) &&
            Changing(h, {
              key: "restore",
              props: {
                subject: { messages: ofWsctl, change: "restore" },
                label: own.reset,
                doubt: { question: own.reset, consequence: own.resetConsequence },
              },
            }),
        ];
      };

      const table = (all: ReadonlyArray<Row>) => {
        const wanted = String.toLowerCase(String.trim(sought));
        const saying = Option.getOrElse(AsyncResult.value(h.queries.found), Array.empty<TemplateKey>);
        const rows = Array.filter(
          all,
          (row) =>
            (view === "own" ? row.isOwn : view === "staff" ? row.kind === "staff" : true) &&
            (wantedKind === undefined || row.kind === wantedKind) &&
            (state === undefined || isStanding[state](row)) &&
            (wanted === "" || String.includes(wanted)(String.toLowerCase(row.name)) || Array.contains(saying, row.id)),
        );
        return [
          Filter(
            h,
            FilterText({ label: messages.common.search, name: "search", value: search.search }),
            view !== "staff" &&
              FilterChoice({
                label: own.about,
                name: "kind",
                value: wantedKind,
                options: Array.map(MailKind.literals, (value) => ({ value, label: mailKind[value] })),
              }),
            view !== "own" &&
              FilterChoice({
                label: setup.state,
                name: "state",
                value: state,
                options: Array.map(TemplateStanding.literals, (value) => ({ value, label: own.standing[value] })),
              }),
          ),
          Several(
            h,
            words,
            { rows, name: ({ name }) => name, actions: view !== "own" && visit.may("settings.change") && actions },
            List(h, words, {
              label: titles.MailTemplates,
              rows,
              name: ({ name }) => name,
              canChoose: ({ isOwn }) => !isOwn,
              href: ({ href }) => href,
              empty: messages.common.nothing,
              first: { name: own.template },
              about: (within, { isOwn }) => [
                isOwn && view !== "own" ? within.div.class("small faint").children(own.views.own) : null,
              ],
              columns: [
                view !== "staff" && { name: own.about, cell: (_, { kind }) => mailKind[kind] },
                view !== "own" && {
                  name: setup.state,
                  cell: (within, { isOff }) =>
                    Status(within, isOff ? "quiet" : "good", isOff ? own.standing.off : own.standing.on),
                },
                {
                  name: view === "own" ? ownTemplates.languages : own.isOwn,
                  cell: (within, { behind, written }) =>
                    Array.isReadonlyArrayEmpty(behind)
                      ? list(written)
                      : within.div.children(
                          list(written),
                          within.div.class("small").children(Status(within, "warn", own.standing.behind)),
                        ),
                },
                view === "own" && {
                  name: ownTemplates.use,
                  cell: (_, { products }) =>
                    Array.isReadonlyArrayEmpty(products)
                      ? "–"
                      : format.list(Array.dedupe(Array.map(products, ({ name }) => words.translate(name)))),
                },
                { name: format.days(countedDays), isNumber: true, cell: (_, { sent }) => format.number(sent) },
              ],
            }),
          ),
        ] as const;
      };

      const all = AsyncResult.all({
        templates: h.queries.templates,
        own: h.queries.own,
        settings: h.queries.settings,
      });
      const isAdding = form === "new" && visit.may("settings.change");
      return Page(h, {
        props: { title: titles.MailTemplates },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: ownTemplates.add, href: at({ ...search, form: "new" }) }),
            Loaded(h, words, all, ({ own: ownOnes, settings, templates }) => {
              const rows = rowsOf(templates, ownOnes);
              return h.div.class("stack").children(
                Views(h, titles.MailTemplates, [
                  { label: own.views.flow, href: at({}), isCurrent: view === undefined },
                  {
                    label: own.views.all,
                    count: format.number(rows.length),
                    href: at({ view: "all" }),
                    isCurrent: view === "all",
                  },
                  {
                    label: own.views.own,
                    count: format.number(ownOnes.length),
                    href: at({ view: "own" }),
                    isCurrent: view === "own",
                  },
                  {
                    label: own.views.staff,
                    count: format.number(Array.countBy(rows, ({ kind }) => kind === "staff")),
                    href: at({ view: "staff" }),
                    isCurrent: view === "staff",
                  },
                ]),
                ...(view === undefined ? [TemplateFlow(h, words, texts, settings, templates)] : table(rows)),
                Front(h, {
                  props: { title: isAdding ? ownTemplates.add : null, name: "form" },
                  slots: {
                    form: isAdding
                      ? NewTemplateForm(h, {
                          props: { templates: ownOnes },
                          onEmit: { Added: ({ id }) => Message.Added({ id }) },
                        })
                      : null,
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListTemplates.layer,
      FindTemplates.layer,
      ListOwnTemplates.layer,
      GetSettings.layer,
      ListBeginnings.layer,
      ChangeTemplates.layer,
      AddTemplate.layer,
    ]),
  );
