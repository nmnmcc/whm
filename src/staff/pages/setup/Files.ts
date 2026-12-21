/** Where files are kept: on this server, or in buckets of object stores, chosen for each kind of file. */
import { Array, Schema, SchemaTransformation, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { StoreId } from "#domain/Ids";
import { type FilesView, Homes, StoreEdit, StoreInput, type StoreView } from "#domain/Stores";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "stores";

class GetFiles extends UiHttpApi.QueryService<GetFiles>()("staff/GetFiles", {
  ...queries,
  group,
  endpoint: "files",
}) {}
class AddStore extends UiHttpApi.CommandService<AddStore>()("staff/AddStore", {
  ...commands,
  group,
  endpoint: "addStore",
}) {}
class EditStore extends UiHttpApi.CommandService<EditStore>()("staff/EditStore", {
  ...commands,
  group,
  endpoint: "editStore",
}) {}
class RemoveStore extends UiHttpApi.CommandService<RemoveStore>()("staff/RemoveStore", {
  ...commands,
  group,
  endpoint: "removeStore",
}) {}
class SaveHomes extends UiHttpApi.CommandService<SaveHomes>()("staff/SaveHomes", {
  ...commands,
  group,
  endpoint: "saveHomes",
}) {}
class MoveFiles extends UiHttpApi.CommandService<MoveFiles>()("staff/MoveFiles", {
  ...commands,
  group,
  endpoint: "moveFiles",
}) {}

/** Both forms hold the same. A bucket and where in it the files lie are chosen once, and a secret is only sent to change it. */
const StoreValues = Schema.Struct({
  ...StoreEdit.fields,
  bucket: StoreInput.fields.bucket,
  prefix: StoreInput.fields.prefix,
});
type Values = typeof StoreValues.Encoded;

const AddForm = Form.make("AddForm", {
  input: StoreValues.pipe(
    Schema.decodeTo(Schema.toType(StoreInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: AddStore,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", StoreId, {
  input: StoreValues,
  command: EditStore,
  args: (values, id) => ({ params: { id }, payload: Struct.omit(values, ["bucket", "prefix"]) }),
  forget: (values) => Struct.omit(values, ["secretKey"]),
});
const HomesForm = Form.make("HomesForm", { input: Homes, command: SaveHomes, args: (payload) => ({ payload }) });

const filled = Form.filled(StoreValues);
const blank: Values = {
  name: "",
  endpoint: "",
  region: "",
  pathStyle: false,
  accessKey: "",
  bucket: "",
  prefix: "",
};

/** Where in a bucket the files lie, as the services write it. */
const placeOf = ({ bucket, prefix }: Pick<Values, "bucket" | "prefix">) => `${bucket}/${prefix}`;

const encodedHomes = Form.filled(Homes);
const homesOf = ({ kinds }: FilesView) =>
  encodedHomes(
    Array.reduce(
      kinds,
      { attachments: null, mails: null, downloads: null, pictures: null, look: null, accounts: null, portraits: null },
      (homes: Homes, { home, kind }) => ({
        ...homes,
        [kind]: home,
      }),
    ),
  );

const StoreInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  form: Fields.Parts<Values>,
  isNew: boolean,
) => {
  const fields = Fields.of(h, words, form);
  const own = setup.files;
  const { bucket, prefix, secretKey } = form.whole.value;
  return fields.form(
    fields.text(fields.cell("name"), { label: setup.name }),
    fields.text(fields.cell("endpoint"), { label: own.endpoint, hint: own.endpointHint, type: "url" }),
    fields.text(fields.cell("region"), { label: own.region, hint: own.regionHint }),
    isNew && fields.text(fields.cell("bucket"), { label: own.bucket }),
    isNew && fields.text(fields.cell("prefix"), { label: own.prefix, hint: own.prefixHint }),
    !isNew && h.p.class("faint").children(own.where(placeOf({ bucket, prefix }))),
    fields.checkbox(fields.cell("pathStyle"), { label: own.pathStyle, hint: own.pathStyleHint }),
    fields.text(fields.cell("accessKey"), { label: own.accessKey, autocomplete: "off" }),
    fields.secret(
      {
        path: "secretKey",
        value: secretKey,
        set: (typed) =>
          typed === undefined
            ? Struct.omit(form.whole.value, ["secretKey"])
            : { ...form.whole.value, secretKey: typed },
      },
      { label: own.secretKey, isStored: !isNew },
    ),
    h.p.class("faint").children(own.trial),
    fields.finish(words.messages.common.save, StaffRoute.Files.href()),
  );
};

const Menu = More.make("Menu", StoreId, {
  remove: More.doing({ command: RemoveStore, needs: "settings.delete", args: (id: StoreId) => ({ params: { id } }) }),
});
const MoveButton = Action.make("MoveButton", Schema.Null, { command: MoveFiles, args: () => ({}) });

const { Files: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Files = Html.component({
  name: "Files",
  props: Schema.Struct({ route: StaffRoute.subset(["Files"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { files: { query: GetFiles, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.files;
      const { format, messages } = words;
      const { save } = messages.common;

      return Page(h, {
        props: { title: titles.Files },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: setup.hub.about.Files }),
            Loaded(h, words, h.queries.files, (files) => {
              const { kinds, stores } = files;
              const elsewhere = Array.reduce(kinds, 0, (sum, kind) => sum + kind.elsewhere);
              const choices = Array.map(stores, ({ id, name }) => ({ value: id, label: name }));
              return h.div.class("stack stack-l").children(
                Editing(h, h.props.route.search.edit, stores, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: blank },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => StoreInputs(h, words, texts, form, true),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (store: StoreView) =>
                      EditForm(h, {
                        props: { subject: store.id, initial: filled(Struct.omit(store, ["id", "files"])) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => StoreInputs(h, words, texts, form, false),
                      }),
                  },
                }),
                Part(
                  h,
                  { title: own.homes },
                  h.p.class("faint").children(own.homesAbout),
                  HomesForm(h, {
                    props: { subject: null, initial: homesOf(files), success: own.saved },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        ...Array.map(kinds, ({ elsewhere: moving, files: held, kind }) =>
                          fields.optionalSelect(fields.cell(kind), {
                            label: messages.vocabulary.fileKind[kind],
                            hint:
                              moving === 0
                                ? own.held(format.count(held))
                                : own.moving(format.count(held), format.count(moving)),
                            options: choices,
                            none: own.here,
                          }),
                        ),
                        fields.submit(save),
                      );
                    },
                  }),
                  elsewhere > 0 &&
                    h.div
                      .class("stack")
                      .children(
                        h.p.class("faint").children(own.stuck),
                        MoveButton(h, { props: { subject: null, label: own.moveAgain, success: own.movingAgain } }),
                      ),
                ),
                Part(
                  h,
                  {
                    title: own.buckets,
                    more:
                      stores.length > 0 &&
                      Opening(h, {
                        props: {
                          label: own.add,
                          icon: "add",
                          href: StaffRoute.Files.href({ search: { edit: "new" } }),
                        },
                      }),
                  },
                  stores.length === 0
                    ? Empty(h, {
                        icon: "cloud",
                        text: own.none,
                        add: { label: own.add, href: StaffRoute.Files.href({ search: { edit: "new" } }) },
                      })
                    : Table(h, words, {
                        rows: stores,
                        key: ({ id }) => id,
                        columns: [
                          {
                            name: setup.name,
                            cell: ({ id, name }) =>
                              h.a.attr("href", StaffRoute.Files.href({ search: { edit: id } })).children(name),
                          },
                          { name: own.bucket, cell: placeOf },
                          { name: own.endpoint, cell: ({ endpoint }) => endpoint.host },
                          {
                            name: own.files,
                            isNumber: true,
                            cell: ({ files: held }) => format.count(held).text,
                          },
                          {
                            name: null,
                            cell: ({ id, name }) =>
                              Menu(h, {
                                key: id,
                                props: {
                                  subject: id,
                                  label: name,
                                  entries: [
                                    {
                                      name: "remove",
                                      label: messages.common.remove,
                                      icon: "delete",
                                      isBad: true,
                                      doubt: { question: own.question(name), consequence: own.consequence },
                                    },
                                  ],
                                },
                              }),
                          },
                        ],
                      }),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetFiles.layer,
      AddStore.layer,
      EditStore.layer,
      RemoveStore.layer,
      SaveHomes.layer,
      MoveFiles.layer,
    ]),
  );
