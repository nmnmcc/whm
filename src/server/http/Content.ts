import { Effect, Predicate } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { mayAccess } from "#domain/Access";
import { CurrentVisitor } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { Language } from "#domain/Language";

import * as Articles from "../Articles.ts";
import { withFiles } from "../Attachments.ts";
import * as Categories from "../Categories.ts";
import * as Content from "../Content.ts";
import * as Downloads from "../Downloads.ts";
import * as Feeds from "../Feeds.ts";
import * as Following from "../Following.ts";
import * as Front from "../Front.ts";
import * as Network from "../Network.ts";
import { inquiry, office, operation } from "../Operation.ts";
import * as Pictures from "../Pictures.ts";
import type { Reader } from "../Readers.ts";
import { download, keeping, picture, uploadsOf } from "./Files.ts";

/** Does something for whoever reads, in the language that they want. */
export const forReader = <A, E, R>(language: Language, run: (reader: Reader) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentVisitor, ({ customer }) =>
    run({
      language,
      customer: Predicate.isNull(customer)
        ? null
        : {
            id: customer.id,
            // What is published says of all services of an account at once what they have to do with it.
            seesServices: mayAccess(customer, "services") && customer.website === null,
          },
    }),
  );

/** The same where no text is read. */
const forAnyone = <A, E, R>(run: (reader: Reader) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(office, ({ settings }) => forReader(settings.language, run));

export const ContentLive = HttpApiBuilder.group(Api, "content", (handlers) =>
  handlers.handleAll({
    start: ({ query }) => inquiry(Front.start(query.language)),
    announcements: ({ query }) => inquiry(Content.announcementList(query.language, query)),
    announcementMonths: () => inquiry(Content.announcementMonths),
    newsFeed: ({ query }) => inquiry(Feeds.news(query.language)),
    announcement: ({ params, query }) => inquiry(Content.announcement(params.id, query.language)),
    sections: ({ query }) => forReader(query.language, (reader) => inquiry(Content.knowledgeBase(reader))),
    section: ({ params, query }) => forReader(query.language, (reader) => inquiry(Content.section(params.id, reader))),
    search: ({ query: { language, search } }) =>
      forReader(language, (reader) => inquiry(Content.search(search, reader))),
    missed: ({ payload: { language, search } }) => forReader(language, (reader) => Content.missed(search, reader)),
    article: ({ params, query }) => forReader(query.language, (reader) => inquiry(Content.article(params.id, reader))),
    countView: ({ params }) => forAnyone((reader) => Content.countView(params.id, reader)),
    vote: ({ params, payload }) => forAnyone((reader) => Content.vote(params.id, payload.isUseful, reader)),
    download: ({ params }) =>
      forAnyone((reader) =>
        Effect.gen(function* () {
          const found = yield* inquiry(Downloads.find(params.id, reader));
          yield* Downloads.count(params.id);
          return found._tag === "Here"
            ? download(found.file)
            : HttpServerResponse.redirect(found.url, { status: 303, headers: { "cache-control": "no-store" } });
        }),
      ),
    picture: ({ params }) => Effect.map(inquiry(Pictures.sending(params.id)), (shown) => picture(shown, true)),
    networkIssues: ({ query }) => forReader(query.language, (reader) => inquiry(Network.openIssues(reader))),
    pastNetworkIssues: ({ query }) =>
      forReader(query.language, (reader) => inquiry(Network.pastIssues(reader, query.before))),
    networkIssue: ({ params, query }) =>
      forReader(query.language, (reader) => inquiry(Network.issue(params.id, reader))),
    issueNotices: ({ query }) => forReader(query.language, (reader) => inquiry(Network.notices(reader))),
    networkServers: () => forAnyone((reader) => inquiry(Network.serverList(reader))),
    networkFeed: ({ query }) => forReader(query.language, (reader) => inquiry(Feeds.network(reader))),
    maintenanceCalendar: ({ query }) =>
      forReader(query.language, (reader) => inquiry(Feeds.maintenance(reader, query.issue))),
  }),
);

export const StaffContentLive = HttpApiBuilder.group(Api, "staffContent", (handlers) =>
  handlers.handleAll({
    announcements: ({ query }) => inquiry(Content.announcementRecords(query.before)),
    addAnnouncement: ({ payload }) => operation(Content.addAnnouncement(payload)),
    editAnnouncement: ({ params, payload }) => operation(Content.editAnnouncement(params.id, payload)),
    removeAnnouncement: ({ params }) => operation(Content.removeAnnouncement(params.id)),
    categories: () => inquiry(Categories.list),
    addCategory: ({ payload }) => operation(Categories.add(payload)),
    editCategory: ({ params, payload }) => operation(Categories.edit(params.id, payload)),
    arrangeCategories: ({ payload }) => operation(Categories.arrange(payload)),
    removeCategory: ({ params, query }) => operation(Categories.remove(params.id, query.into)),
    articles: ({ query }) => inquiry(Articles.list(query)),
    articleFigures: () => inquiry(Articles.figures),
    addArticle: ({ payload }) => operation(Articles.add(payload)),
    article: ({ params }) => inquiry(Articles.view(params.id)),
    editArticle: ({ params, payload }) => operation(Articles.edit(params.id, payload)),
    editArticleSettings: ({ params, payload }) => operation(Articles.settle(params.id, payload)),
    writeArticle: ({ params, payload }) => operation(Articles.write(params.id, params.language, payload)),
    removeArticleText: ({ params }) => operation(Articles.removeText(params.id, params.language)),
    undoArticleText: ({ params }) => operation(Articles.undo(params.id, params.language)),
    publishArticle: ({ params }) => operation(Articles.publish(params.id)),
    removeArticle: ({ params }) => operation(Articles.remove(params.id)),
    setArticleCounts: ({ params, payload }) => operation(Articles.setCounts(params.id, payload)),
    missedSearches: () => inquiry(Content.missedSearchList),
    downloads: ({ query }) => inquiry(Downloads.records(query)),
    addDownload: ({ payload }) =>
      keeping(payload, (input, [file]) => operation(Downloads.add(input, file)), "downloads"),
    download: ({ params }) => inquiry(Downloads.record(params.id)),
    editDownload: ({ params, payload }) =>
      keeping(payload, (input, [file]) => operation(Downloads.edit(params.id, input, file)), "downloads"),
    removeDownload: ({ params }) => operation(Downloads.remove(params.id)),
    pictures: ({ query }) => inquiry(Pictures.list(query.before)),
    addPictures: ({ payload }) =>
      Effect.flatMap(uploadsOf(payload), (uploads) =>
        withFiles(uploads, (files) => operation(Effect.forEach(files, Pictures.add)), "pictures"),
      ),
    removePicture: ({ params }) => operation(Pictures.remove(params.id)),
    networkIssues: ({ query }) => inquiry(Network.issueRecords(query)),
    networkIssueCounts: () => inquiry(Network.issueCounts),
    networkIssueAudience: ({ query }) => inquiry(Following.audience(query)),
    disturbedServers: () => inquiry(Network.disturbedServers),
    addNetworkIssue: ({ payload }) => operation(Network.addIssue(payload)),
    networkIssue: ({ params }) => inquiry(Network.issueRecord(params.id)),
    tellOfNetworkIssue: ({ params, payload }) => operation(Network.tell(params.id, payload)),
    summarizeNetworkIssue: ({ params, payload }) => operation(Network.summarize(params.id, payload)),
    editNetworkIssue: ({ params, payload }) => operation(Network.editIssue(params.id, payload)),
    removeNetworkIssue: ({ params }) => operation(Network.removeIssue(params.id)),
  }),
);
