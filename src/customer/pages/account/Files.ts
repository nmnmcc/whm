/** The files of the account, such as a contract: those that staff share with its people, and those that they send. */
import { Array, flow, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Files as Chosen, packing, SomeEnclosures } from "#components/Files";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { serviceChoices } from "#components/ServiceChoices";
import { Day } from "#components/Show";
import { FileBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { yearOf } from "#domain/CalendarDate";
import { OwnFileFilter, OwnFileInput, type OwnFileView } from "#domain/CustomerFiles";
import { typeOf } from "#domain/Files";
import { CustomerFileId } from "#domain/Ids";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { serviceTitle } from "./MailMatter.ts";
import { MailViews, SumUpMails } from "./MailViews.ts";

const pack = packing(OwnFileInput);

class ListFiles extends UiHttpApi.QueryService<ListFiles>()("customer/ListFiles", {
  ...queries,
  group: "ownFiles",
  endpoint: "list",
}) {}
class ListServices extends UiHttpApi.QueryService<ListServices>()("customer/ListServicesOfFiles", {
  ...queries,
  group: "services",
  endpoint: "list",
}) {}
class SendFile extends UiHttpApi.CommandService<SendFile>()("customer/SendFile", {
  ...commands,
  group: "ownFiles",
  endpoint: "send",
  args: { input: OwnFileInput, files: Chosen },
  request: ({ files, input }) => ({ payload: pack(input, files) }),
}) {}

const { serviceId } = OwnFileInput.fields;
const SendForm = Form.about("SendFileForm", Schema.NullOr(CustomerFileId), {
  input: Schema.Struct({ enclosures: SomeEnclosures, serviceId }),
  command: SendFile,
  args: ({ enclosures, ...input }, answersId) => ({ input: { ...input, answersId }, files: enclosures.files }),
  isOnceOnly: true,
});

/** `PDF` for `contract.pdf`. */
const typeName = flow(typeOf, Option.match({ onNone: () => null, onSome: flow(String.slice(1), String.toUpperCase) }));

const isMeant = ({ search = "", standing, year }: OwnFileFilter, dayOf: (file: OwnFileView) => string) => {
  const wanted = String.toLowerCase(search);
  return (file: OwnFileView): boolean =>
    Array.some([file.title, file.name], (name) => String.includes(wanted)(String.toLowerCase(name))) &&
    (standing === undefined || file.standing === standing) &&
    (year === undefined || dayOf(file) === year);
};

const Message = UiSchema.TaggedEnum({ Sent: {} });

const { Files: address } = Router.navigable(CustomerRoute);

export const Files = Html.component({
  name: "Files",
  props: Schema.Struct({ route: CustomerRoute.subset(["Files"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    summary: { query: SumUpMails, args: () => ({}) },
    files: { query: ListFiles, args: () => ({}) },
    services: {
      query: ListServices,
      args: ({ props, reads: { visit } }) =>
        props.route.search.edit === "new" && visit.session !== null && mayAccess(visit.session, "services")
          ? { query: {} }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Sent: ($) => $.run(address.push({ search: Struct.omit($.props.route.search, ["edit"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { files: own } = texts.account;
      const { edit, ...filter } = h.props.route.search;
      const yearWhen = ({ createdAt }: OwnFileView) => yearOf(words.format.dayOf(createdAt));
      const files = Option.getOrElse(AsyncResult.value(h.queries.files), Array.empty);
      const hrefOf = (id: typeof edit) => CustomerRoute.Files.href({ search: { ...filter, ...(id && { edit: id }) } });
      const linkTo = (id: CustomerFileId) =>
        h.a.attrs({
          href: addressIn(visit.site, addresses.ownFiles.download({ params: { id } })),
          rel: "external",
          download: "",
        });

      const sending = (answersId: CustomerFileId | null) =>
        SendForm(h, {
          props: {
            subject: answersId,
            success: own.sent,
            initial: {
              serviceId: null,
              enclosures: { files: [], limits: { ...visit.site.files.messages, most: 1 } },
            },
          },
          onEmit: { Sent: () => Message.Sent() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const services = serviceChoices(
              words,
              Option.match(AsyncResult.value(h.queries.services), {
                onNone: Array.empty,
                onSome: ({ entries }) => entries,
              }),
            );
            return fields.form(
              fields.files(fields.cell("enclosures"), { label: own.file }),
              answersId === null &&
                Array.isReadonlyArrayNonEmpty(services) &&
                fields.optionalSelect(fields.cell("serviceId"), { label: own.about, options: services }),
              fields.finish(own.upload, hrefOf(undefined)),
            );
          },
        });

      return Page(h, {
        props: { title: texts.titles.Mails, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, { props: { label: own.upload, href: hrefOf("new"), look: "main", icon: "upload" } }),
              ],
            }),
            MailViews(h, h.reads, h.queries.summary, "files"),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterChoice({
                label: common.payMethods.year,
                name: "year",
                value: filter.year,
                options: Array.map(Array.dedupe(Array.map(files, yearWhen)), (value) => ({ value, label: value })),
              }),
              FilterChoice({
                label: own.state,
                name: "standing",
                value: filter.standing,
                options: Array.map(OwnFileFilter.fields.standing.schema.literals, (value) => ({
                  value,
                  label: vocabulary.fileStanding[value],
                })),
              }),
            ),
            Editing(
              h,
              edit,
              Array.filter(files, ({ standing }) => standing === "to_sign"),
              {
                adding: { title: own.upload, form: () => sending(null) },
                changing: { title: own.uploadSigned, form: ({ id }) => sending(id) },
              },
            ),
            Loaded(h, words, h.queries.files, (all) => {
              const found = Array.filter(all, isMeant(filter, yearWhen));
              return Table(h, words, {
                rows: found,
                key: ({ id }) => id,
                empty: { text: Struct.keys(filter).length > 0 ? common.notFound : own.empty, add: null },
                columns: [
                  { name: own.file, cell: ({ id, title }) => linkTo(id).children(title) },
                  {
                    name: own.about,
                    cell: ({ service }) => (service === null ? null : serviceTitle(words, service)),
                  },
                  { name: own.type, isShort: true, cell: ({ name }) => typeName(name) },
                  { name: own.size, isNumber: true, cell: ({ size }) => words.format.fileSize(size) },
                  { name: own.added, cell: ({ createdAt }) => Day(h, words, words.format.dayOf(createdAt)) },
                  { name: own.until, cell: ({ signBy }) => (signBy === null ? null : Day(h, words, signBy)) },
                  {
                    name: own.state,
                    isShort: true,
                    isBeside: true,
                    cell: ({ standing }) => (standing === "shared" ? null : FileBadge(h, words, standing)),
                  },
                  {
                    name: null,
                    cell: ({ id, standing }) =>
                      h.div
                        .class("row")
                        .children(
                          linkTo(id).children(own.download),
                          standing === "to_sign" &&
                            LinkButton(h, { label: own.upload, look: "text", href: hrefOf(id) }),
                        ),
                  },
                ],
              });
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([SumUpMails.layer, ListFiles.layer, ListServices.layer, SendFile.layer]));
