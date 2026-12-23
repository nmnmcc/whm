/** The news that the operator publishes. */
import { DateTime, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Status, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { AnnouncementInput } from "#domain/Content";
import { AnnouncementId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListPictures, newestOf, picturesIn } from "./PictureForm.ts";

class ListAnnouncements extends UiHttpApi.QueryService<ListAnnouncements>()("staff/ListAnnouncements", {
  ...queries,
  group: "staffContent",
  endpoint: "announcements",
}) {}
class AddAnnouncement extends UiHttpApi.CommandService<AddAnnouncement>()("staff/AddAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "addAnnouncement",
}) {}
class EditAnnouncement extends UiHttpApi.CommandService<EditAnnouncement>()("staff/EditAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "editAnnouncement",
}) {}
class RemoveAnnouncement extends UiHttpApi.CommandService<RemoveAnnouncement>()("staff/RemoveAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "removeAnnouncement",
}) {}

const AddForm = Form.make("AddForm", {
  input: AnnouncementInput,
  command: AddAnnouncement,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", AnnouncementId, {
  input: AnnouncementInput,
  command: EditAnnouncement,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(AnnouncementInput);

const RemoveButton = Action.make("RemoveButton", AnnouncementId, {
  command: RemoveAnnouncement,
  needs: "content.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Announcements: address } = Router.navigable(StaffRoute);

export const Announcements = Html.component({
  name: "Announcements",
  props: Schema.Struct({ route: StaffRoute.subset(["Announcements"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    announcements: {
      query: ListAnnouncements,
      args: ({ props: { route } }) => ({ query: route.search }),
    },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { announcements: own, articles } = texts.content;
      const { before, edit } = h.props.route.search;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof AnnouncementInput.Encoded>) =>
        fields.form(
          fields.translated(fields.cell("title"), { label: own.title }),
          fields.translated(fields.cell("body"), {
            label: own.body,
            hint: articles.bodyHint,
            rows: 8,
            markdown: picturesIn(texts, words, newestOf(h.queries.pictures)),
          }),
          fields.moment(fields.cell("publishedAt"), { label: own.publishedAt }),
          fields.checkbox(fields.cell("published"), { label: own.published }),
          fields.finish(common.save, StaffRoute.Announcements.href()),
        );

      const add = {
        label: own.add,
        href: StaffRoute.Announcements.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.Announcements },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.announcements, (announcements) =>
              h.div.class("stack").children(
                Editing(h, edit, announcements.entries, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: { title: {}, body: {}, published: true, publishedAt: words.openedAt },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (announcement) =>
                      EditForm(h, {
                        props: { subject: announcement.id, initial: filled(announcement) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: announcements.entries,
                  key: ({ id }) => id,
                  empty: { add },
                  columns: [
                    {
                      name: own.title,
                      cell: ({ id, title }) =>
                        h.a
                          .attr("href", StaffRoute.Announcements.href({ search: { edit: id } }))
                          .children(words.translate(title)),
                    },
                    {
                      name: own.state,
                      cell: ({ published, publishedAt }) =>
                        !published
                          ? Status(h, "quiet", own.draft)
                          : DateTime.isGreaterThan(publishedAt, words.openedAt)
                            ? Status(h, "warn", own.planned)
                            : Status(h, "good", own.public),
                    },
                    { name: own.publishedAt, cell: ({ publishedAt }) => Moment(h, words, publishedAt) },
                    {
                      name: null,
                      cell: ({ id, title }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "text",
                            doubt: {
                              question: texts.catalog.question(words.translate(title)),
                              consequence: texts.catalog.consequence,
                            },
                          },
                        }),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(announcements), (search) => StaffRoute.Announcements.href({ search })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListAnnouncements.layer,
      ListPictures.layer,
      AddAnnouncement.layer,
      EditAnnouncement.layer,
      RemoveAnnouncement.layer,
    ]),
  );
