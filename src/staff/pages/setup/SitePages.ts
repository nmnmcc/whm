/** The pages for customers: what they are made of, how that looks, and the fields of the part that is chosen. */
import { DateTime, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Question } from "#components/Unsaved";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { everyPart, PagePart } from "#domain/Front";
import type { SettingsForm } from "#domain/Settings";
import type { Translated } from "#domain/Translated";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Elsewhere, elsewhere, isWritten, PartForm, partFields } from "./PartFields.ts";
import { PartList } from "./PartList.ts";
import { GetSettings, GetSettingsDraft } from "./Parts.ts";
import { DraftSettings, filled } from "./SectionForm.ts";
import { SectionHead } from "./SectionHead.ts";
import { SitePreview } from "./SitePreview.ts";

class GetStartContents extends UiHttpApi.QueryService<GetStartContents>()("staff/GetStartContents", {
  ...queries,
  group: "look",
  endpoint: "startContents",
}) {}

const { SitePages: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Chose: { part: PagePart } });

export const SitePages = Html.component({
  name: "SitePages",
  props: Schema.Struct({ route: StaffRoute.subset(["SitePages"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    contents: { query: GetStartContents, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Chose: ($, { part }) => $.run(address.push({ search: { part } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.front;
      const { format } = words;
      const { part = "headline" } = h.props.route.search;
      const needed = AsyncResult.all({ draft: h.queries.draft, settings: h.queries.settings });
      const contents = Option.getOrNull(AsyncResult.value(h.queries.contents));

      const today = CalendarDate.ofInstant(DateTime.setZone(words.openedAt, visit.site.timeZone));

      /** What the list says of each part. */
      const aboutIn = (rules: SettingsForm) => {
        const { entries, extensions, groups, languages, news, panels } = own.counts;
        const inLanguages = (text: Translated) => languages(format.count(Struct.keys(text).length));
        const listed = (all: ReadonlyArray<unknown>) => entries(format.count(all.length));
        const until = rules.pageHeaderUntil;
        return {
          header:
            until === null
              ? inLanguages(rules.pageHeader)
              : (CalendarDate.isBefore(until, today) ? own.ended : own.until)(format.day(until)),
          menu: listed(rules.menu),
          links: listed(rules.footerLinks),
          accounts: listed(rules.socialAccounts),
          footer: inLanguages(rules.pageFooter),
          headline: inLanguages(rules.startHeadline),
          panels: panels(format.count(rules.startPanels.length)),
          domains: contents === null ? "" : extensions(format.count(contents.domains)),
          products: contents === null ? "" : groups(format.count(contents.products)),
          news: contents === null ? "" : news(format.count(contents.news)),
          status: "",
          help: "",
        };
      };

      return Page(h, {
        props: { title: titles.SitePages },
        view: (page) =>
          h.section.class("stack stack-l").children(
            SectionHead(h, words, texts, {
              title: page.title(h.h1),
              section: "pages",
              changes: Option.match(AsyncResult.value(h.queries.draft), {
                onNone: () => [],
                onSome: (draft) => draft.changes,
              }),
            }),
            Loaded(h, words, needed, ({ draft: { changes, rules }, settings }) => {
              const now = { ...settings, ...rules };
              return h.div.class("site-pages").children(
                h.div.class("stack stack-l").children(
                  SitePreview(h, {
                    props: {
                      pages: ["home", "store"],
                      language: visit.site.language,
                      chosen: {},
                      changes,
                      marked: { part, name: own.parts[part] },
                    },
                    onEmit: { Chose: ({ part: chosen }) => Message.Chose({ part: chosen }) },
                  }),
                  isWritten(part)
                    ? PartForm(h, {
                        key: part,
                        props: { subject: { part }, initial: filled(now) },
                        view: (form) => {
                          const fields = Fields.of(h, words, form, "pairs");
                          return fields.sheet(
                            fields.group("part", { label: own.parts[part] }, ...partFields(h, texts, fields, part)),
                            fields.save(),
                          );
                        },
                      })
                    : Part(h, { title: own.parts[part] }, visit.sees(elsewhere[part]) && Elsewhere(h, texts, part)),
                ),
                // A part goes with the step to another one, and with it what is not saved of it.
                Question(h, { props: { of: "front" } }),
                PartList(h, {
                  props: {
                    chosen: part,
                    built: { frameParts: now.frameParts, startParts: everyPart(now.startParts) },
                    about: aboutIn(now),
                  },
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetSettings.layer, GetSettingsDraft.layer, GetStartContents.layer, DraftSettings.layer]));
