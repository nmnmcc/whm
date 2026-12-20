/** Templates of the operator's own, for mails that staff write by hand, and to welcome the customers of some products. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { Topic } from "#domain/Message";
import { OwnTemplateInput } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { deliveryLayer, DeliveryPart } from "./Delivery.ts";
import { blankDraft, DraftFields, draftLayers } from "./Drafts.ts";

const group = "mailTemplates";

export class ListOwnTemplates extends UiHttpApi.QueryService<ListOwnTemplates>()("staff/ListOwnTemplates", {
  ...queries,
  group,
  endpoint: "own",
}) {}
class AddTemplate extends UiHttpApi.CommandService<AddTemplate>()("staff/AddTemplate", {
  ...commands,
  group,
  endpoint: "add",
}) {}
class EditTemplate extends UiHttpApi.CommandService<EditTemplate>()("staff/EditTemplate", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class RemoveTemplate extends UiHttpApi.CommandService<RemoveTemplate>()("staff/RemoveTemplate", {
  ...commands,
  group,
  endpoint: "remove",
}) {}

const AddForm = Form.make("AddForm", {
  input: OwnTemplateInput,
  command: AddTemplate,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", TemplateId, {
  input: OwnTemplateInput,
  command: EditTemplate,
  args: ({ drafts, name }, id) => ({ params: { id }, payload: { name, drafts } }),
});
type Values = typeof OwnTemplateInput.Encoded;

const RemoveButton = Action.make("RemoveButton", TemplateId, {
  command: RemoveTemplate,
  args: (id) => ({ params: { id } }),
});

const isBlank = ({ body, subject }: typeof blankDraft) => body === "" && subject === "";

const { OwnTemplates: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Chosen: { language: Language }, Saved: {} });

export const OwnTemplates = Html.component({
  name: "OwnTemplates",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnTemplates"]) }),
  /** The language whose text is open, if it is not the one of the house. */
  model: Schema.Struct({ chosen: Schema.NullOr(Language) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { templates: { query: ListOwnTemplates, args: () => ({}) } },
})
  .make({
    init: () => ({ chosen: null }),
    update: {
      Chosen: (_, { language }) => ({ chosen: language }),
      Saved: ($) => $.set({ chosen: null }).run(address.push().pipe(Command.asNoop)),
    },
    view: (h, { chosen }) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.ownTemplates;
      const { common } = words.messages;
      const language = chosen ?? words.house;

      const topics = Array.map(Topic.literals, (value) => ({ value, label: own.topics[value] }));

      const inputs = (form: Fields.Parts<Values>, isNew: boolean) => {
        const fields = Fields.of(h, words, form);
        const drafts = fields.cell("drafts");
        const others = Struct.omit(drafts.value, [language]);
        return form.root(h.form.class("stack")).children(
          h.div
            .class("form")
            .children(
              fields.text(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
              isNew && fields.select(fields.cell("topic"), { label: own.topic, hint: own.topicHint, options: topics }),
            ),
          h.div
            .class("row")
            .attrs({ role: "group", "aria-label": common.language })
            .children(
              ...Array.map(Language.literals, (each) =>
                h.button
                  .key(each)
                  .class("button button-small")
                  .attrs({ type: "button", lang: each, "aria-pressed": each === language ? "true" : "false" })
                  .on("click", Message.Chosen({ language: each }))
                  .children(
                    endonyms[each],
                    // What is wrong would not be seen otherwise.
                    each !== language &&
                      form.problem(`${drafts.path}.${each}`) !== undefined &&
                      Badge(h, "bad", catalog.options.incomplete),
                  ),
              ),
            ),
          h.p.class("field-hint").children(own.blankHint),
          DraftFields(
            h,
            texts,
            fields,
            {
              path: `${drafts.path}.${language}`,
              value: drafts.value[language] ?? { subject: "", body: "" },
              // A language without a text is left out, but one of them has to have one.
              set: (draft) =>
                drafts.set(
                  isBlank(draft) && Struct.keys(others).length > 0 ? others : { ...others, [language]: draft },
                ),
            },
            { language, purpose: form.whole.value.topic },
            fields.finish(common.save, StaffRoute.OwnTemplates.href()),
          ),
        );
      };

      return Page(h, {
        props: { title: titles.OwnTemplates },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.OwnTemplates.href({ search: { edit: "new" } }),
            }),
            h.p(
              own.intro,
              " ",
              h.a
                .attr("href", StaffRoute.MailTemplate.href({ params: { message: "ServiceWelcome" } }))
                .children(own.usual),
            ),
            Loaded(h, words, h.queries.templates, (templates) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, templates, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: { name: "", topic: "Customer", drafts: { [words.house]: blankDraft } },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, true),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: ({ delivery, drafts, files, id, name, topic }) =>
                      h.div.class("stack").children(
                        EditForm(h, {
                          props: { subject: id, initial: { name, topic, drafts } },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(form, false),
                        }),
                        DeliveryPart(h, texts, words, {
                          template: id,
                          delivery,
                          files,
                          limits: visit.site.files.messages,
                        }),
                      ),
                  },
                }),
                Table(h, words, {
                  rows: templates,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.OwnTemplates.href({ search: { edit: id } })).children(name),
                    },
                    { name: own.topic, cell: ({ topic }) => own.topics[topic] },
                    {
                      name: own.languages,
                      cell: ({ drafts }) => words.format.list(Array.map(Struct.keys(drafts), (each) => endonyms[each])),
                    },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "plain",
                            doubt: { question: catalog.question(name), consequence: catalog.consequence },
                          },
                        }),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListOwnTemplates.layer,
      AddTemplate.layer,
      EditTemplate.layer,
      RemoveTemplate.layer,
      ...draftLayers,
      deliveryLayer,
    ]),
  );
