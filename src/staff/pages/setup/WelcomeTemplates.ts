/** Welcomes of their own for some products. */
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
import { WelcomeTemplateId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { WelcomeTemplateInput } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { DraftFields, draftLayers } from "./Drafts.ts";

const group = "mailTemplates";

class ListWelcomes extends UiHttpApi.QueryService<ListWelcomes>()("staff/ListWelcomes", {
  ...queries,
  group,
  endpoint: "welcomes",
}) {}
class AddWelcome extends UiHttpApi.CommandService<AddWelcome>()("staff/AddWelcome", {
  ...commands,
  group,
  endpoint: "addWelcome",
}) {}
class EditWelcome extends UiHttpApi.CommandService<EditWelcome>()("staff/EditWelcome", {
  ...commands,
  group,
  endpoint: "editWelcome",
}) {}
class RemoveWelcome extends UiHttpApi.CommandService<RemoveWelcome>()("staff/RemoveWelcome", {
  ...commands,
  group,
  endpoint: "removeWelcome",
}) {}

const AddForm = Form.make("AddForm", {
  input: WelcomeTemplateInput,
  command: AddWelcome,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", WelcomeTemplateId, {
  input: WelcomeTemplateInput,
  command: EditWelcome,
  args: (payload, id) => ({ params: { id }, payload }),
});
type Values = typeof WelcomeTemplateInput.Encoded;

const RemoveButton = Action.make("RemoveButton", WelcomeTemplateId, {
  command: RemoveWelcome,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const blankDraft = { subject: "", body: "{{greeting}}\n\n\n\n{{signature}}" };
const isBlank = ({ body, subject }: typeof blankDraft) => body === "" && subject === "";

const { WelcomeTemplates: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Chosen: { language: Language }, Saved: {} });

export const WelcomeTemplates = Html.component({
  name: "WelcomeTemplates",
  props: Schema.Struct({ route: StaffRoute.subset(["WelcomeTemplates"]) }),
  /** The language whose text is open, if it is not the one of the house. */
  model: Schema.Struct({ chosen: Schema.NullOr(Language) }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { welcomes: { query: ListWelcomes, args: () => ({}) } },
})
  .make({
    init: () => ({ chosen: null }),
    update: {
      Chosen: (_, { language }) => ({ chosen: language }),
      Saved: ($) => $.set({ chosen: null }).run(address.push().pipe(Command.asNoop)),
    },
    view: (h, { chosen }) => {
      const { texts, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.welcomes;
      const { common } = words.messages;
      const language = chosen ?? words.house;

      const inputs = (form: Fields.Parts<Values>) => {
        const fields = Fields.of(h, words, form);
        const drafts = fields.cell("drafts");
        const others = Struct.omit(drafts.value, [language]);
        return fields.sections(
          h.div.class("form").children(fields.text(fields.cell("name"), { label: setup.name, hint: own.nameHint })),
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
            { language, message: "ServiceWelcome" },
            fields.finish(common.save, StaffRoute.WelcomeTemplates.href()),
          ),
        );
      };

      return Page(h, {
        props: { title: titles.WelcomeTemplates },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.WelcomeTemplates.href({ search: { edit: "new" } }),
            }),
            h.p(
              own.intro,
              " ",
              h.a
                .attr("href", StaffRoute.MailTemplate.href({ params: { message: "ServiceWelcome" } }))
                .children(own.usual),
            ),
            Loaded(h, words, h.queries.welcomes, (welcomes) =>
              h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, welcomes, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: { name: "", drafts: { [words.house]: blankDraft } } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: ({ drafts, id, name }) =>
                      EditForm(h, {
                        props: { subject: id, initial: { name, drafts } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: welcomes,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: setup.name,
                      cell: ({ id, name }) =>
                        h.a.attr("href", StaffRoute.WelcomeTemplates.href({ search: { edit: id } })).children(name),
                    },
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
    Component.provide([ListWelcomes.layer, AddWelcome.layer, EditWelcome.layer, RemoveWelcome.layer, ...draftLayers]),
  );
