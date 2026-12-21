import { Equal, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { OwnTemplateInput, usualDelivery } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { deliveryLayer, DeliveryPart } from "./Delivery.ts";
import { draftLayers } from "./Drafts.ts";
import { NameFields, Opened, TextFields } from "./OwnTemplateForm.ts";

const group = "mailTemplates";

class GetOwnTemplate extends UiHttpApi.QueryService<GetOwnTemplate>()("staff/GetOwnTemplate", {
  ...queries,
  group,
  endpoint: "getOwn",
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

const EditForm = Form.about("EditForm", TemplateId, {
  input: OwnTemplateInput,
  command: EditTemplate,
  args: ({ drafts, name }, id) => ({ params: { id }, payload: { name, drafts } }),
});

const Menu = More.make("Menu", TemplateId, {
  remove: More.doing({
    command: RemoveTemplate,
    needs: "settings.delete",
    args: (id: TemplateId) => ({ params: { id } }),
  }),
});

const { OwnTemplates: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Chosen: { language: Language }, Removed: {} });

export const OwnTemplate = Html.component({
  name: "OwnTemplate",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnTemplate"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { template: { query: GetOwnTemplate, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => ({ language: null }),
    update: {
      Chosen: (_, { language }) => ({ language }),
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
    },
    view: (h, { language }) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup } = texts;
      const { common } = words.messages;
      return LoadedPage(h, words, h.queries.template, ({ delivery, drafts, files, id, name, topic }) =>
        Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                about: setup.ownTemplates.topics[topic],
                actions: [
                  Menu(h, {
                    props: {
                      subject: id,
                      entries: [
                        {
                          name: "remove",
                          label: common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: catalog.question(name), consequence: catalog.consequence },
                        },
                      ],
                    },
                    onEmit: { Done: () => Message.Removed() },
                  }),
                ],
              }),
              EditForm(h, {
                props: { subject: id, initial: { name, topic, drafts } },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.sections(
                    NameFields(h, texts, fields, false),
                    TextFields(h, texts, words, {
                      form,
                      fields,
                      language: language ?? words.house,
                      onSelect: (chosen) => Message.Chosen({ language: chosen }),
                    }),
                    fields.submit(common.save),
                  );
                },
              }),
              DeliveryPart(h, texts, words, {
                template: id,
                delivery,
                files,
                limits: visit.site.files.messages,
                isOpen: files.length > 0 || !Equal.equals(delivery, usualDelivery),
              }),
            ),
        }),
      );
    },
  })
  .pipe(
    Component.provide([GetOwnTemplate.layer, EditTemplate.layer, RemoveTemplate.layer, ...draftLayers, deliveryLayer]),
  );
