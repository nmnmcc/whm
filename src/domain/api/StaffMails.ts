/** The templates of the mails, what staff write to customers, and the log of everything that was sent. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { CustomerId, EmailLogId, TemplateId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { StaffMailEntry, StaffMailView } from "../Mail.ts";
import { Belongings, MailAgain, Mailed, Mailing, MailPreview, Meant, Reach } from "../Mailings.ts";
import { About, Draft, Purpose, Topic } from "../Message.ts";
import { Page } from "../Page.ts";
import {
  Attempt,
  Beginning,
  DeliveryInput,
  Known,
  OwnTemplateEdit,
  OwnTemplateInput,
  OwnTemplateView,
  Rendition,
  Specimen,
  TemplateEntry,
  TemplateKey,
  TemplateName,
  TemplatesChange,
  TemplateVersion,
  TemplateView,
} from "../Templates.ts";
import { Line } from "../Text.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const template = { message: TemplateName };
const own = { id: TemplateId };
const query = { before: Schema.optionalKey(EmailLogId) };

/** The mails that wsctl sends, and those that staff have ready, in every language. */
export class MailTemplatesApi extends HttpApiGroup.make("mailTemplates")
  .add(
    /** The mails that wsctl sends, and in which languages they have words of the operator. */
    HttpApiEndpoint.get("list", "/mail-templates", { success: Schema.Array(TemplateEntry), error }),
    /** A mail that wsctl sends, in its own words and in those of the operator. */
    HttpApiEndpoint.get("get", "/mail-templates/:message", { params: template, success: TemplateView, error }),
    /**
     * Has mails sent, or not any more, or gives them the words of wsctl again. Those with a link that lets their reader
     * in, and those that warn of others who get in, need `all`.
     */
    HttpApiEndpoint.put("change", "/mail-templates", {
      payload: TemplatesChange,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings.change"),
    /** The templates in which some words stand, in any language. */
    HttpApiEndpoint.get("find", "/mail-templates/saying", {
      query: { text: Line },
      success: Schema.Array(TemplateKey),
      error,
    }),
    /** What a template has said, the newest first: a mail that wsctl sends, or one of the operator. */
    HttpApiEndpoint.get("versions", "/mail-templates/:template/versions", {
      params: { template: TemplateKey },
      success: Schema.Array(TemplateVersion),
      error,
    }),
    /** Says a mail in the words of the operator, in one language. */
    HttpApiEndpoint.put("save", "/mail-templates/:message/drafts/:language", {
      params: { ...template, language: Language },
      payload: Draft,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Says a mail in the words of wsctl again, in one language. */
    HttpApiEndpoint.delete("reset", "/mail-templates/:message/drafts/:language", {
      params: { ...template, language: Language },
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Says how a mail is sent: under which name and address, who gets a copy, and which files go with it. */
    HttpApiEndpoint.put("deliver", "/mail-templates/:template/delivery", {
      params: { template: TemplateKey },
      payload: withFiles(DeliveryInput),
      error: [...error, Forbidden],
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(UploadLimit),
    /** The templates of the operator's own, with which any colleague can begin a mail. */
    HttpApiEndpoint.get("own", "/own-mail-templates", {
      success: Schema.Array(OwnTemplateView),
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** A mail that the operator has written for themselves. */
    HttpApiEndpoint.get("getOwn", "/own-mail-templates/:id", { params: own, success: OwnTemplateView, error }),
    /**
     * Adds a mail of the operator, with which staff can begin their own. One about a service can also greet the
     * customers of a product.
     */
    HttpApiEndpoint.post("add", "/own-mail-templates", {
      payload: OwnTemplateInput,
      success: TemplateId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Changes a mail of the operator. */
    HttpApiEndpoint.put("edit", "/own-mail-templates/:id", { params: own, payload: OwnTemplateEdit, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Deletes a mail of the operator that no product uses. */
    HttpApiEndpoint.delete("remove", "/own-mail-templates/:id", { params: own, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /**
     * The last mails that said what some words are for, with whose facts these can be tried. Only those are among them
     * that you may read.
     */
    HttpApiEndpoint.get("specimens", "/mail-attempts/specimens", {
      query: { purpose: Purpose },
      success: Schema.Array(Specimen),
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /**
     * What a mail can say, by the name that stands for it in a template, and what that would be: made up, or as it is in a
     * mail that went out, for which you need `customers`.
     */
    HttpApiEndpoint.get("known", "/mail-attempts/known", {
      query: { purpose: Purpose, language: Language, specimen: Schema.optionalKey(EmailLogId) },
      success: Schema.Array(Known),
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /** Shows what words would look like, with made-up facts or with those of a mail that went out. */
    HttpApiEndpoint.post("preview", "/mail-attempts/preview", {
      payload: Attempt,
      success: Rendition,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /** Sends the same to whoever asks for it. */
    HttpApiEndpoint.post("sendTest", "/mail-attempts/test", {
      payload: Attempt,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** Mails that staff write to customers. */
export class MailingsApi extends HttpApiGroup.make("mailings")
  .add(
    /** Sends a mail to those who are chosen, and answers how many that are. */
    HttpApiEndpoint.post("send", "/mailings", { payload: Mailing, success: Mailed, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Sends nothing. It says who would get it. */
    HttpApiEndpoint.post("count", "/mailings/count", { payload: Meant, success: Reach, error }).annotate(
      NeedsOfStaff,
      "customers",
    ),
    /** The people and the files of the account that a mail is about. */
    HttpApiEndpoint.post("belongings", "/mailings/belongings", {
      payload: About,
      success: Belongings,
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /** The messages of wsctl with whose words a mail about a topic can begin. */
    HttpApiEndpoint.get("beginnings", "/mailings/beginnings", {
      query: { topic: Topic },
      success: Schema.Array(Beginning),
      error,
    }),
    /**
     * Sends a mail of the log once more, in any of its languages, to the owner or to a contact who gets copies of such
     * mails or may see what it is about. It is written anew, so that it says how things are now. The one that went out
     * before stays in the log.
     */
    HttpApiEndpoint.post("again", "/customers/:customerId/mails/:id/again", {
      params: { customerId: CustomerId, id: EmailLogId },
      payload: MailAgain,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Sends nothing. It says what they would read. */
    HttpApiEndpoint.post("previewAgain", "/customers/:customerId/mails/:id/again/preview", {
      params: { customerId: CustomerId, id: EmailLogId },
      payload: MailAgain,
      success: MailPreview,
      error,
    }).annotate(NeedsOfStaff, "customers"),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

const customer = { customerId: CustomerId };

/** The mails about a customer. Those of everybody are in the timeline. */
export class MailLogApi extends HttpApiGroup.make("mailLog")
  .add(
    /** The mails about a customer, the newest first, also those that could not be sent. */
    HttpApiEndpoint.get("ofCustomer", "/customers/:customerId/mails", {
      params: customer,
      query,
      success: Page(StaffMailEntry),
      error,
    }),
    /** A mail about a customer, also if it could not be sent. */
    HttpApiEndpoint.get("getOfCustomer", "/customers/:customerId/mails/:id", {
      params: { ...customer, id: EmailLogId },
      success: StaffMailView,
      error,
    }),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
