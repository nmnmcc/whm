/** The forms for a file that customers can have, which stand in front of the list of the files. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import type { CategoryRecord } from "#domain/Content";
import { DownloadInput } from "#domain/Downloads";
import { DownloadId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProductGroups, ListProducts } from "../catalog/Parts.ts";
import { DownloadFields, goodsIn, Input } from "./DownloadFields.ts";
import { ListCategories } from "./Sections.ts";

const pack = packing(DownloadInput);

class GetDownload extends UiHttpApi.QueryService<GetDownload>()("staff/GetDownload", {
  ...queries,
  group: "staffContent",
  endpoint: "download",
}) {}
class AddDownload extends UiHttpApi.CommandService<AddDownload>()("staff/AddDownload", {
  ...commands,
  group: "staffContent",
  endpoint: "addDownload",
  args: { input: DownloadInput, files: Files },
  request: ({ files, input }) => ({ payload: pack(input, files) }),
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

const AddForm = Form.make("AddForm", {
  input: Input,
  command: AddDownload,
  args: ({ download, enclosures }) => ({ input: download, files: enclosures.files }),
});
const EditForm = Form.about("EditForm", DownloadId, {
  input: Input,
  command: EditDownload,
  args: ({ download, enclosures }, id) => ({ params: { id }, input: download, files: enclosures.files }),
});
const filled = Form.filled(DownloadInput);

const RemoveButton = Action.make("RemoveButton", DownloadId, {
  command: RemoveDownload,
  needs: "content.delete",
  args: (id) => ({ params: { id } }),
  backTo: () => StaffRoute.Downloads.href(),
});

/** The category of a new file, if there is only one that it can have. */
const only = (categories: ReadonlyArray<CategoryRecord>) =>
  categories.length === 1 ? Array.join(Array.map(categories, Struct.get("id")), "") : "";

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Downloads: address } = Router.navigable(StaffRoute);

const mayChoose = (visit: { readonly may: (need: "catalog") => boolean }, edit: string | undefined) =>
  edit !== undefined && visit.may("catalog") ? {} : undefined;

export const DownloadForms = Html.component({
  name: "DownloadForms",
  props: Schema.Struct({ route: StaffRoute.subset(["Downloads"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    download: {
      query: GetDownload,
      args: ({
        props: {
          route: {
            search: { edit },
          },
        },
      }) => (edit === undefined || edit === "new" ? undefined : { params: { id: edit } }),
    },
    categories: { query: ListCategories, args: () => ({}) },
    groups: {
      query: ListProductGroups,
      args: ({ props, reads: { visit } }) => mayChoose(visit, props.route.search.edit),
    },
    products: { query: ListProducts, args: ({ props, reads: { visit } }) => mayChoose(visit, props.route.search.edit) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ search: Struct.omit($.props.route.search, ["edit"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { articles, categories: sections, downloads: own } = texts.content;
      const { edit, ...search } = h.props.route.search;
      const { groups, products } = h.queries;
      const shared = { goods: goodsIn({ groups, products }), back: StaffRoute.Downloads.href({ search }) };
      const enclosures = { files: [], limits: visit.site.files.downloads };
      const onEmit = { Sent: () => Message.Saved() };

      const adding = (categories: ReadonlyArray<CategoryRecord>) =>
        Array.isReadonlyArrayEmpty(categories)
          ? h.p
              .class("notice row")
              .children(
                articles.noCategories,
                h.a.attr("href", StaffRoute.Articles.href({ search: { edit: "new" } })).children(sections.add),
              )
          : AddForm(h, {
              props: {
                subject: null,
                initial: {
                  download: {
                    categoryId: only(categories),
                    title: {},
                    body: {},
                    access: { _tag: "Everyone" },
                    position: 0,
                    url: null,
                  },
                  enclosures,
                },
              },
              onEmit,
              view: (form) => DownloadFields(h, h.reads, form, { ...shared, categories, known: null }),
            });

      const changing = (categories: ReadonlyArray<CategoryRecord>) =>
        Loaded(h, words, h.queries.download, (download) =>
          EditForm(h, {
            key: download.id,
            props: { subject: download.id, initial: { download: filled(download), enclosures } },
            onEmit,
            view: (form) =>
              DownloadFields(
                h,
                h.reads,
                form,
                { ...shared, categories, known: download },
                RemoveButton(h, {
                  props: {
                    subject: download.id,
                    label: words.messages.common.remove,
                    look: "text",
                    doubt: {
                      question: texts.catalog.question(words.translate(download.title)),
                      consequence: texts.catalog.consequence,
                    },
                  },
                }),
              ),
          }),
        );

      return Front(h, {
        props: { name: "edit", title: edit === undefined ? null : edit === "new" ? own.add : own.edit },
        slots: {
          form: h.div
            .key(edit ?? "none")
            .children(
              edit !== undefined &&
                Loaded(h, words, h.queries.categories, (known) => (edit === "new" ? adding(known) : changing(known))),
            ),
        },
      });
    },
  })
  .pipe(
    Component.provide([
      GetDownload.layer,
      ListCategories.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      AddDownload.layer,
      EditDownload.layer,
      RemoveDownload.layer,
    ]),
  );
