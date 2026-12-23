/** The form for an account at a mail server, whether it is new or there already. */
import { Array, Match, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { gathered } from "#domain/Completed";
import { MailAccountId } from "#domain/Ids";
import {
  consentPath,
  Encryption,
  MailAccountEdit,
  MailAccountInput,
  type MailAccountView,
  type MailServer,
  type MailServiceName,
} from "#domain/MailAccounts";
import { addressIn, type SiteView } from "#domain/Site";
import type { DepartmentView } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

export class AddMailAccount extends UiHttpApi.CommandService<AddMailAccount>()("staff/AddMailAccount", {
  ...commands,
  group: "setup",
  endpoint: "addMailAccount",
}) {}
export class EditMailAccount extends UiHttpApi.CommandService<EditMailAccount>()("staff/EditMailAccount", {
  ...commands,
  group: "setup",
  endpoint: "editMailAccount",
}) {}

type Values = typeof MailAccountEdit.Encoded;
type Service = Values["service"];
type Server = typeof MailServer.Encoded;

/** Both forms hold the same. They differ in whether there has to be a secret. */
export const AddForm = Form.make("AddForm", {
  input: gathered(MailAccountEdit, MailAccountInput),
  command: AddMailAccount,
  args: (payload) => ({ payload }),
  needs: "all",
});
export const EditForm = Form.about("EditForm", MailAccountId, {
  input: MailAccountEdit,
  command: EditMailAccount,
  args: (payload, id) => ({ params: { id }, payload }),
  forget: (values) => Struct.omit(values, ["secret"]),
});

const encoded = Form.filled(MailAccountEdit);
export const filled = (account: MailAccountView): Values =>
  encoded(Struct.pick(account, ["address", "service", "departmentId", "sends"]));

const noServers = { username: "", imap: null, smtp: null };
const noServer: Server = { hostname: "", port: null, encryption: "implicit" };

/** What is asked at first about an account at each service. */
const blanks: { readonly [Name in MailServiceName]: Extract<Service, { readonly _tag: Name }> } = {
  Google: { _tag: "Google", clientId: "" },
  Microsoft: { _tag: "Microsoft", tenant: "", clientId: "" },
  Password: { _tag: "Password", ...noServers },
  Consent: { _tag: "Consent", ...noServers, authorizeUrl: "", tokenUrl: "", scope: "", clientId: "" },
  Mailgun: { _tag: "Mailgun", username: "", region: "us" },
  SendGrid: { _tag: "SendGrid" },
  SparkPost: { _tag: "SparkPost", region: "us" },
};

export const blank: Values = { address: "", service: blanks.Password, departmentId: null, sends: false };

/** The same for an account that is there to send. */
const sending = (name: MailServiceName): Service => {
  const service = blanks[name];
  return "smtp" in service ? { ...service, smtp: noServer } : service;
};
export const blankSender: Values = { ...blank, service: sending("Password"), sends: true };

/** Whether somebody has to let wsctl in at the provider before the account does anything. */
export const wantsConsent = (service: Service): boolean => "clientId" in service;

/** What a service is called. Names are the same in every language. */
export const serviceLabel = ({ setup }: Pick<StaffTexts, "setup">, name: MailServiceName): string =>
  ({
    Password: setup.mailAccounts.byPassword,
    Google: "Google",
    Microsoft: "Microsoft 365",
    Consent: setup.mailAccounts.byConsent,
    Mailgun: "Mailgun",
    SendGrid: "SendGrid",
    SparkPost: "SparkPost",
  })[name];

/** Whether an account does its work. */
export const AccountState = <M>(
  h: Html.H<M>,
  { setup: { mailAccounts: own } }: StaffTexts,
  { departmentId, isOpen, sends, trouble }: MailAccountView,
) =>
  trouble !== null
    ? Status(h, "bad", own.failing)
    : !isOpen
      ? Status(h, "warn", own.waits)
      : departmentId !== null || sends
        ? Status(h, "good", own.working)
        : Status(h, "quiet", own.unused);

export const MailAccountInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  form: Fields.Parts<Values>,
  {
    back,
    departments,
    isWaiting = false,
    site,
  }: {
    /** Who may get its mails as tickets, or nothing if the account is only there to send. */
    readonly departments: ReadonlyArray<typeof DepartmentView.Type> | null;
    readonly site: Pick<SiteView, "url">;
    /** Whether the provider is asked first, which matters more than what stands here. */
    readonly isWaiting?: boolean;
    /** Where the page is without the form for a new account. One that is there already has nothing. */
    readonly back?: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  const own = setup.mailAccounts;
  const { service } = form.whole.value;
  const isNew = back !== undefined;

  /** A part of what is asked about a service, by the form that this service has. */
  const about = <S extends Service, K extends keyof S & string>(known: S, key: K) =>
    Form.at({ path: "service", value: known, set: (next: S): Values => ({ ...form.whole.value, service: next }) }, key);

  const server = (cell: Form.Cell<Server, Values>, which: "imap" | "smtp") =>
    h.div.class("stack").children(
      fields.text(Form.at(cell, "hostname"), { label: own.hostname[which] }),
      fields.select(Form.at(cell, "encryption"), {
        label: own.encrypted,
        options: Array.map(Encryption.literals, (each) => ({ value: each, label: own.encryption[each] })),
      }),
      fields.optionalInteger(Form.at(cell, "port"), { label: setup.servers.port, none: setup.servers.usualPort }),
    );
  const servers = (known: Extract<Service, { readonly imap: Server | null }>) => [
    fields.text(about(known, "username"), { label: setup.servers.username, hint: own.usernameHint }),
    ...(departments === null && known.smtp !== null
      ? [server({ ...about(known, "smtp"), value: known.smtp }, "smtp")]
      : Array.map(["imap", "smtp"] as const, (which) =>
          fields.switched(about(known, which), { label: own.uses[which], start: noServer }, (cell) =>
            server(cell, which),
          ),
        )),
  ];
  const region = (known: Extract<Service, { readonly region: "us" | "eu" }>) =>
    fields.select(about(known, "region"), {
      label: own.region,
      options: [
        { value: "us", label: own.regions.us },
        { value: "eu", label: own.regions.eu },
      ],
    });

  const asked = Match.valueTags(service, {
    Password: servers,
    Google: (known) => [fields.text(about(known, "clientId"), { label: own.clientId })],
    Microsoft: (known) => [
      fields.text(about(known, "tenant"), { label: own.tenant, hint: own.tenantHint }),
      fields.text(about(known, "clientId"), { label: own.clientId }),
    ],
    Consent: (known) => [
      ...servers(known),
      fields.text(about(known, "authorizeUrl"), { label: own.authorizeUrl, type: "url" }),
      fields.text(about(known, "tokenUrl"), { label: own.tokenUrl, type: "url" }),
      fields.text(about(known, "scope"), { label: own.scope, hint: own.scopeHint }),
      fields.text(about(known, "clientId"), { label: own.clientId }),
    ],
    Mailgun: (known) => [region(known), fields.text(about(known, "username"), { label: setup.servers.username })],
    SendGrid: () => [],
    SparkPost: (known) => [region(known)],
  });

  const hasConsent = wantsConsent(service);
  const isKnownByKey = service._tag === "SendGrid" || service._tag === "SparkPost";
  const onlySends = isKnownByKey || service._tag === "Mailgun";

  const account = [
    isNew &&
      fields.select(
        {
          path: "service",
          value: service._tag,
          set: (name) => ({
            ...form.whole.value,
            service: departments === null ? sending(name) : blanks[name],
            departmentId: null,
          }),
        },
        {
          label: own.service,
          hint: setup.servers.panelHint,
          options: Array.map(Struct.keys(blanks), (value) => ({ value, label: serviceLabel({ setup }, value) })),
        },
      ),
    fields.text(fields.cell("address"), { label: own.address, type: "email" }),
    hasConsent &&
      h.div
        .class("notice stack")
        .children(h.p(own.register), h.p(Copyable(h, { props: { text: addressIn(site, consentPath) } }))),
    ...asked,
    fields.secret(fields.cell("secret"), {
      label: hasConsent ? own.clientSecret : isKnownByKey ? own.key : own.password,
      isStored: !isNew,
    }),
  ] as const;
  const save =
    back === undefined ? fields.save(isWaiting ? "side" : "main") : fields.finish(words.messages.common.save, back);
  if (departments === null) return fields.form(...account, save);

  return fields.sheet(
    fields.group("account", { label: own.account }, ...account),
    fields.group(
      "purpose",
      { label: own.purpose },
      fields.checkbox(fields.cell("sends"), { label: own.sends, hint: own.sendsHint }),
      !onlySends &&
        fields.optionalSelect(fields.cell("departmentId"), {
          label: own.department,
          hint: own.departmentHint,
          none: own.unread,
          options: Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) })),
        }),
    ),
    save,
  );
};
