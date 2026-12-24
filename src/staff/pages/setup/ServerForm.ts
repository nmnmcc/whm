/** The forms for a server: how wsctl gets in, which is tried before a server is added, and all else that is said of it. */
import { Array, Option, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { gathered } from "#domain/Completed";
import { ServerId } from "#domain/Ids";
import type { PanelName, PanelView } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { ServerAccess, ServerEdit, ServerPlace, type ServerTrial, type ServerView } from "#domain/Servers";
import { ServerCheck } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";

export class GetServer extends UiHttpApi.QueryService<GetServer>()("staff/GetServer", {
  ...queries,
  group: "setup",
  endpoint: "server",
}) {}
export class ListPanels extends UiHttpApi.QueryService<ListPanels>()("staff/ListPanels", {
  ...queries,
  group: "setup",
  endpoint: "panels",
}) {}
/** It changes nothing here, however it ends. */
export class TryServer extends UiHttpApi.CommandService<TryServer>()("staff/TryServer", {
  ...commands,
  group: "setup",
  endpoint: "tryServer",
  invalidates: () => [],
}) {}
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

/** What somebody has to enter first may still lack the secret. */
const Entered = Schema.Struct({ ...ServerAccess.fields, secret: Schema.optionalKey(ServerAccess.fields.secret) });

type EditValues = typeof ServerEdit.Encoded;
type AccessValues = typeof Entered.Encoded;
type PlaceValues = typeof ServerPlace.Encoded;
/** How wsctl gets in, as far as that can change. */
type Entrance = Pick<EditValues, "hostname" | "port" | "secret" | "username" | "verified">;

export const Entering = gathered(Entered, ServerAccess);
export const TryForm = Form.make("TryForm", {
  input: Entering,
  command: TryServer,
  args: (payload) => ({ payload }),
  needs: "settings.change",
});
/** Adds a server that was reached. How it was reached goes along and does not change any more. */
export const AddForm = Form.about("AddForm", ServerAccess, {
  input: ServerPlace,
  command: AddServer,
  args: (place, access) => ({ payload: { ...place, ...access } }),
});
export const EditForm = Form.about("EditForm", ServerId, {
  input: ServerEdit,
  command: EditServer,
  args: (payload, id) => ({ params: { id }, payload }),
  forget: (values) => Struct.omit(values, ["secret"]),
});

/** A server as it is, to change one thing of it. */
export const unchanged = (server: ServerView): ServerEdit =>
  Struct.omit(server, ["id", "module", "accounts", "suspended", "pending", "fingerprint", "answers", "vitals"]);

const encoded = Form.filled(ServerEdit);
const encodedAccess = Form.filled(ServerAccess);
export const filled = (server: ServerView): EditValues => encoded(unchanged(server));

/** What was tried, or a server of which nothing is known but its panel. */
export const accessValues = (tried: ServerAccess | null, module: PanelName): AccessValues =>
  tried === null ? { module, hostname: "", port: null, verified: true, username: "" } : encodedAccess(tried);

/** What the test has found out stands there already. */
export const foundPlace = ({ address, nameservers }: ServerTrial): PlaceValues => ({
  name: "",
  ip: address ?? "",
  nameservers,
  maxAccounts: null,
  disabled: false,
  groupName: "",
  location: "",
  monthlyCost: null,
  publicName: "",
  checks: ServerCheck.literals,
  statusUrl: null,
});

/** What a server is asked every minute and does not answer. */
export const silentAt = ({ answers }: ServerView) => Array.filter(answers, ({ isAnswering }) => !isAnswering);

/** How a server is, in a word. That it does not answer matters more than whether anything new is set up there. */
export const ServerState = <M>(h: Html.H<M>, { setup: { servers: own } }: StaffTexts, server: ServerView) => {
  const { accounts, disabled, maxAccounts } = server;
  if (Array.isReadonlyArrayNonEmpty(silentAt(server))) return Status(h, "bad", own.silent);
  if (disabled) return Status(h, "quiet", own.closed);
  return maxAccounts !== null && accounts >= maxAccounts ? Status(h, "warn", own.full) : Status(h, "good", own.open);
};

/** Whether what is asked of a server works. */
export const AnswerBadge = <M>(
  h: Html.H<M>,
  { setup: { servers: own } }: StaffTexts,
  { isAnswering }: ServerView["answers"][number],
) => (isAnswering ? Status(h, "good", own.answers) : Status(h, "bad", own.silent));

/** The panel of a server among those that there are. One whose plugin is gone is none of them. */
export const panelIn = (panels: ReadonlyArray<PanelView>, module: string) =>
  Array.findFirst(panels, ({ name }) => name === module);

/** What the secret of a server is called: a key lets wsctl in by itself, so whoever has one leaves the user name out. */
export const secretOf = ({ access }: PanelView, username: string) =>
  username === "" ? (access.key ?? access.user?.secret) : access.user?.secret;

const AccessFields = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  words: Wording,
  { setup: { servers: own } }: StaffTexts,
  cell: Form.Cell<Entrance, Whole>,
  panel: Option.Option<PanelView>,
  isStored: boolean,
) => {
  const { username } = cell.value;
  const { access, port } = Option.getOrElse(panel, () => ({ access: { user: null, key: null }, port: null }));
  const secret = Option.getOrUndefined(Option.map(panel, (known) => secretOf(known, username)));
  const said = ({ hint, label }: NonNullable<PanelView["access"]["key"]>) => ({
    label: words.translate(label),
    hint: hint === null ? undefined : words.translate(hint),
  });
  return [
    fields.text(Form.at(cell, "hostname"), { label: own.hostname }),
    fields.optionalInteger(Form.at(cell, "port"), { label: own.port, none: port === null ? own.usualPort : `${port}` }),
    access.user !== null &&
      fields.text(Form.at(cell, "username"), { ...said(access.user.name), isDemanded: access.key === null }),
    secret && fields.secret(Form.at(cell, "secret"), { ...said(secret), isStored }),
    fields.checkbox(Form.at(cell, "verified"), { label: own.verified }),
  ] as const;
};

