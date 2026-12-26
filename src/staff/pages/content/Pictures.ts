/** The pictures that the texts of the operator can show, with where they are used. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterOrder, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import * as Several from "#components/Several";
import { Empty, Pager } from "#components/Show";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { PictureId } from "#domain/Ids";
import { PictureOrder, PictureType, PictureUse } from "#domain/Pictures";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListPictures } from "./PictureForm.ts";
import { PictureForms } from "./PictureForms.ts";
import { formats, PictureTiles } from "./PictureTiles.ts";

class GetFigures extends UiHttpApi.QueryService<GetFigures>()("staff/GetPictureFigures", {
  ...queries,
  group: "staffContent",
  endpoint: "pictureFigures",
}) {}
class RemovePictures extends UiHttpApi.CommandService<RemovePictures>()("staff/RemovePictures", {
  ...commands,
  group: "staffContent",
  endpoint: "removePictures",
}) {}

const needs = "content.delete";
const RemoveChosen = Several.work("RemoveChosen", PictureId, {
  command: RemovePictures,
  needs,
  args: (pictures) => ({ payload: { pictures } }),
});

export const Pictures = Html.component({
  name: "Pictures",
  props: Schema.Struct({ route: StaffRoute.subset(["Pictures"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    pictures: {
      query: ListPictures,
      args: ({ props }) => ({ query: Struct.omit(props.route.search, ["edit", "part"]) }),
    },
    figures: { query: GetFigures, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { titles } = texts;
      const own = texts.content.pictures;
      const { before, edit: _edit, part: _part, ...search } = h.props.route.search;
      const at = (next: typeof h.props.route.search) => StaffRoute.Pictures.href({ search: next });
      const figures = Option.getOrUndefined(AsyncResult.value(h.queries.figures));
      const isUnused = search.use === "none";
      const add = { label: own.add, href: at({ ...search, edit: "new" }) };
      const uses: Readonly<Record<PictureUse, string>> = {
        article: titles.Articles,
        announcement: titles.Announcements,
        network_issue: titles.NetworkIssues,
        product: titles.Products,
        mail: titles.MailTemplates,
        ready_text: titles.CannedReplies,
        quote: titles.Quotes,
        ticket: titles.Tickets,
        ticket_rule: titles.TicketRules,
        project: titles.Projects,
        customer: titles.Customers,
        note: titles.Notes,
        settings: titles.Settings,
      };
      return Page(h, {
        props: { title: titles.Pictures },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [Opening(h, { props: { ...add, look: "main", icon: "upload" } })],
            }),
            Views(h, own.use, [
              {
                label: common.all,
                count: figures && format.number(figures.all),
                isCurrent: !isUnused,
                href: at({}),
              },
              {
                label: own.unused,
                count: figures && format.number(figures.unused),
                isCurrent: isUnused,
                href: at({ use: "none" }),
              },
            ]),
            Filter(
              h,
              FilterText({ label: common.search, name: "search", value: search.search }),
              !isUnused &&
                FilterChoice({
                  label: own.use,
                  name: "use",
                  value: search.use,
                  options: Array.map(PictureUse.literals, (value) => ({ value, label: uses[value] })),
                }),
              FilterChoice({
                label: own.format,
                name: "type",
                value: search.type,
                options: Array.map(PictureType.literals, (value) => ({ value, label: formats[value] })),
              }),
              FilterOrder(
                PictureOrder.sorting(h.props.route.search),
                { added: own.added, name: own.name, size: own.size },
                false,
              ),
            ),
            Loaded(h, words, h.queries.pictures, ({ entries, next }) =>
              h.div.class("stack").children(
                Array.isReadonlyArrayNonEmpty(entries)
                  ? Several.Several(
                      h,
                      words,
                      {
                        rows: entries,
                        name: ({ name }) => name,
                        // What a text shows is looked at one by one.
                        actions:
                          isUnused &&
                          visit.may(needs) &&
                          ((chosen) => [
                            RemoveChosen(h, {
                              props: {
                                subject: Array.map(chosen, ({ id }) => id),
                                label: common.remove,
                                look: "bad",
                                doubt: {
                                  question: own.removeMany(format.count(chosen.length)),
                                  consequence: texts.catalog.consequence,
                                },
                              },
                            }),
                          ]),
                      },
                      PictureTiles(h, { props: { pictures: entries, route: h.props.route } }),
                    )
                  : Empty(h, { text: common.nothing, add }),
                Pager(h, words, before, next ?? undefined, (more) => at({ ...search, ...more })),
              ),
            ),
            PictureForms(h, {
              props: {
                route: h.props.route,
                pictures: Option.match(AsyncResult.value(h.queries.pictures), {
                  onNone: Array.empty,
                  onSome: Struct.get("entries"),
                }),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPictures.layer, GetFigures.layer, RemovePictures.layer]));
