/** The form for an account at a mail server, whether it is new or there already. */
import { Array, Match, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import { gathered } from "#domain/Completed";
import { MailAccountId } from "#domain/Ids";
import {
  consentPath,
  Encryption,
  MailAccountEdit,
  MailAccountInput,
  type MailAccountView,
  type MailKeeper,
  type MailServer,
  type MailService,
  type MailServiceName,
} from "#domain/MailAccounts";
import { addressIn, type SiteView } from "#domain/Site";
import type { DepartmentView } from "#domain/Support";
import { mailDomainOf } from "#domain/Text";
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

/** The same with another secret, and nothing else asked. */
export const SecretForm = Form.about("SecretForm", MailAccountId, {
  input: gathered(MailAccountEdit, MailAccountInput),
  command: EditMailAccount,
  args: (payload, id) => ({ params: { id }, payload }),
});

const encoded = Form.filled(MailAccountEdit);
export const filled = (account: MailAccountView): Values =>
  encoded(Struct.pick(account, ["address", "service", "departmentId", "sends", "secretEndsOn"]));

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

const blank: Values = {
  address: "",
  service: blanks.Password,
  departmentId: null,
  sends: false,
  secretEndsOn: null,
};

/** What can be known of an account from its address, and from who keeps its mailbox. */
export const blankFor = (address: string, { imap, service, smtp }: MailKeeper): Values => ({
  ...blank,
  address,
  service: {
    Google: blanks.Google,
    Microsoft: { ...blanks.Microsoft, tenant: mailDomainOf(address) },
    Password: { ...blanks.Password, imap, smtp },
  }[service],
});

/** The same for an account that is there to send. */
const sending = (name: MailServiceName): Service => {
  const service = blanks[name];
  return "smtp" in service ? { ...service, smtp: noServer } : service;
};
export const blankSender: Values = { ...blank, service: sending("Password"), sends: true };

/** Whether somebody has to let wsctl in at the provider before the account does anything. */
export const wantsConsent = (service: Service | MailService): boolean => "clientId" in service;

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

/** What the provider calls the secret. */
export const secretLabel = (
  { setup: { mailAccounts: own } }: Pick<StaffTexts, "setup">,
  service: Service | MailService,
): string =>
  wantsConsent(service)
    ? own.clientSecret
    : service._tag === "SendGrid" || service._tag === "SparkPost"
      ? own.key
      : own.password;

export const MailAccountInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { connections, setup }: StaffTexts,
  form: Fields.Parts<Values>,
  {
    back,
    departments,
    isStored = false,
    site,
  }: {
    /** Who may get its mails as tickets, or nothing if the account is only there to send. */
    readonly departments: ReadonlyArray<DepartmentView> | null;
    readonly site: Pick<SiteView, "url">;
    /** Whether the account is there already. */
    readonly isStored?: boolean;
    /** Where the page is without the form. */
    readonly back: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  const own = setup.mailAccounts;
  const { service } = form.whole.value;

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
  const onlySends = service._tag === "SendGrid" || service._tag === "SparkPost" || service._tag === "Mailgun";

  const account = [
    fields.text(fields.cell("address"), { label: own.address, type: "email" }),
    !isStored &&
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
    hasConsent && Facts(h, [[own.register, Copyable(h, { props: { text: addressIn(site, consentPath) } })]]),
    ...asked,
    fields.secret(fields.cell("secret"), {
      label: secretLabel({ setup }, service),
      isStored,
    }),
    fields.optionalDay(fields.cell("secretEndsOn"), { label: connections.endsOn }),
  ] as const;
  const save = fields.finish(words.messages.common.save, back);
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
