/** How a domain is signed (DNSSEC): a switch for it, and what is known of its keys. */
import { Array, Equal, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { type Command, Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { algorithmNames, digestNames, SigningKey, type Signing as Keys } from "#domain/Signing";
import type { HostName } from "#domain/Text";

import * as Action from "../Action.ts";
import { Copyable } from "../Copyable.ts";
import type { Failure } from "../Failure.ts";
import { Loaded } from "../Loaded.ts";
import { Part } from "../Record.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Facts, type Mood, Status } from "../Show.ts";
import * as Toggle from "../Toggle.ts";
import { type Wording, Words } from "../Words.ts";

export class GetSigning extends UiHttpApi.QueryService<GetSigning>()("registrar/GetSigning", {
  ...asked,
  endpoint: "signing",
}) {}
class Sign extends UiHttpApi.CommandService<Sign>()("registrar/Sign", { ...told, endpoint: "sign" }) {}
class Unsign extends UiHttpApi.CommandService<Unsign>()("registrar/Unsign", { ...told, endpoint: "unsign" }) {}

const Subject = Schema.Struct({ id: DomainId, keys: Schema.Array(SigningKey) });

type Switching = Command.Unmatched<unknown, Failure, Sign | Unsign, "Effect">;

/** Whoever switches it on has the registry know the very keys that the page shows. */
const SigningSwitch = Toggle.make(
  "SigningSwitch",
  Subject,
  ({ id, keys }, isOn): Switching =>
    isOn ? Sign.make({ params: { id }, payload: { keys } }) : Unsign.make({ params: { id } }),
  "services.commands",
).pipe(Component.provide([Sign.layer, Unsign.layer]));

const RenewButton = Action.make("RenewKeysButton", Subject, {
  command: Sign,
  needs: "services.commands",
  args: ({ id, keys }) => ({ params: { id }, payload: { keys } }),
}).pipe(Component.provide(Sign.layer));

type State = "broken" | "off" | "on" | "silent" | "unsigned";

const isAmong = (keys: ReadonlyArray<SigningKey>) => (key: SigningKey) =>
  Array.some(keys, (other) => Equal.equals(other, key));
const haveSame = (one: ReadonlyArray<SigningKey>, other: ReadonlyArray<SigningKey>) =>
  one.length === other.length && Array.every(one, isAmong(other));

/** How the keys of both sides fit together. */
const stateOf = ({ published, registered }: Keys): State => {
  if (Array.isReadonlyArrayEmpty(registered))
    return published === null ? "silent" : Array.isReadonlyArrayEmpty(published) ? "unsigned" : "off";
  if (published === null) return "silent";
  return Array.some(registered, isAmong(published)) ? "on" : "broken";
};

const moods: Readonly<Record<State, Mood>> = {
  on: "good",
  off: "quiet",
  broken: "bad",
  silent: "warn",
  unsigned: "quiet",
};

const numbered = (number: number, name: string | undefined) =>
  name === undefined ? `${number}` : `${number} · ${name}`;

/** What it is among the settings of a domain. There is nothing to switch on where the name servers do not sign. */
export const signingLine = <M>(
  h: Html.H<M>,
  words: Wording,
  { id, name }: { readonly id: DomainId; readonly name: HostName },
  result: AsyncResult.AsyncResult<Keys, Failure>,
) => {
  const { signing: own, unanswered } = words.messages.registry;
  const host = words.format.host(name);
  const keys = Option.getOrNull(AsyncResult.value(result));
  const isOn = keys !== null && Array.isReadonlyArrayNonEmpty(keys.registered);
  const published = keys?.published ?? [];
  const state = keys === null ? null : stateOf(keys);
  return {
    key: "signing",
    name: own.title,
    about:
      state === null
        ? AsyncResult.isFailure(result)
          ? unanswered
          : ""
        : state === "on" || state === "off"
          ? ""
          : own.state[state],
    end:
      keys !== null &&
      (isOn || Array.isReadonlyArrayNonEmpty(published)) &&
      SigningSwitch(h, {
        props: {
          subject: { id, keys: published },
          id: `signing-${id}`,
          isOn,
          label: own.title,
          isBare: true,
          told: { on: own.on(host), off: own.off(host) },
        },
      }),
  };
};

export const Signing = Html.component({
  name: "DomainSigning",
  props: Schema.Struct({ id: DomainId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { signing: { query: GetSigning, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { signing: own } = words.messages.registry;
      const Listed = (title: string, keys: ReadonlyArray<SigningKey>) =>
        Array.isReadonlyArrayNonEmpty(keys) &&
        h.section.class("stack stack-s").children(
          h.h3(title),
          ...Array.map(keys, ({ algorithm, digest, digestType, keyTag }) => {
            const fact = (name: string, text: string, copied = text) =>
              [
                name,
                h.code(Copyable(h, { key: Array.join([title, digest, name], " "), props: { text, copied } })),
              ] as const;
            return h.div
              .key(digest)
              .children(
                Facts(h, [
                  fact(own.keyTag, `${keyTag}`),
                  fact(own.algorithm, numbered(algorithm, algorithmNames[algorithm]), `${algorithm}`),
                  fact(own.digestType, numbered(digestType, digestNames[digestType]), `${digestType}`),
                  fact(own.digest, digest),
                ]),
              );
          }),
        );
      return Part(
        h,
        { title: own.title },
        Loaded(h, words, h.queries.signing, (keys) => {
          const state = stateOf(keys);
          const { published, registered } = keys;
          return h.div.class("stack").children(
            Facts(h, [[own.stateName, Status(h, moods[state], own.state[state])]]),
            // Name servers change their keys now and then, and sign with both for a while.
            Array.isReadonlyArrayNonEmpty(registered) &&
              published !== null &&
              Array.isReadonlyArrayNonEmpty(published) &&
              !haveSame(registered, published) &&
              RenewButton(h, {
                props: { subject: { id: h.props.id, keys: published }, label: own.renew, success: own.renewed },
              }),
            Listed(own.registered, registered),
            published !== null && !haveSame(registered, published) && Listed(own.published, published),
          );
        }),
      );
    },
  })
  .pipe(Component.provide(GetSigning.layer));
