/** How the customer gets into a service: into its control panel with one press, and with other programs by what those ask for. */
import { Array, Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import * as Revealed from "#components/Revealed";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { minimumLength, NewPassword } from "#domain/Password";
import { OwnServiceView } from "#domain/Services";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Access, ShowPassword } from "./Access.ts";
import { Tabs, titleOf } from "./Frame.ts";
import { OpenPanel } from "./OpenPanel.ts";
import { rightsOf } from "./Rights.ts";

class SetPanelPassword extends UiHttpApi.CommandService<SetPanelPassword>()("customer/SetPanelPassword", {
  ...commands,
  group: "services",
  endpoint: "setPassword",
  invalidates: () => [],
}) {}
class NewPanelPassword extends UiHttpApi.CommandService<NewPanelPassword>()("customer/NewPanelPassword", {
  ...commands,
  group: "services",
  endpoint: "newPassword",
  invalidates: () => [],
}) {}

const PasswordForm = Form.about("PasswordForm", ServiceId, {
  input: Schema.Struct({ password: NewPassword }),
  command: SetPanelPassword,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

/** A password that the panel chooses, which is shown once. */
const PanelPassword = Revealed.make("PanelPassword", ServiceId, {
  command: NewPanelPassword,
  args: (id) => ({ params: { id } }),
  secretOf: ({ password }) => password,
});

export const Panel = Html.component({
  name: "Panel",
  props: Schema.Struct({ service: OwnServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { panel: own, parts, title } = texts.services;
      const { service } = h.props;
      const { id } = service;
      const rights = rightsOf(visit, service);
      const name = titleOf(words, service);

      return Page(h, {
        props: { title: parts.access, headTitle: title(parts.access, name), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [rights.signsIn && OpenPanel(h, { props: { id, to: null, label: own.open, look: "main" } })],
            }),
            service.isWebsite && Tabs(h, words, texts, rights, service, "access"),
            h.div.class("columns columns-l").children(
              Array.isReadonlyArrayNonEmpty(rights.shortcuts) &&
                Part(
                  h,
                  { title: own.title },
                  Table(h, words, {
                    rows: rights.shortcuts,
                    key: (shortcut) => shortcut,
                    columns: [
                      { name: texts.services.pieces.piece, cell: (shortcut) => own.shortcut[shortcut] },
                      {
                        name: null,
                        cell: (to) =>
                          OpenPanel(h, {
                            key: to,
                            props: { id, to, label: texts.services.pieces.open, look: "text" },
                          }),
                      },
                    ],
                  }),
                ),
              Part(
                h,
                { title: own.access },
                Access(h, words, texts, service, rights.seesPassword),
                rights.password === "reader" &&
                  PasswordForm(h, {
                    props: { success: own.passwordDone, subject: id, initial: { password: Redacted.make("") } },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.password(fields.cell("password"), {
                          label: own.password,
                          hint: own.passwordHint(words.format.number(minimumLength)),
                          autocomplete: "new-password",
                        }),
                        fields.submit(own.changePassword, "side"),
                      );
                    },
                  }),
                rights.password === "panel" &&
                  PanelPassword(h, {
                    props: {
                      id,
                      label: own.newPassword,
                      doubt: { question: own.newPasswordQuestion(name), consequence: own.newPasswordConsequence },
                    },
                  }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([SetPanelPassword.layer, NewPanelPassword.layer, ShowPassword.layer]));
