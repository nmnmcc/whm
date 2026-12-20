import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Content from "../Content.ts";
import * as Front from "../Front.ts";
import { inquiry, operation } from "../Operation.ts";

export const ContentLive = HttpApiBuilder.group(Api, "content", (handlers) =>
  handlers.handleAll({
    start: ({ query }) => inquiry(Front.start(query.language)),
    announcements: ({ query }) => inquiry(Content.announcementList(query.language, query.before)),
    announcement: ({ params, query }) => inquiry(Content.announcement(params.id, query.language)),
    sections: ({ query }) => inquiry(Content.knowledgeBase(query.language)),
    search: ({ query }) => inquiry(Content.search(query.search, query.language)),
    article: ({ params, query }) => inquiry(Content.article(params.id, query.language)),
    countView: ({ params }) => Content.count(params.id, "views"),
    countUseful: ({ params }) => Content.count(params.id, "useful"),
    networkIssues: ({ query }) => inquiry(Content.networkIssueList(query.language, query.before)),
  }),
);

export const StaffContentLive = HttpApiBuilder.group(Api, "staffContent", (handlers) =>
  handlers.handleAll({
    announcements: ({ query }) => inquiry(Content.announcementRecords(query.before)),
    addAnnouncement: ({ payload }) => operation(Content.addAnnouncement(payload)),
    editAnnouncement: ({ params, payload }) => operation(Content.editAnnouncement(params.id, payload)),
    removeAnnouncement: ({ params }) => operation(Content.removeAnnouncement(params.id)),
    categories: () => inquiry(Content.categoryRecords),
    addCategory: ({ payload }) => operation(Content.addCategory(payload)),
    editCategory: ({ params, payload }) => operation(Content.editCategory(params.id, payload)),
    removeCategory: ({ params }) => operation(Content.removeCategory(params.id)),
    articles: ({ query }) => inquiry(Content.articleRecords(query)),
    addArticle: ({ payload }) => operation(Content.addArticle(payload)),
    article: ({ params }) => inquiry(Content.articleRecord(params.id)),
    editArticle: ({ params, payload }) => operation(Content.editArticle(params.id, payload)),
    removeArticle: ({ params }) => operation(Content.removeArticle(params.id)),
    networkIssues: ({ query }) => inquiry(Content.networkIssueRecords(query.before)),
    addNetworkIssue: ({ payload }) => operation(Content.addNetworkIssue(payload)),
    editNetworkIssue: ({ params, payload }) => operation(Content.editNetworkIssue(params.id, payload)),
    removeNetworkIssue: ({ params }) => operation(Content.removeNetworkIssue(params.id)),
  }),
);
