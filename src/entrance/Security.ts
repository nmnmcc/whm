/** How someone signs in, where they are signed in, and what makes that safer. Customers, contacts and staff have the same. */
import { Array, type DateTime, Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { SwitchButton } from "#components/Button";
import type { Sender } from "#components/Form";
import { Log } from "#components/Log";
import { Part } from "#components/Record";
import { Day, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import type { Wording } from "#components/Words";
import { hasSecondStep, type NoticeChoice, type SignInPart, type SignInView } from "#domain/Credentials";
import { PasskeyId, SessionId } from "#domain/Ids";
import { codesEach } from "#domain/Password";
import type { SessionView, SignInEvent } from "#domain/Sessions";
import { SignInNotice } from "#domain/Vocabulary";

/** What a side can do about it on the page itself. */
interface Calls<Forget, Disable, Remove, End, EndOthers, Choose> {
  readonly removePassword: Sender<{}, void, Forget>;
  readonly disableTotp: Sender<{}, void, Disable>;
  readonly removePasskey: Sender<{ readonly params: { readonly id: PasskeyId } }, void, Remove>;
  readonly endSession: Sender<{ readonly params: { readonly id: SessionId } }, void, End>;
  readonly endOtherSessions: Sender<{}, void, EndOthers>;
  readonly chooseNotice: Sender<
    { readonly params: { readonly notice: SignInNotice }; readonly payload: typeof NoticeChoice.Type },
    void,
    Choose
  >;
}

type Cell<M> = View.Children<M>[number];

/** One way to sign in, which is on or off, and can be changed. */
interface Way<Switch, Change> {
  readonly key: string;
  readonly name: string;
  readonly details: string;
  readonly lastUsedAt: DateTime.Utc | null;
  readonly toggle: Switch;
  readonly change: Change;
}

/** Says at the top of the page that someone has to set up a second step, if they were sent there for that, and how to go on once they did. */
export const Demand = <M>(
  h: Html.H<M>,
  { messages }: Wording,
  signIn: SignInView,
  /** Where someone goes on who was sent here to set up a second step before anything else. */
  onward: string | null,
) => {
  const { demanded, goOn, ready } = messages.entrance.security;
  if (!hasSecondStep(signIn)) {
    return signIn.isDemanded ? h.p.class("notice notice-bad").children(demanded) : null;
  }
  return onward === null ? null : h.p(ready, " ", h.a.attrs({ href: onward, rel: "external" }).children(goOn));
};

/** A link at the end of a row, which says of what it is to whoever only hears it. */
export const ChangeLink = <M>(h: Html.H<M>, label: string, of: string, href: string) =>
  h.a.attrs({ href, "aria-label": `${label} ${of}` }).children(label);

/** The same as one kind of thing, whatever they are switched and changed with. */
const alike = <One extends Way<unknown, unknown>>(way: One): Way<One["toggle"], One["change"]> => way;

const WaysTable = <M, Switch extends Cell<M>, Change extends Cell<M>>(
  h: Html.H<M>,
  words: Wording,
  ways: ReadonlyArray<Way<Switch, Change>>,
) => {
  const { security } = words.messages.entrance;
  const own = security.ways;
  return Part(
    h,
    { title: own.title },
    Table(h, words, {
      rows: ways,
      empty: { add: null },
      key: ({ key }) => key,
      columns: [
        { name: own.way, cell: ({ name }) => name },
        { name: own.details, cell: ({ details }) => details },
        {
          name: security.lastUsed,
          cell: ({ lastUsedAt }) => (lastUsedAt === null ? null : Day(h, words, words.format.dayOf(lastUsedAt))),
        },
        { name: own.isOn, isShort: true, cell: ({ toggle }) => toggle },
        { name: null, isShort: true, cell: ({ change }) => change },
      ],
    }),
  );
};

export const Ways = <M, One extends Way<Cell<M>, Cell<M>>>(h: Html.H<M>, words: Wording, ways: ReadonlyArray<One>) =>
  WaysTable(h, words, Array.map(ways, alike));

/** The last times that somebody signed in or tried to. */
export const SignInLog = <M>(h: Html.H<M>, words: Wording, events: ReadonlyArray<SignInEvent>) => {
  const { format, messages } = words;
  const { log } = messages.entrance.security;
  return Part(
    h,
    { title: log.title },
    Array.isReadonlyArrayEmpty(events)
      ? h.p.class("faint").children(log.none)
      : Log(
          h,
          Array.map(events, ({ at, device, id, ip, outcome }) => ({
            key: id,
            when: format.instant(at),
            who: `${messages.device(device)} · ${ip}`,
            what:
              outcome._tag === "Entered"
                ? Array.isReadonlyArrayNonEmpty(outcome.ways)
                  ? format.list(Array.map(outcome.ways, (way) => messages.vocabulary.signInWay[way]))
                  : log.unknown
                : Status(h, "bad", log.times(messages.vocabulary.guessed[outcome.guessed], outcome.times)),
          })),
        ),
  );
};

/** Makes what is on the page for one of the two sides, with its calls. */
export const make = <Forget, Disable, Remove, End, EndOthers, Choose>(
  calls: Calls<Forget, Disable, Remove, End, EndOthers, Choose>,
) => {
  const PasswordSwitch = Action.make("PasswordSwitch", Schema.Null, {
    command: calls.removePassword,
    args: () => ({}),
  });
  const AuthenticatorSwitch = Action.make("AuthenticatorSwitch", Schema.Null, {
    command: calls.disableTotp,
    args: () => ({}),
  });
  const PasskeyRemoval = Action.make("PasskeyRemoval", PasskeyId, {
    command: calls.removePasskey,
    args: (id) => ({ params: { id } }),
  });
  const EndSession = Action.make("EndSession", SessionId, {
    command: calls.endSession,
    args: (id) => ({ params: { id } }),
  });
  const EndOtherSessions = Action.make("EndOtherSessions", Schema.Null, {
    command: calls.endOtherSessions,
    args: () => ({}),
  });
  const NoticeSwitch = Toggle.make("NoticeSwitch", SignInNotice, (notice, isWanted) =>
    calls.chooseNotice.make({ params: { notice }, payload: { isWanted } }),
  );

  return {
    Passkeys: <M>(h: Html.H<M>, words: Wording, { passkeys: all }: SignInView, adding: string) => {
      const { format, messages } = words;
      const { added, lastUsed, name: nameOf, never, passkeys, remove } = messages.entrance.security;
      return Part(
        h,
        { title: passkeys.title, more: h.a.attr("href", adding).children(passkeys.add) },
        Table(h, words, {
          rows: all,
          empty: { text: passkeys.none, add: null },
          key: ({ id }) => id,
          columns: [
            { name: nameOf, cell: ({ name }) => name },
            { name: added, cell: ({ createdAt }) => Day(h, words, format.dayOf(createdAt)) },
            {
              name: lastUsed,
              cell: ({ lastUsedAt }) => (lastUsedAt === null ? never : Moment(h, words, lastUsedAt)),
            },
            {
              name: null,
              isShort: true,
              cell: ({ id, name }) =>
                PasskeyRemoval(h, {
                  key: id,
                  props: {
                    subject: id,
                    label: remove,
                    look: "text",
                    doubt: { question: passkeys.question(name), consequence: passkeys.consequence },
                  },
                }),
            },
          ],
        }),
      );
    },

    /** What everybody has: a password, an authenticator, and codes for when all else is lost. */
    ways: <M>(
      h: Html.H<M>,
      { format, messages: { entrance } }: Wording,
      signIn: SignInView,
      /** Where each is changed, and what has it open. */
      hrefTo: (part: SignInPart) => string,
      opening: (part: SignInPart) => M,
    ) => {
      const { codes, password, totp } = entrance.security;
      const { codesLeft, lastUses, onlyWay, passwordSince, totpSince } = signIn;
      const day = (at: DateTime.Utc) => format.day(format.dayOf(at));
      const setUp = (label: string, part: SignInPart) =>
        SwitchButton(h, { label, isOn: false, onPress: opening(part) });
      return [
        {
          key: "password",
          name: password.title,
          details: passwordSince === null ? "" : password.changed(day(passwordSince)),
          lastUsedAt: lastUses.password,
          toggle:
            passwordSince === null
              ? setUp(password.title, "password")
              : PasswordSwitch(h, {
                  props: {
                    subject: null,
                    label: password.title,
                    isOn: true,
                    isOff: onlyWay === "password",
                    doubt: { question: password.question, consequence: password.consequence },
                  },
                }),
          change: passwordSince !== null && ChangeLink(h, password.change, password.title, hrefTo("password")),
        },
        {
          key: "authenticator",
          name: totp.title,
          details: totpSince === null ? "" : totp.since(day(totpSince)),
          lastUsedAt: lastUses.totp,
          toggle:
            totpSince === null
              ? setUp(totp.title, "authenticator")
              : AuthenticatorSwitch(h, {
                  props: {
                    subject: null,
                    label: totp.title,
                    isOn: true,
                    doubt: { question: totp.question, consequence: totp.consequence },
                  },
                }),
          change: totpSince !== null && ChangeLink(h, password.change, totp.title, hrefTo("authenticator")),
        },
        ...(hasSecondStep(signIn)
          ? [
              {
                key: "codes",
                name: codes.title,
                details: codes.left(format.number(codesLeft), format.number(codesEach)),
                lastUsedAt: lastUses.recovery_code,
                toggle: null,
                change: h.a.attr("href", hrefTo("codes")).children(codes.renew),
              },
            ]
          : []),
      ];
    },

    /** Where somebody is signed in. */
    Devices: <M>(h: Html.H<M>, words: Wording, sessions: ReadonlyArray<SessionView>) => {
      const { messages } = words;
      const { devices, lastUsed } = messages.entrance.security;
      return Part(
        h,
        {
          title: devices.title,
          more:
            sessions.length > 1 &&
            EndOtherSessions(h, {
              props: {
                subject: null,
                label: devices.others,
                look: "text",
                doubt: { question: devices.question, consequence: devices.consequence },
              },
            }),
        },
        Table(h, words, {
          rows: sessions,
          empty: { add: null },
          key: ({ id }) => id,
          columns: [
            { name: devices.device, cell: ({ device }) => messages.device(device) },
            { name: devices.network, cell: ({ ip }) => ip },
            { name: devices.since, cell: ({ createdAt }) => Day(h, words, words.format.dayOf(createdAt)) },
            {
              name: lastUsed,
              cell: ({ isHere, seenAt }) => (isHere ? devices.isHere : Moment(h, words, seenAt)),
            },
            {
              name: null,
              isShort: true,
              cell: ({ id, isHere }) =>
                !isHere &&
                EndSession(h, { key: id, props: { subject: id, label: messages.common.signOut, look: "text" } }),
            },
          ],
        }),
      );
    },

    /** What somebody has mails about that concerns all this. */
    Notices: <M>(h: Html.H<M>, { messages: { entrance, vocabulary } }: Wording, { notices: chosen }: SignInView) => {
      const { off, on, title } = entrance.security.notices;
      return Part(
        h,
        { title },
        h.div.class("field").children(
          ...Array.map(SignInNotice.literals, (notice) =>
            NoticeSwitch(h, {
              key: notice,
              props: {
                subject: notice,
                id: `sign-in ${notice}`,
                isOn: Array.contains(chosen, notice),
                label: vocabulary.signInNotice[notice],
                told: { on, off },
              },
            }),
          ),
        ),
      );
    },
  };
};
