/** A template of the operator's own: its texts, what uses it, what it said before, and how its mails are sent. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Lines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { OwnTemplateInput } from "#domain/Templates";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Comparing, comparingLayers } from "./Comparing.ts";
import { DeliveryPart } from "./Delivery.ts";
import { draftLayers } from "./Drafts.ts";
import { TextFields } from "./OwnTemplateForm.ts";
import { EditTemplate, ListVersions, usageOf, Versions, writtenBy } from "./TemplateParts.ts";

const group = "mailTemplates";

class GetOwnTemplate extends UiHttpApi.QueryService<GetOwnTemplate>()("staff/GetOwnTemplate", {
  ...queries,
  group,
  endpoint: "getOwn",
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
    backTo: () => StaffRoute.MailTemplates.href({ search: { view: "own" } }),
  }),
});

export const OwnTemplate = Html.component({
  name: "OwnTemplate",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnTemplate"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    template: { query: GetOwnTemplate, args: ({ props: { route } }) => ({ params: route.params }) },
    versions: { query: ListVersions, args: ({ props: { route } }) => ({ params: { template: route.params.id } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup } = texts;
      const { mails, ownTemplates: own } = setup;
      const { common } = words.messages;
      const { params, search } = h.props.route;
      const { form: open, language = words.house, version: wanted } = search;
      const at = (next: typeof search) => StaffRoute.OwnTemplate.href({ params, search: { language, ...next } });
      const all = AsyncResult.all({ template: h.queries.template, versions: h.queries.versions });
      return LoadedPage(h, words, all, ({ template, versions }) => {
        const { delivery, drafts, files, id, lately, name, products, topic } = template;
        const former =
          open === "compare" ? Array.findFirst(versions, (version) => version.id === wanted) : Option.none();
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                about: Option.isSome(former) ? mails.comparing : own.topics[topic],
                actions: Option.isSome(former)
                  ? []
                  : [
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
                      }),
                    ],
              }),
              ...Option.match(former, {
                onSome: (version) => [
                  Comparing(h, {
                    key: version.id,
                    props: {
                      template: { _tag: "Own", id, name, drafts },
                      language: version.language,
                      ours: drafts[version.language] ?? { subject: "", body: "" },
                      theirs: version.draft,
                      from: {
                        ours: Option.match(
                          Array.findFirst(versions, (one) => one.language === version.language),
                          { onNone: () => "–", onSome: (one) => writtenBy(words, one) },
                        ),
                        theirs: writtenBy(words, version),
                      },
                    },
                  }),
                ],
                onNone: () => [
                  Figures(h, usageOf(h, words, texts, lately, versions)),
                  EditForm(h, {
                    props: { subject: id, initial: { name, topic, drafts } },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.sections(
                        h.div.class("form").children(fields.text(fields.cell("name"), { label: own.name })),
                        TextFields(h, texts, words, {
                          form,
                          fields,
                          language,
                          open: (chosen) => ({ href: at({ language: chosen }) }),
                        }),
                        fields.save(),
                      );
                    },
                  }),
                  Array.isReadonlyArrayNonEmpty(products) &&
                    Part(
                      h,
                      { title: own.use },
                      Lines(
                        h,
                        own.use,
                        Array.map(products, ({ id: productId, name: product, use }) => ({
                          key: `${use} ${productId}`,
                          name: words.translate(product),
                          about: own.uses[use],
                          href: visit.sees("Product")
                            ? StaffRoute.Product.href({ params: { id: productId } })
                            : undefined,
                        })),
                      ),
                    ),
                  DeliveryPart(h, {
                    props: {
                      template: id,
                      delivery,
                      files,
                      edit: at({ form: "delivery" }),
                      isOpen: open === "delivery",
                    },
                  }),
                  Versions(h, words, texts, language, versions, ({ id: version }) => at({ form: "compare", version })),
                ],
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetOwnTemplate.layer,
      ListVersions.layer,
      RemoveTemplate.layer,
      ...comparingLayers,
      ...draftLayers,
    ]),
  );
