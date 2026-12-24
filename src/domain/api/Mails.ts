/** The mails that customers got, and the end of those that they do not want. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused, TooMany, Unauthorized } from "../Errors.ts";
import { FollowerInput, Following, FollowingInput, IssueFollowing } from "../Following.ts";
import { EmailLogId, NetworkIssueId } from "../Ids.ts";
import { MailEntry, MailFilter, MailView } from "../Mail.ts";
import { Page } from "../Page.ts";
import { AreaOfCustomer, CustomerAccess, NeedsOfCustomer, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const issue = { id: NetworkIssueId };

/** The mails that the people of an account got. They tell of everything in it, so only the owner reads them. */
export class OwnMailsApi extends HttpApiGroup.make("ownMails")
  .add(
    /** The mails that went to people of the account, each of them once, the newest first. */
    HttpApiEndpoint.get("list", "/mails", { query: MailFilter, success: Page(MailEntry), error }),
    /** A mail that went to the account, as it was sent. */
    HttpApiEndpoint.get("get", "/mails/:id", { params: { id: EmailLogId }, success: MailView, error }),
  )
  .annotate(AreaOfCustomer, "mails")
  .middleware(CustomerAccess) {}

/** Of what of the network an account hears by mail, and who of it. Only the owner says so, or staff who act for them. */
export class FollowingApi extends HttpApiGroup.make("following")
  .add(
    /** The servers, events and people for which mails about the network are sent, and those for which they are not. */
    HttpApiEndpoint.get("get", "/network-following", { success: Following, error }),
    /** Chooses about what of the network mails are sent, and to whom. */
    HttpApiEndpoint.put("choose", "/network-following", { payload: FollowingInput, error }),
    /** Whether mails are sent about an outage or planned work. */
    HttpApiEndpoint.get("ofIssue", "/network-issues/:id/following", { params: issue, success: IssueFollowing, error }),
    /** Has mails sent about an outage or planned work, or no more of them, whatever is followed otherwise. */
    HttpApiEndpoint.put("followIssue", "/network-issues/:id/following", {
      params: issue,
      payload: IssueFollowing,
      error,
    }),
  )
  .annotate(NeedsOfCustomer, "owner")
  .middleware(CustomerAccess) {}

const token = { token: Schema.Redacted(Schema.String.check(Schema.isMaxLength(600))) };

/**
 * Begins and ends the mails that somebody gets without signing in. Programs that read mail end them when their user says
 * so (RFC 8058). Those that only know how to open a link are led to the page where the reader does it.
 */
export class NewsApi extends HttpApiGroup.make("news")
  .add(
    /** Leads to the page on which somebody unsubscribes, as mail programs open the link of a mail. */
    HttpApiEndpoint.get("showUnsubscribe", "/unsubscribe/:token", { params: token, success: HttpApiSchema.Empty(302) }),
    /** Sends somebody no more news and offers, or no more mails about the network. The link of a mail is enough for that. */
    HttpApiEndpoint.post("unsubscribe", "/unsubscribe/:token", { params: token, error }),
    /**
     * Asks an address by mail whether somebody there wants mails about the network without having an account. The answer
     * does not tell whether it gets them already.
     */
    HttpApiEndpoint.post("follow", "/network-followers", {
      payload: FollowerInput,
      error: [...error, Unauthorized, TooMany],
    }),
    /** Sends mails about the network to an address from now on, with the link that was sent there. */
    HttpApiEndpoint.post("confirmFollowing", "/network-followers/confirmation", {
      payload: Schema.Struct(token),
      error,
    }),
  )
  .middleware(VisitorAccess) {}
