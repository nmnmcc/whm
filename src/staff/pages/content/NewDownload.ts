/** Where a file that customers can have begins. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { DownloadInput } from "#domain/Downloads";
import { DownloadId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListAddons, ListProductGroups, ListProducts } from "../catalog/Parts.ts";
import { DownloadFields, goodsIn, Input } from "./DownloadFields.ts";
import { ListCategories } from "./Sections.ts";

const pack = packing(DownloadInput);

class AddDownload extends UiHttpApi.CommandService<AddDownload>()("staff/AddDownload", {
  ...commands,
  group: "staffContent",
  endpoint: "addDownload",
  args: { input: DownloadInput, files: Files },
  request: ({ files, input }) => ({ payload: pack(input, files) }),
}) {}

const AddForm = Form.make("AddForm", {
  input: Input,
  command: AddDownload,
  args: ({ download, enclosures }) => ({ input: download, files: enclosures.files }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: DownloadId } });

const { Download: address } = Router.navigable(StaffRoute);

export const NewDownload = Html.component({
  name: "NewDownload",
  props: Schema.Struct({ route: StaffRoute.subset(["NewDownload"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    categories: { query: ListCategories, args: () => ({}) },
    groups: { query: ListProductGroups, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
    products: { query: ListProducts, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
    addons: { query: ListAddons, args: ({ reads: { visit } }) => (visit.may("catalog") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { articles, categories: sections } = texts.content;
      const { addons, groups, products } = h.queries;
      return Page(h, {
        props: { title: texts.titles.NewDownload },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.categories, (categories) =>
              Array.isReadonlyArrayEmpty(categories)
                ? h.p
                    .class("notice row")
                    .children(
                      articles.noCategories,
                      h.a.attr("href", StaffRoute.Categories.href({ search: { edit: "new" } })).children(sections.add),
                    )
                : AddForm(h, {
                    props: {
                      subject: null,
                      initial: {
                        download: {
                          categoryId: categories.length === 1 ? (categories[0]?.id ?? "") : "",
                          title: {},
                          body: {},
                          access: { _tag: "Everyone" },
                          position: 0,
                          url: null,
                        },
                        enclosures: { files: [], limits: visit.site.files.downloads },
                      },
                    },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    view: (form) =>
                      DownloadFields(h, h.reads, form, {
                        categories,
                        goods: goodsIn({ addons, groups, products }),
                        stored: null,
                        back: StaffRoute.Downloads.href(),
                      }),
                  }),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListCategories.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      ListAddons.layer,
      AddDownload.layer,
    ]),
  );
