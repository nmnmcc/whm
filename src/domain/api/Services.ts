/** The services of the account, and what their customer does with them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { LinkToken } from "../Credentials.ts";
import { DownloadEntry } from "../Downloads.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { PassId, ServiceId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { MachineRead, Reinstallation, ReinstallOffer, ReverseName } from "../Machines.ts";
import { ServiceUse, UsageLimit } from "../Metering.ts";
import { MachineAction } from "../Modules.ts";
import { NetworkIssueView } from "../NetworkIssues.ts";
import { Page } from "../Page.ts";
import { Pass, PassInput, PassView } from "../Passes.ts";
import { NewPassword, ShownPassword } from "../Password.ts";
import { InvoiceName } from "../Reference.ts";
import { RenewalFilter, RenewalOffer } from "../Renewals.ts";
import {
  Cancellation,
  OwnServiceEntry,
  OwnServiceView,
  PasswordLink,
  ServiceFilter,
  SignInTo,
  UsageHistory,
} from "../Services.ts";
import { Restoring, SiteBackups } from "../SiteBackups.ts";
import { MailboxEdit, NewMailbox, OwnMailbox, SiteForwardsChange, SiteMailView, Unmatched } from "../SiteMail.ts";
import { HostName } from "../Text.ts";
import { AddonOffer, ChangeQuote, PlanOffer, ServiceChange } from "../Upgrades.ts";
import {
  AreaOfCustomer,
  Confirmed,
  CustomerAccess,
  CustomerInPerson,
  NeedsOfCustomer,
  VisitorAccess,
  WhileLooking,
  WithinWebsite,
} from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { id: ServiceId };
const oneMailbox = { ...params, mailbox: Schema.String.check(Schema.isMaxLength(320)) };
const csv = HttpApiSchema.StreamUint8Array({ contentType: "text/csv" });

export class ServicesApi extends HttpApiGroup.make("services")
  .add(
    /** The services of the account, the newest first. An add-on is with the service that it is for. */
    HttpApiEndpoint.get("list", "/services", { query: ServiceFilter, success: Page(OwnServiceEntry), error }).annotate(
      WithinWebsite,
      "itself",
    ),
    /** A service: what it is, what it costs, how it is reached, and what can be done with it. */
    HttpApiEndpoint.get("get", "/services/:id", { params, success: OwnServiceView, error }),
    /** The hosting service that is the website of a domain. If several had it, the one that goes on. */
    HttpApiEndpoint.get("site", "/sites/:domain", {
      params: { domain: HostName },
      success: OwnServiceView,
      error,
    }).annotate(WithinWebsite, "website"),
    /** Looks at once where its domain leads, and which certificate its website shows. */
    HttpApiEndpoint.post("look", "/services/:id/looks", { params, error: limited })
      .annotate(NeedsOfCustomer, "services.change")
      .annotate(WhileLooking, true),
    /** What is wrong with the servers of services, or soon will be. */
    HttpApiEndpoint.get("issues", "/service-issues", {
      query: { language: Language },
      success: Schema.Array(NetworkIssueView),
      error,
    }).annotate(WithinWebsite, "itself"),
    /** The files that come with it as long as it is active. */
    HttpApiEndpoint.get("downloads", "/services/:id/downloads", {
      params,
      query: { language: Language },
      success: Schema.Array(DownloadEntry),
      error,
    }),
    /** Only who may change domains can stop the renewal of one with it. */
    HttpApiEndpoint.post("cancel", "/services/:id/cancellation", { params, payload: Cancellation, error })
      .annotate(NeedsOfCustomer, "services.change")
      .middleware(Confirmed),
    /** Takes back a cancellation whose time has not come. The service goes on, and is billed as before. */
    HttpApiEndpoint.delete("withdrawCancellation", "/services/:id/cancellation", { params, error }).annotate(
      NeedsOfCustomer,
      "services.change",
    ),
    /** The services that can be renewed before they are invoiced, by themselves or in a cart that names them. */
    HttpApiEndpoint.get("renewals", "/renewals", {
      query: RenewalFilter,
      success: Schema.Array(RenewalOffer),
      error,
    }).annotate(NeedsOfCustomer, "orders"),

    /**
     * What the machine does at the moment: whether it is on, how much of it is in use, and what its addresses are. An
     * answer holds for almost a minute. Nothing while the panel does not tell.
     */
    HttpApiEndpoint.get("machine", "/services/:id/machine", {
      params,
      success: Schema.NullOr(MachineRead),
      error,
    }),
    /** Starts, restarts or shuts down the machine, as far as the operator lets customers do that. */
    HttpApiEndpoint.post("act", "/services/:id/actions/:action", {
      params: { ...params, action: MachineAction.pick(["start", "shutdown", "reboot"]) },
      error: limited,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** Which operating systems and which keys can be chosen when the machine is made anew. */
    HttpApiEndpoint.get("reinstallation", "/services/:id/reinstallation", {
      params,
      success: ReinstallOffer,
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** Makes the machine anew, if the operator lets customers do that. All that is on its disks is lost. */
    HttpApiEndpoint.post("reinstall", "/services/:id/reinstallation", {
      params,
      payload: Reinstallation,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.change")
      .middleware(Confirmed),
    /** Has an address of the machine lead back to a name, where its panel can do that. */
    HttpApiEndpoint.put("nameAddress", "/services/:id/reverse-names", {
      params,
      payload: ReverseName,
      error: limited,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** How much of the service is used, as its panel told last, and how much it was in the last twelve months. */
    HttpApiEndpoint.get("usage", "/services/:id/usage", { params, success: UsageHistory, error }),
    /** The same day by day as a CSV file, in the language of whoever asks. */
    HttpApiEndpoint.get("usageFile", "/services/:id/usage/file", { params, success: csv, error }),
    /** Asks the panel at once how much is used. */
    HttpApiEndpoint.post("readUsage", "/services/:id/usage", { params, error: limited })
      .annotate(NeedsOfCustomer, "services.change")
      .annotate(WhileLooking, true),
    /** What it uses in this month, and has used, of what is paid for by how much of it is used, and what that costs. */
    HttpApiEndpoint.get("metering", "/services/:id/metering", { params, success: ServiceUse, error }),
    /**
     * Sets what its use may cost in a month, or lifts that limit with `null`. A service that was suspended for it runs
     * again, unless its use has come to the new one already.
     */
    HttpApiEndpoint.put("limitUsage", "/services/:id/usage-limit", {
      params,
      payload: Schema.NullOr(UsageLimit),
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /**
     * Answers with a link that signs the customer in to the panel, or a part of it, once. Staff who are there for the
     * customer get in from their own side, if they may.
     */
    HttpApiEndpoint.post("signIn", "/services/:id/sign-ins", {
      params,
      query: SignInTo,
      success: Schema.URLFromString,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(CustomerInPerson),
    /** The mailboxes of the service, what is forwarded, and what becomes of the rest. It is as much as being in the panel. */
    HttpApiEndpoint.get("mail", "/services/:id/mail", { params, success: SiteMailView, error: limited }).annotate(
      NeedsOfCustomer,
      "services.access",
    ),
    /** The mailboxes of all services of the account, as far as their panels tell, for what is the same with each of them. */
    HttpApiEndpoint.get("allMailboxes", "/mailboxes", { success: Schema.Array(OwnMailbox), error: limited })
      .annotate(WithinWebsite, "itself")
      .annotate(NeedsOfCustomer, "services.access"),
    /** Makes a mailbox for the domain of the service. */
    HttpApiEndpoint.post("addMailbox", "/services/:id/mailboxes", {
      params,
      payload: NewMailbox,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** Gives a mailbox another password, or more or less space. */
    HttpApiEndpoint.put("editMailbox", "/services/:id/mailboxes/:mailbox", {
      params: oneMailbox,
      payload: MailboxEdit,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** Deletes a mailbox with all that is in it. */
    HttpApiEndpoint.delete("removeMailbox", "/services/:id/mailboxes/:mailbox", {
      params: oneMailbox,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** A file from which the mail program of an Apple device sets itself up for a mailbox. The password is not in it. */
    HttpApiEndpoint.get("mailProfile", "/services/:id/mailboxes/:mailbox/profile", {
      params: oneMailbox,
      success: HttpApiSchema.StreamUint8Array({ contentType: "application/x-apple-aspen-config" }),
      error: limited,
    }).annotate(NeedsOfCustomer, "services.access"),
    /** Puts forwards of the domain in the place of others, and leaves all that it does not name. */
    HttpApiEndpoint.post("changeForwards", "/services/:id/forwards/changes", {
      params,
      payload: SiteForwardsChange,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** Says what becomes of mail to an address of the domain that nobody has. */
    HttpApiEndpoint.put("setUnmatched", "/services/:id/unmatched-mail", {
      params,
      payload: Unmatched,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** The backups of the service, as its panel tells, and what was last ordered there. It is as much as being in the panel. */
    HttpApiEndpoint.get("backups", "/services/:id/backups", { params, success: SiteBackups, error: limited }).annotate(
      NeedsOfCustomer,
      "services.access",
    ),
    /** Has the panel make a backup now. It is among the others once it is there. */
    HttpApiEndpoint.post("makeBackup", "/services/:id/backups", { params, error: limited }).annotate(
      NeedsOfCustomer,
      "services.access",
    ),
    /**
     * Has the panel bring parts of the service back as they are in a backup, and may have it make a new one before.
     * What has changed in them since is lost. What becomes of it stands beside the backups.
     */
    HttpApiEndpoint.post("restoreBackup", "/services/:id/backups/:backup/restorations", {
      params: { ...params, backup: Schema.String.check(Schema.isMaxLength(500)) },
      payload: Restoring,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** The passes with which others get into the panel of the website for a while, the latest first. */
    HttpApiEndpoint.get("passes", "/services/:id/passes", { params, success: Schema.Array(Pass), error }).annotate(
      NeedsOfCustomer,
      "services.access",
    ),
    /**
     * Lets somebody else into the panel of the website for a while. They get a link in a mail, with which they sign in as
     * often as they want until then, and learn no password.
     */
    HttpApiEndpoint.post("givePass", "/services/:id/passes", { params, payload: PassInput, error: limited })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** Takes a pass back, so that its link lets nobody in any more. */
    HttpApiEndpoint.delete("withdrawPass", "/services/:id/passes/:pass", {
      params: { ...params, pass: PassId },
      error,
    }).annotate(NeedsOfCustomer, "services.access"),
    /** The password that the service has at its panel, as wsctl keeps it. The log says that it was looked at. */
    HttpApiEndpoint.post("showPassword", "/services/:id/shown-password", {
      params,
      success: ShownPassword,
      error,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** Chooses the password of the service at its panel. */
    HttpApiEndpoint.put("setPassword", "/services/:id/password", {
      params,
      payload: Schema.Struct({ password: NewPassword }),
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),
    /** Gives it a new password, which the panel chooses where it does that itself, and answers with it. */
    HttpApiEndpoint.post("newPassword", "/services/:id/new-password", {
      params,
      success: ShownPassword,
      error: limited,
    })
      .annotate(NeedsOfCustomer, "services.access")
      .middleware(Confirmed),

    /** The plans that the service has and can have instead, in each of their cycles, with the options of each. */
    HttpApiEndpoint.get("plans", "/services/:id/plans", {
      params,
      success: Schema.Array(PlanOffer),
      error,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** What a change costs. Nothing is ordered. */
    HttpApiEndpoint.post("quoteChange", "/services/:id/quotes", {
      params,
      payload: ServiceChange,
      success: ChangeQuote,
      error,
    })
      .annotate(NeedsOfCustomer, "services.change")
      .annotate(WhileLooking, true),
    /** Answers with the invoice after whose payment it is made, or with nothing if it is made already. */
    HttpApiEndpoint.post("change", "/services/:id/changes", {
      params,
      payload: ServiceChange,
      success: Schema.NullOr(InvoiceName),
      error: limited,
    }).annotate(NeedsOfCustomer, "services.change"),
    /** The add-ons that it can still get. They are ordered in a cart that names it. */
    HttpApiEndpoint.get("addons", "/services/:id/addons", {
      params,
      success: Schema.Array(AddonOffer),
      error,
    }).annotate(NeedsOfCustomer, "orders"),
  )
  .annotate(AreaOfCustomer, "services")
  .annotate(WithinWebsite, "service")
  .middleware(CustomerAccess) {}

/** Links from mails with which somebody without an account gets into the panel of a website for a while. */
export class PassesApi extends HttpApiGroup.make("passes")
  .add(
    /** What a link lets into, and until when. Answers with nothing if it does not work any more. */
    HttpApiEndpoint.get("view", "/passes/:token", {
      params: { token: LinkToken },
      success: Schema.NullOr(PassView),
      error,
    }),
    /** Answers with a link that signs in to the panel, or a part of it, once. */
    HttpApiEndpoint.post("signIn", "/passes/:token/sign-ins", {
      params: { token: LinkToken },
      query: SignInTo,
      success: Schema.URLFromString,
      error: limited,
    }),
  )
  .middleware(VisitorAccess) {}

/** Links from mails that show the password of a service once. */
export class PasswordLinksApi extends HttpApiGroup.make("passwordLinks")
  .add(
    /** What a link shows the password of. Answers with nothing if it does not work any more. */
    HttpApiEndpoint.get("view", "/password-links", {
      query: { token: LinkToken },
      success: Schema.NullOr(PasswordLink),
      error,
    }),
    /** Answers with the password. The link does not work again. */
    HttpApiEndpoint.post("follow", "/password-links", {
      payload: Schema.Struct({ token: LinkToken }),
      success: ShownPassword,
      error: limited,
    }),
  )
  .middleware(VisitorAccess) {}
