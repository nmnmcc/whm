/** The pictures that the texts of the operator can show. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { PictureRoute } from "#components/Pictures";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { PictureId } from "#domain/Ids";
import { markOf } from "#domain/Pictures";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListPictures, PictureForm } from "./PictureForm.ts";

class RemovePicture extends UiHttpApi.CommandService<RemovePicture>()("staff/RemovePicture", {
  ...commands,
  group: "staffContent",
  endpoint: "removePicture",
}) {}

const RemoveButton = Action.make("RemoveButton", PictureId, {
  command: RemovePicture,
  args: (id) => ({ params: { id } }),
});

export const Pictures = Html.component({
  name: "Pictures",
  props: Schema.Struct({ route: StaffRoute.subset(["Pictures"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { pictures: { query: ListPictures, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { articles, pictures: own } = texts.content;
      return Page(h, {
        props: { title: texts.titles.Pictures },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.div.class("card").children(PictureForm(h, {})),
            Loaded(h, words, h.queries.pictures, (pictures) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: pictures.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.picture,
                      cell: ({ id, name }) =>
                        h.a.attrs({ href: PictureRoute.Picture.href({ params: { id } }), rel: "external" }).children(
                          h.img.attrs({
                            src: PictureRoute.Picture.href({ params: { id } }),
                            alt: "",
                            height: "60",
                            loading: "lazy",
                          }),
                          " ",
                          name,
                        ),
                    },
                    {
                      name: own.mark,
                      needsName: true,
                      cell: (picture) => Copyable(h, { key: picture.id, props: { text: markOf(picture) } }),
                    },
                    {
                      name: own.size,
                      isNumber: true,
                      needsName: true,
                      cell: ({ size }) => words.format.fileSize(size),
                    },
                    { name: own.added, needsName: true, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: words.messages.common.remove,
                            look: "plain",
                            doubt: { question: articles.question(name), consequence: own.consequence },
                          },
                        }),
                    },
                  ],
                }),
                Pager(h, words, h.props.route.search.before, nextOf(pictures), (search) =>
                  StaffRoute.Pictures.href({ search }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPictures.layer, RemovePicture.layer]));
