/** What the operator publishes, for everyone who reads it. Each text comes in the language of the reader, if there is one. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  AnnouncementFilter,
  AnnouncementMonth,
  AnnouncementView,
  ArticleEntry,
  ArticleTag,
  ArticleView,
  Findings,
  HelpFilter,
  IssueNotice,
  NetworkIssueView,
  NetworkServer,
  Section,
  SectionView,
} from "../Content.ts";
import { NotFound, Refused, Unauthorized } from "../Errors.ts";
import { StartView } from "../Front.ts";
import { AnnouncementId, ArticleId, CategoryId, DownloadId, NetworkIssueId, PictureId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { Page } from "../Page.ts";
import { VisitorAccess } from "./Access.ts";
import { Download } from "./Files.ts";

const error = [Refused, NotFound];
const Feed = Schema.String.pipe(HttpApiSchema.asText({ contentType: "application/atom+xml" }));
/** Some of it is only for whoever is signed in. */
const guarded = [...error, Unauthorized];
const query = { language: Language };
const article = { id: ArticleId };

export class ContentApi extends HttpApiGroup.make("content")
  .add(
    /** What is written on the first page. */
    HttpApiEndpoint.get("start", "/start", { query, success: StartView, error }),
    /** The announcements, the newest first. */
    HttpApiEndpoint.get("announcements", "/announcements", {
      query: { ...query, ...AnnouncementFilter.fields },
      success: Page(AnnouncementView),
      error,
    }),
    /** The months that have news, the latest first. */
    HttpApiEndpoint.get("announcementMonths", "/announcement-months", {
      success: Schema.Array(AnnouncementMonth),
      error,
    }),
    /** The latest news for feed readers, as Atom. */
    HttpApiEndpoint.get("newsFeed", "/feeds/news", { query, success: Feed, error }),
    /** An announcement. */
    HttpApiEndpoint.get("announcement", "/announcements/:id", {
      params: { id: AnnouncementId },
      query,
      success: AnnouncementView,
      error,
    }),
    /** The categories of the knowledge base that the reader may see, with the articles and files in each. */
    HttpApiEndpoint.get("sections", "/knowledge-base", { query, success: Schema.Array(Section), error }),
    /** A category of the knowledge base with its articles. */
    HttpApiEndpoint.get("section", "/knowledge-base/:id", {
      params: { id: CategoryId },
      query,
      success: SectionView,
      error: guarded,
    }),
    /**
     * The articles and files that have the words that somebody looks for, the best first, or the articles with a tag.
     */
    HttpApiEndpoint.get("search", "/articles", {
      query: { ...query, ...HelpFilter.fields },
      success: Findings,
      error,
    }),
    /** The tags of the articles, with how many each has. */
    HttpApiEndpoint.get("tags", "/article-tags", { success: Schema.Array(ArticleTag), error }),
    /** The five articles that are read the most, the first of them first. There are none if the reader sees fewer than ten. */
    HttpApiEndpoint.get("mostRead", "/most-read-articles", { query, success: Schema.Array(ArticleEntry), error }),
    /** An article of the knowledge base. */
    HttpApiEndpoint.get("article", "/articles/:id", { params: article, query, success: ArticleView, error: guarded }),
    /** Counts that somebody has read an article. */
    HttpApiEndpoint.post("countView", "/articles/:id/views", { params: article, error: guarded }),
    /** Says whether an article helped. */
    HttpApiEndpoint.post("vote", "/articles/:id/votes", {
      params: article,
      payload: Schema.Struct({ isUseful: Schema.Boolean }),
      error: guarded,
    }),
    /** Answers with the file, or leads to where it is. */
    HttpApiEndpoint.get("download", "/downloads/:id/file", {
      params: { id: DownloadId },
      success: Download,
      error: guarded,
    }),
    /** A picture that stands in an announcement or an article. */
    HttpApiEndpoint.get("picture", "/pictures/:id", { params: { id: PictureId }, success: Download, error }),
    /** What disturbs the operation or will, and what did. */
    HttpApiEndpoint.get("networkIssues", "/network-issues", {
      query: { ...query, before: Schema.optionalKey(NetworkIssueId) },
      success: Page(NetworkIssueView),
      error: guarded,
    }),
    /**
     * What is wrong now, and what is planned for the next days: with the servers of the reader's own services, and
     * with what has no server. Visitors learn of all of it, if the state of the network is for them.
     */
    HttpApiEndpoint.get("issueNotices", "/issue-notices", { query, success: Schema.Array(IssueNotice), error }),
    /** The servers that have a public name, and how they are. */
    HttpApiEndpoint.get("networkServers", "/network-servers", {
      success: Schema.Array(NetworkServer),
      error: guarded,
    }),
    /** The latest outages and maintenance for feed readers, as Atom. */
    HttpApiEndpoint.get("networkFeed", "/feeds/network", { query, success: Feed, error: guarded }),
  )
  .middleware(VisitorAccess) {}
