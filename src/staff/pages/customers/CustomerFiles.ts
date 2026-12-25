/** Files that staff keep with an account, such as a contract, and those that its customer has sent. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Files, packing, SomeEnclosures } from "#components/Files";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { serviceChoice, serviceChoices } from "#components/ServiceChoices";
import { Day, Moment } from "#components/Show";
import { FileBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { FileInput } from "#domain/CustomerFiles";
import { CustomerFileId, CustomerId } from "#domain/Ids";
import type { ServiceEntry } from "#domain/Services";
import { addressIn } from "#domain/Site";
import { FileStanding } from "#domain/Vocabulary";

import { addresses, commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ServicesOf } from "../support/ServicesOf.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { ListCustomerServices } from "./Records.ts";

const pack = packing(FileInput);

class ListFiles extends UiHttpApi.QueryService<ListFiles>()("staff/ListAccountFiles", {
  ...queries,
  group: "customerFiles",
  endpoint: "list",
}) {}
class AddFile extends UiHttpApi.CommandService<AddFile>()("staff/AddAccountFile", {
  ...commands,
  group: "customerFiles",
  endpoint: "add",
  args: { id: CustomerId, input: FileInput, files: Files },
  request: ({ files, id, input }) => ({ params: { id }, payload: pack(input, files) }),
}) {}
class EditFile extends UiHttpApi.CommandService<EditFile>()("staff/EditAccountFile", {
  ...commands,
  group: "customerFiles",
  endpoint: "edit",
}) {}
class RemoveFile extends UiHttpApi.CommandService<RemoveFile>()("staff/RemoveAccountFile", {
  ...commands,
  group: "customerFiles",
  endpoint: "remove",
}) {}

const Place = Schema.Struct({ id: CustomerId, fileId: CustomerFileId });

const AddForm = Form.about("AddFileForm", CustomerId, {
  input: Schema.Struct({ file: FileInput, enclosures: SomeEnclosures }),
  command: AddFile,
  args: ({ enclosures, file }, id) => ({ id, input: file, files: enclosures.files }),
});
const EditForm = Form.about("EditFileForm", Place, {
  input: FileInput,
  command: EditFile,
  args: (payload, params) => ({ params, payload }),
});
const filled = Form.filled(FileInput);

const RemoveButton = Action.make("RemoveFileButton", Place, {
  command: RemoveFile,
  args: (params) => ({ params }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerFiles: address } = Router.navigable(StaffRoute);

export const CustomerFiles = Html.component({
  name: "CustomerFiles",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerFiles"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    files: { query: ListFiles, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const own = texts.customers.files;
      const { params, search } = h.props.route;
      const back = StaffRoute.CustomerFiles.href({ params });

      const about = <Whole extends object>(
        fields: Fields.Fields<typeof Message.Type, Whole>,
        cell: Form.Cell<typeof FileInput.Encoded, Whole>,
        services: ReadonlyArray<ServiceEntry>,
      ) => [
        fields.text(Form.at(cell, "title"), { label: own.title }),
        fields.select(Form.at(cell, "standing"), {
          label: own.state,
          options: Array.map(FileStanding.literals, (value) => ({ value, label: vocabulary.fileStanding[value] })),
        }),
        cell.value.standing === "to_sign" && fields.optionalDay(Form.at(cell, "signBy"), { label: own.signBy }),
        Array.isReadonlyArrayNonEmpty(services) &&
          fields.optionalSelect(Form.at(cell, "serviceId"), {
            label: common.project.service,
            options: serviceChoices(words, services),
          }),
      ];

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerFiles", (customer) =>
        Loaded(h, words, h.queries.files, (files) =>
          h.div.class("stack").children(
            h.div.class("row").children(
              Opening(h, {
                props: {
                  label: own.add,
                  href: StaffRoute.CustomerFiles.href({ params, search: { edit: "new" } }),
                  look: "main",
                  icon: "upload",
                },
              }),
            ),
            Editing(h, search.edit, files, {
              adding: {
                title: own.add,
                form: () =>
                  AddForm(h, {
                    props: {
                      subject: customer.id,
                      success: own.added,
                      initial: {
                        file: { title: "", standing: "internal", signBy: null, serviceId: null },
                        enclosures: { files: [], limits: visit.site.files.downloads },
                      },
                    },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return ServicesOf(h, {
                        props: { chosen: customer.id },
                        view: ({ services }) =>
                          fields.form(
                            fields.files(fields.cell("enclosures"), { label: own.file }),
                            ...about(fields, fields.cell("file"), services),
                            fields.finish(common.save, back),
                          ),
                      });
                    },
                  }),
              },
              changing: {
                title: own.edit,
                form: (file) =>
                  EditForm(h, {
                    props: {
                      subject: { id: customer.id, fileId: file.id },
                      initial: filled({ ...file, serviceId: file.service?.id ?? null }),
                    },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return ServicesOf(h, {
                        props: { chosen: customer.id },
                        view: ({ services }) =>
                          fields.form(...about(fields, form.whole, services), fields.finish(common.save, back)),
                      });
                    },
                  }),
              },
            }),
            Table(h, words, {
              rows: files,
              key: ({ id }) => id,
              empty: { text: own.empty, add: null },
              columns: [
                {
                  name: own.title,
                  cell: ({ id, name, size, title }) =>
                    h.div(
                      h.a
                        .attrs({
                          href: addressIn(
                            visit.site,
                            addresses.customerFiles.download({ params: { id: customer.id, fileId: id } }),
                          ),
                          rel: "external",
                          download: "",
                        })
                        .children(title),
                      h.div.class("faint small").children(`${name} · ${words.format.fileSize(size)}`),
                    ),
                },
                {
                  name: common.project.service,
                  cell: ({ service }) => (service === null ? null : serviceChoice(words, service).label),
                },
                {
                  name: own.state,
                  cell: ({ signBy, standing }) =>
                    h.div(
                      FileBadge(h, words, standing),
                      signBy !== null && h.div.class("faint small").children(Day(h, words, signBy)),
                    ),
                },
                {
                  name: own.addedBy,
                  cell: ({ author, createdAt }) =>
                    h.div(Moment(h, words, createdAt), author !== null && h.div.class("faint small").children(author)),
                },
                {
                  name: null,
                  cell: ({ id, title }) =>
                    h.div.class("row").children(
                      visit.may("customers.change") &&
                        LinkButton(h, {
                          label: common.edit,
                          look: "text",
                          href: StaffRoute.CustomerFiles.href({ params, search: { edit: id } }),
                        }),
                      RemoveButton(h, {
                        key: id,
                        props: {
                          subject: { id: customer.id, fileId: id },
                          label: common.remove,
                          look: "text",
                          doubt: { question: own.question(title), consequence: own.consequence },
                        },
                      }),
                    ),
                },
              ],
            }),
          ),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      ListCustomerServices.layer,
      ListFiles.layer,
      AddFile.layer,
      EditFile.layer,
      RemoveFile.layer,
    ]),
  );
