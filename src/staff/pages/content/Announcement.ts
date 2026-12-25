/** A piece of news: its texts one language at a time, when it is published, where, and with what. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { AnnouncementInput } from "#domain/Content";
import { AnnouncementId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AnnouncementSheet, isSame, ListSubjects, SubjectLink } from "./AnnouncementFields.ts";
import { Published } from "./ArticleFields.ts";
import { ListPictures } from "./PictureForm.ts";

class GetAnnouncement extends UiHttpApi.QueryService<GetAnnouncement>()("staff/GetAnnouncement", {
  ...queries,
  group: "staffContent",
  endpoint: "announcement",
}) {}
class EditAnnouncement extends UiHttpApi.CommandService<EditAnnouncement>()("staff/EditAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "editAnnouncement",
}) {}
class PublishAnnouncement extends UiHttpApi.CommandService<PublishAnnouncement>()("staff/PublishAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "publishAnnouncement",
}) {}
class WithdrawAnnouncement extends UiHttpApi.CommandService<WithdrawAnnouncement>()("staff/WithdrawAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "withdrawAnnouncement",
}) {}
class RemoveAnnouncement extends UiHttpApi.CommandService<RemoveAnnouncement>()("staff/RemoveAnnouncement", {
  ...commands,
  group: "staffContent",
  endpoint: "removeAnnouncement",
}) {}

const EditForm = Form.about("EditForm", AnnouncementId, {
  input: AnnouncementInput,
  command: EditAnnouncement,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(AnnouncementInput);

const Menu = More.make("AnnouncementMenu", AnnouncementId, {
  publish: More.doing({ command: PublishAnnouncement, args: (id: AnnouncementId) => ({ params: { id } }) }),
  withdraw: More.doing({ command: WithdrawAnnouncement, args: (id: AnnouncementId) => ({ params: { id } }) }),
  remove: More.doing({
    command: RemoveAnnouncement,
    needs: "content.delete",
    args: (id: AnnouncementId) => ({ params: { id } }),
    backTo: () => StaffRoute.Announcements.href(),
  }),
});

export const Announcement = Html.component({
  name: "Announcement",
  props: Schema.Struct({ route: StaffRoute.subset(["Announcement"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    announcement: { query: GetAnnouncement, args: ({ props }) => ({ params: props.route.params }) },
    subjects: { query: ListSubjects, args: () => ({}) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { announcements: own, articles, networkIssues } = texts.content;
      const { params, search } = h.props.route;
      return LoadedPage(h, words, h.queries.announcement, (announcement) => {
        const { about, author, id, publishedAt, readers, state, title, views } = announcement;
        const name = words.translate(title);
        const offered = Option.getOrElse(AsyncResult.value(h.queries.subjects), Array.empty);
        // What it tells of stays a choice, however long ago that was.
        const subjects =
          about === null || Array.some(offered, ({ of }) => isSame(of, about.of)) ? offered : [about, ...offered];
        const publish = state !== "published" && {
          name: "publish" as const,
          label: networkIssues.publish,
          icon: "check" as const,
          success: texts.catalog.products.published,
        };
        const withdraw = state !== "draft" && {
          name: "withdraw" as const,
          label: own.withdraw,
          icon: "edit" as const,
          success: own.draft,
        };
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: Published(h, texts, state),
                actions: [
                  state === "published" &&
                    readers === "everyone" &&
                    h.a
                      .class("button")
                      .attrs({ href: CustomerRoute.Announcement.href({ params: { id } }), rel: "external" })
                      .children(articles.look),
                  Menu(h, {
                    props: {
                      subject: id,
                      shown: state === "published" ? 0 : 1,
                      entries: [
                        // What waits for its time is rather stopped than hurried.
                        ...(state === "planned" ? [withdraw, publish] : [publish, withdraw]),
                        {
                          name: "remove",
                          label: common.remove,
                          icon: "delete",
                          isBad: true,
                          doubt: { question: texts.catalog.question(name), consequence: texts.catalog.consequence },
                        },
                      ],
                    },
                  }),
                ],
              }),
              Figures(h, [
                [articles.publishedAt, publishedAt === null ? null : Moment(h, words, publishedAt)],
                [own.about, about === null ? null : SubjectLink(h, h.reads, about)],
                [articles.writer, author],
                [articles.views, state === "published" ? words.format.number(views) : null],
              ]),
              EditForm(h, {
                props: { subject: id, initial: filled(announcement) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return AnnouncementSheet(h, h.reads, fields, form, {
                    language: search.language ?? Option.getOrElse(Array.head(Struct.keys(title)), () => words.house),
                    open: (language) => ({ href: StaffRoute.Announcement.href({ params, search: { language } }) }),
                    subjects,
                    pictures: h.queries.pictures,
                    end: fields.save(),
                  });
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetAnnouncement.layer,
      ListSubjects.layer,
      ListPictures.layer,
      EditAnnouncement.layer,
      PublishAnnouncement.layer,
      WithdrawAnnouncement.layer,
      RemoveAnnouncement.layer,
    ]),
  );
