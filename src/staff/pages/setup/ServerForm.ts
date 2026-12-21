/** The form for a server, whether it is new or there already. */
import { Array, Option, Schema, SchemaTransformation, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { PanelName, panels } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { hasUser, ServerEdit, ServerInput, type ServerView } from "#domain/Servers";
import { ServerCheck } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";

export class AddServer extends UiHttpApi.CommandService<AddServer>()("staff/AddServer", {
  ...commands,
  group: "setup",
  endpoint: "addServer",
}) {}
export class EditServer extends UiHttpApi.CommandService<EditServer>()("staff/EditServer", {
  ...commands,
  group: "setup",
  endpoint: "editServer",
}) {}

/** Both forms hold the same. They differ in whether there has to be a secret, and in the panel, which is chosen once. */
const ServerValues = Schema.Struct({ ...ServerEdit.fields, module: PanelName }).check(hasUser);
type Values = typeof ServerValues.Encoded;

export const AddForm = Form.make("AddForm", {
  input: ServerValues.pipe(
    Schema.decodeTo(Schema.toType(ServerInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: AddServer,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", ServerId, {
  input: ServerValues,
  command: EditServer,
  args: (values, id) => ({ params: { id }, payload: Struct.omit(values, ["module"]) }),
  forget: (values) => Struct.omit(values, ["secret"]),
});
const encoded = Form.filled(ServerValues);
export const filled = (server: ServerView): Values =>
  encoded(Struct.omit(server, ["id", "accounts", "fingerprint", "answers", "vitals"]));

export const blank: Values = {
  module: "cpanel",
  name: "",
  hostname: "",
  ip: "",
  port: null,
  verified: true,
  username: "",
  nameservers: [],
  maxAccounts: null,
  disabled: false,
  groupName: "",
  location: "",
  monthlyCost: null,
  publicName: "",
  checks: [],
  statusUrl: null,
};

/** Whether anything new is set up on a server. */
export const ServerState = <M>(
  h: Html.H<M>,
  { setup: { servers: own } }: StaffTexts,
  { accounts, disabled, maxAccounts }: ServerView,
) =>
  disabled
    ? Badge(h, "quiet", own.closed)
    : maxAccounts !== null && accounts >= maxAccounts
      ? Badge(h, "warn", own.full)
      : Badge(h, "good", own.open);

/** Whether what is asked of a server works. */
export const AnswerBadge = <M>(
  h: Html.H<M>,
  { setup: { servers: own } }: StaffTexts,
  { isAnswering }: ServerView["answers"][number],
) => (isAnswering ? Badge(h, "good", own.answers) : Badge(h, "bad", own.silent));

export const ServerInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  form: Fields.Parts<Values>,
  isNew: boolean,
  /** That of the operator, in which a server costs. */
  currency: Option.Option<Currency>,
) => {
  const fields = Fields.of(h, words, form);
  const own = setup.servers;
  const { module, secret, username } = form.whole.value;
  /** What each panel lets a program in with. A token alone needs no user name. */
  const access: { readonly username: Fields.Labelled | null; readonly secret: Fields.Labelled } = {
    cpanel: { username: { label: own.username }, secret: { label: own.token } },
    directadmin: { username: { label: own.username }, secret: { label: own.password, hint: own.passwordHint } },
    enhance: {
      username: { label: own.organisationId, hint: own.organisationIdHint },
      secret: { label: own.token, hint: own.enhanceTokenHint },
    },
    hestiacp: {
      username: { label: own.accessKey, hint: own.hestiaKeyHint },
      secret: { label: own.secretKey },
    },
    interworx: {
      username: { label: own.email, hint: own.apiKeyInstead },
      secret: username === "" ? { label: own.apiKey, hint: own.interworxKeyHint } : { label: own.password },
    },
    plesk: {
      username: { label: own.username, hint: own.keyInstead },
      secret: username === "" ? { label: own.secretKey, hint: own.secretKeyHint } : { label: own.password },
    },
    proxmox: { username: { label: own.tokenName, hint: own.tokenNameHint }, secret: { label: own.token } },
    virtualizor: { username: { label: own.apiKey, hint: own.apiKeyHint }, secret: { label: own.apiPassword } },
    solusvm1: { username: { label: own.apiId, hint: own.apiIdHint }, secret: { label: own.apiKey } },
    solusvm2: { username: null, secret: { label: own.token } },
    hetzner: { username: null, secret: { label: own.token } },
    pterodactyl: { username: null, secret: { label: own.apiKey } },
    virtualmin: { username: { label: own.username, hint: own.masterAdministrator }, secret: { label: own.password } },
  }[module];

  return fields.sheet(
    fields.group(
      "access",
      { label: own.access, hint: own.accessHint },
      isNew &&
        fields.radios(fields.cell("module"), {
          label: own.panel,
          hint: own.panelHint,
          options: Array.map(PanelName.literals, (value) => ({ value, label: panels[value].label })),
        }),
      fields.text(fields.cell("hostname"), { label: own.hostname }),
      fields.optionalInteger(fields.cell("port"), { label: own.port, none: own.usualPort }),
      access.username !== null && fields.text(fields.cell("username"), access.username),
      fields.secret(
        {
          path: "secret",
          value: secret,
          set: (typed) =>
            typed === undefined ? Struct.omit(form.whole.value, ["secret"]) : { ...form.whole.value, secret: typed },
        },
        { ...access.secret, isStored: !isNew },
      ),
      fields.checkbox(fields.cell("verified"), { label: own.verified, hint: own.verifiedHint }),
    ),
    fields.group(
      "room",
      { label: own.room },
      fields.text(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
      fields.text(fields.cell("groupName"), { label: own.group, hint: own.groupHint }),
      fields.text(fields.cell("location"), { label: own.location, hint: own.locationHint }),
      Option.getOrNull(
        Option.map(currency, (standard) =>
          fields.optionalAmount(fields.cell("monthlyCost"), standard, {
            label: own.monthlyCost,
            hint: own.monthlyCostHint,
          }),
        ),
      ),
      fields.switched(fields.cell("maxAccounts"), { label: own.limited, start: 200 }, (cell) =>
        fields.integer(cell, { label: own.maxAccounts }),
      ),
      fields.checkbox(fields.cell("disabled"), { label: own.disabled, hint: own.disabledHint }),
    ),
    fields.group(
      "customers",
      { label: own.forCustomers },
      fields.text(fields.cell("ip"), { label: own.ip, hint: own.ipHint }),
      fields.lines(fields.cell("nameservers"), { label: own.nameservers, hint: own.nameserversHint, rows: 3 }),
    ),
    fields.group(
      "network",
      { label: own.network },
      fields.text(fields.cell("publicName"), { label: own.publicName, hint: own.publicNameHint }),
      fields.checks(fields.cell("checks"), {
        label: own.checks,
        hint: own.checksHint,
        options: Array.map(ServerCheck.literals, (value) => ({
          value,
          label: words.messages.vocabulary.serverCheck[value],
        })),
      }),
      fields.optionalText(fields.cell("statusUrl"), { label: own.statusUrl, hint: own.statusUrlHint, type: "url" }),
    ),
    isNew
      ? fields.finish(words.messages.common.save, StaffRoute.Servers.href())
      : fields.submit(words.messages.common.save),
  );
};
