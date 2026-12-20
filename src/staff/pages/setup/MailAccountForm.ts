/** The form for an account at a mail server, whether it is new or there already. */
import { Array, Match, Schema, SchemaTransformation, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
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
  input: MailAccountEdit.pipe(
    Schema.decodeTo(Schema.toType(MailAccountInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: AddMailAccount,
  args: (payload) => ({ payload }),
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
    ? Badge(h, "bad", own.failing)
    : !isOpen
      ? Badge(h, "warn", own.waits)
      : departmentId !== null || sends
        ? Badge(h, "good", own.working)
        : Badge(h, "quiet", own.unused);

export const MailAccountInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  form: Fields.Parts<Values>,
  {
    departments,
    isNew,
    site,
  }: {
    readonly departments: ReadonlyArray<typeof DepartmentView.Type>;
    readonly isNew: boolean;
    readonly site: Pick<SiteView, "url">;
  },
) => {
  const fields = Fields.of(h, words, form);
  const own = setup.mailAccounts;
  const { secret, service } = form.whole.value;

  /** A part of what is asked about a service, by the form that this service has. */
  const about = <S extends Service, K extends keyof S & string>(known: S, key: K) =>
    Form.at({ path: "service", value: known, set: (next: S): Values => ({ ...form.whole.value, service: next }) }, key);

  /** A server that is there as long as it has a name. */
  const server = (
    cell: Form.Cell<Server | null, Values>,
    labels: { readonly hostname: string; readonly port: string; readonly encryption: string },
  ) => {
    const { path, set, value } = cell;
    const there = value ?? noServer;
    const part: Form.Cell<Server, Values> = { path, value: there, set };
    return [
      fields.text(
        {
          path: `${path}.hostname`,
          value: there.hostname,
          set: (hostname) => set(hostname === "" ? null : { ...there, hostname }),
        },
        { label: labels.hostname, hint: own.serverHint },
      ),
      value !== null &&
        fields.select(Form.at(part, "encryption"), {
          label: labels.encryption,
          options: Array.map(Encryption.literals, (each) => ({ value: each, label: own.encryption[each] })),
        }),
      value !== null &&
        fields.optionalInteger(Form.at(part, "port"), { label: labels.port, none: setup.servers.usualPort }),
    ];
  };
  const servers = (known: Extract<Service, { readonly imap: Server | null }>) => [
    ...server(about(known, "imap"), { hostname: own.imap, port: own.imapPort, encryption: own.imapEncryption }),
    ...server(about(known, "smtp"), { hostname: own.smtp, port: own.smtpPort, encryption: own.smtpEncryption }),
    fields.text(about(known, "username"), { label: setup.servers.username, hint: own.usernameHint }),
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

  const hasConsent = "clientId" in service;
  const isKnownByKey = service._tag === "SendGrid" || service._tag === "SparkPost";
  const onlySends = isKnownByKey || service._tag === "Mailgun";

  return form.root(h.form.class("stack stack-l")).children(
    h.section.class("form").children(
      isNew &&
        fields.select(
          {
            path: "service",
            value: service._tag,
            set: (name) => ({ ...form.whole.value, service: blanks[name], departmentId: null }),
          },
          {
            label: own.service,
            hint: setup.servers.panelHint,
            options: Array.map(Struct.keys(blanks), (value) => ({ value, label: serviceLabel({ setup }, value) })),
          },
        ),
      fields.text(fields.cell("address"), { label: own.address, hint: own.addressHint, type: "email" }),
      hasConsent &&
        h.div
          .class("notice stack")
          .children(h.p(own.register), h.p(Copyable(h, { props: { text: addressIn(site, consentPath) } }))),
      ...asked,
      fields.secret(
        {
          path: "secret",
          value: secret,
          set: (typed) =>
            typed === undefined ? Struct.omit(form.whole.value, ["secret"]) : { ...form.whole.value, secret: typed },
        },
        { label: hasConsent ? own.clientSecret : isKnownByKey ? own.key : own.password, isStored: !isNew },
      ),
    ),
    h.section.class("form").children(
      !onlySends &&
        fields.optionalSelect(fields.cell("departmentId"), {
          label: own.department,
          hint: own.departmentHint,
          none: own.unread,
          options: Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) })),
        }),
      fields.checkbox(fields.cell("sends"), { label: own.sends, hint: own.sendsHint }),
    ),
    fields.submit(words.messages.common.save),
  );
};
