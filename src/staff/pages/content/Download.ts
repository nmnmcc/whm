/** A file that customers can have, for those who offer it. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { DownloadInput } from "#domain/Downloads";
import { DownloadId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListAddons, ListProductGroups, ListProducts } from "../catalog/Parts.ts";
import { DownloadFields, goodsIn, Input } from "./DownloadFields.ts";
import { ListCategories } from "./Sections.ts";

const pack = packing(DownloadInput);

class GetDownload extends UiHttpApi.QueryService<GetDownload>()("staff/GetDownload", {
  ...queries,
  group: "staffContent",
  endpoint: "download",
}) {}
class EditDownload extends UiHttpApi.CommandService<EditDownload>()("staff/EditDownload", {
  ...commands,
  group: "staffContent",
  endpoint: "editDownload",
  args: { params: Schema.Struct({ id: DownloadId }), input: DownloadInput, files: Files },
  request: ({ files, input, params }) => ({ params, payload: pack(input, files) }),
}) {}
class RemoveDownload extends UiHttpApi.CommandService<RemoveDownload>()("staff/RemoveDownload", {
  ...commands,
  group: "staffContent",
  endpoint: "removeDownload",
}) {}

const EditForm = Form.about("EditForm", DownloadId, {
  input: Input,
  command: EditDownload,
  args: ({ download, enclosures }, id) => ({ params: { id }, input: download, files: enclosures.files }),
  // It is there now, and need not be sent again.
  forget: (values) => ({ ...values, enclosures: { ...values.enclosures, files: [] } }),
});
const filled = Form.filled(DownloadInput);

const RemoveButton = Action.make("RemoveButton", DownloadId, {
  command: RemoveDownload,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Removed: {} });

const { Downloads: address } = Router.navigable(StaffRoute);

export const Download = Html.component({
  name: "Download",
  props: Schema.Struct({ route: StaffRoute.subset(["Download"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    download: { query: GetDownload, args: ({ props }) => ({ params: props.route.params }) },
    categories: { query: ListCategories, args: () => ({}) },
    groups: { query: ListProductGroups, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
    products: { query: ListProducts, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
    addons: { query: ListAddons, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { articles, downloads: own } = texts.content;
      const { addons, groups, products } = h.queries;
      return LoadedPage(h, words, h.queries.download, (download) => {
        const { downloads, file, id, title, updatedAt, url } = download;
        const name = words.translate(title);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              h.div.class("beside").children(
                Loaded(h, words, h.queries.categories, (categories) =>
                  EditForm(h, {
                    props: {
                      subject: id,
                      initial: {
                        download: filled(download),
                        enclosures: { files: [], limits: visit.site.files.downloads },
                      },
                    },
                    view: (form) =>
                      DownloadFields(h, h.reads, form, {
                        categories,
                        goods: goodsIn({ addons, groups, products }),
                        stored: file?.name ?? null,
                        back: StaffRoute.Downloads.href(),
                      }),
                  }),
                ),
                h.aside.class("stack").children(
                  h.div.class("card").children(
                    Facts(h, [
                      [
                        own.file,
                        file === null
                          ? url !== null && h.a.attr("href", url.href).children(url.href)
                          : `${file.name}, ${words.format.fileSize(file.size)}`,
                      ],
                      [own.downloads, words.format.number(downloads)],
                      [articles.changed, Moment(h, words, updatedAt)],
                    ]),
                  ),
                  RemoveButton(h, {
                    props: {
                      subject: id,
                      label: words.messages.common.remove,
                      look: "bad",
                      doubt: { question: articles.question(name), consequence: own.consequence },
                    },
                    onEmit: { Done: () => Message.Removed() },
                  }),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetDownload.layer,
      ListCategories.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      ListAddons.layer,
      EditDownload.layer,
      RemoveDownload.layer,
    ]),
  );