/** Everything but how wsctl gets in, in the parts in which people think of it. */
const PlaceFields = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  { messages: { vocabulary } }: Wording,
  { setup }: StaffTexts,
  cell: Form.Cell<PlaceValues, Whole>,
  /** That of the operator, in which a server costs. */
  currency: Option.Option<Currency>,
) => {
  const own = setup.servers;
  const disabled = Form.at(cell, "disabled");
  return [
    fields.group(
      "room",
      { label: own.allocation },
      fields.text(Form.at(cell, "name"), { label: setup.name }),
      fields.text(Form.at(cell, "groupName"), { label: own.group }),
      fields.optionalInteger(Form.at(cell, "maxAccounts"), { label: own.maxAccounts, none: own.noLimit }),
      Option.getOrNull(
        Option.map(currency, (standard) =>
          fields.optionalAmount(Form.at(cell, "monthlyCost"), standard, { label: own.monthlyCost }),
        ),
      ),
      fields.checkbox(
        { path: "accepts", value: !disabled.value, set: (accepts) => disabled.set(!accepts) },
        { label: own.accepts },
      ),
    ),
    fields.group(
      "customers",
      { label: own.forCustomers },
      fields.text(Form.at(cell, "publicName"), { label: own.publicName, hint: own.publicNameHint }),
      fields.text(Form.at(cell, "ip"), { label: own.ip }),
      fields.lines(Form.at(cell, "nameservers"), { label: own.nameservers, hint: own.nameserversHint, rows: 3 }),
    ),
    fields.group(
      "network",
      { label: own.network },
      fields.text(Form.at(cell, "location"), { label: own.location }),
      fields.optionalText(Form.at(cell, "statusUrl"), { label: own.statusUrl, type: "url" }),
      fields.checks(Form.at(cell, "checks"), {
        label: own.checks,
        hint: own.checksHint,
        options: Array.map(ServerCheck.literals, (value) => ({ value, label: vocabulary.serverCheck[value] })),
      }),
    ),
  ] as const;
};

/** What is asked first about a new server. Its panel is chosen once. */
export const TryInputs = <M, State extends Form.Drawn<M> | null>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<AccessValues>,
  panels: ReadonlyArray<PanelView>,
  /** How the last test went. */
  state: State,
) => {
  const fields = Fields.of(h, words, form);
  const own = texts.setup.servers;
  const { value } = form.whole;
  const entrance: Form.Cell<Entrance, AccessValues> = {
    path: "",
    value,
    // A secret that is emptied is left out, and must not stay from before.
    set: (next) => ({ ...Struct.omit(value, ["secret"]), ...next }),
  };
  return fields.form(
    h.div.class("row-apart").children(h.h2(own.access), state),
    h.div.class("form-pairs").children(
      h.div.class("stack").children(
        fields.select(fields.cell("module"), {
          label: own.panel,
          hint: own.panelHint,
          options: Array.map(
            Array.filter(panels, ({ enabled }) => enabled),
            ({ label, name }) => ({ value: name, label: words.translate(label) }),
          ),
        }),
        ...AccessFields(fields, words, texts, entrance, panelIn(panels, value.module), false),
      ),
    ),
    fields.submit(own.trial.run),
  );
};

export const AddInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<PlaceValues>,
  currency: Option.Option<Currency>,
  back: string,
) => {
  const fields = Fields.of(h, words, form);
  return fields.sheet(
    ...PlaceFields(fields, words, texts, form.whole, currency),
    fields.finish(words.messages.common.save, back),
  );
};

export const EditInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<EditValues>,
  panel: Option.Option<PanelView>,
  currency: Option.Option<Currency>,
  back: string,
) => {
  const fields = Fields.of(h, words, form);
  const { value } = form.whole;
  return fields.sheet(
    ...PlaceFields(fields, words, texts, { path: "", value, set: (next) => ({ ...value, ...next }) }, currency),
    fields.group(
      "access",
      { label: texts.setup.servers.access },
      ...AccessFields(
        fields,
        words,
        texts,
        { path: "", value, set: (next) => ({ ...Struct.omit(value, ["secret"]), ...next }) },
        panel,
        true,
      ),
    ),
    fields.finish(words.messages.common.save, back),
  );
};
