/**
 * Sends what happened to a program or to a channel of a chat, in the form
 * that each of them takes. What people wrote is never markup there, and
 * calls nobody.
 *
 * https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md
 * https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks
 * https://docs.discord.com/developers/resources/webhook#execute-webhook
 * https://learn.microsoft.com/en-us/connectors/teams/#when-a-teams-webhook-request-is-received
 * https://core.telegram.org/bots/api#sendmessage
 */
import { Array, DateTime, Effect, identity, Match, pipe, Redacted, String } from "effect";
import { Mac } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import type { Destination } from "#domain/Hooks";

import type { Telling } from "../hooks/Telling.ts";
import { without } from "./Discretion.ts";
import { type Answer, exchange, Http, isSuccess } from "./Http.ts";
import { type ModuleError, refused, unreachable } from "./ModuleError.ts";

export type Channelled = Exclude<Destination, { readonly _tag: "Mail" }>;

/** What is sent: to programs the event itself as JSON, with the keys to sign it with, and to people what it tells. */
export interface Parcel {
  readonly id: string;
  readonly json: string;
  readonly secrets: ReadonlyArray<Redacted.Redacted>;
  readonly telling: Telling;
}

/** What a signing secret begins with, by which programs recognise it. */
export const secretPrefix = "whsec_";

const encoder = new TextEncoder();

/** One signature for each secret. A program takes the event if one of them is right. */
const signaturesOf = Effect.fnUntraced(function* (content: string, secrets: Parcel["secrets"]) {
  const mac = yield* Mac.Mac;
  const signatures = yield* Effect.forEach(secrets, (secret) =>
    Effect.gen(function* () {
      const bytes = yield* Effect.fromResult(Base64.decode(String.slice(secretPrefix.length)(Redacted.value(secret))));
      const key = yield* Mac.key(Mac.hmacSha256, bytes);
      return `v1,${Base64.encode(yield* mac.sign(key, encoder.encode(content)))}`;
    }),
  ).pipe(Effect.orDie);
  return Array.join(signatures, " ");
});

const cut =
  (length: number) =>
  (text: string): string =>
    text.length <= length ? text : `${String.slice(0, length - 1)(text).toWellFormed()}…`;

/** Between the two, where nobody sees it, so that a chat does not take them for a call or a link. */
const joiner = "\u2060";

/** Slack knows three characters by which markup begins. Others that take its messages know calls and links by more. */
const forSlack = (text: string): string =>
  pipe(
    text,
    String.replaceAll("&", "&amp;"),
    String.replaceAll("<", "&lt;"),
    String.replaceAll(">", "&gt;"),
    String.replaceAll("@", `@${joiner}`),
    String.replaceAll("](", `]${joiner}(`),
  );

const forDiscord = (text: string): string => String.replaceAll(/[\\*_~`|>[\]()#:-]/gu, "\\$&")(text);

/** For those who take a text: what happened, and what there is to know about it, line by line. */
const textOf = (
  { facts, link, title }: Telling,
  write: (text: string) => string,
  writeLink: (link: NonNullable<Telling["link"]>) => string,
): string =>
  Array.join(
    [
      write(title),
      ...Array.map(facts, ({ name, value }) => write(`${name}: ${value}`)),
      ...Array.map(Array.fromNullishOr(link), writeLink),
    ],
    "\n",
  );

const post = (url: string, body: unknown) => HttpClientRequest.post(url).pipe(HttpClientRequest.bodyJsonUnsafe(body));

/** A card of Teams, in the kind of text that knows no markup. */
const cardOf = ({ facts, link, title }: Telling) => ({
  type: "message",
  attachments: [
    {
      contentType: "application/vnd.microsoft.card.adaptive",
      contentUrl: null,
      content: {
        $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
        type: "AdaptiveCard",
        version: "1.2",
        body: [
          { type: "RichTextBlock", inlines: [{ type: "TextRun", text: cut(1000)(title), weight: "bolder" }] },
          ...Array.map(facts, ({ name, value }) => ({
            type: "RichTextBlock",
            spacing: "none",
            inlines: [
              { type: "TextRun", text: `${name}: `, isSubtle: true },
              { type: "TextRun", text: cut(1000)(value) },
            ],
          })),
        ],
        actions: link === null ? [] : [{ type: "Action.OpenUrl", title: link.label, url: link.href }],
      },
    },
  ],
});

const requestFor = (destination: Channelled, { id, json, secrets, telling }: Parcel) =>
  Match.valueTags(destination, {
    Program: ({ url }) =>
      Effect.gen(function* () {
        const timestamp = `${Math.floor(DateTime.toEpochMillis(yield* DateTime.now) / 1000)}`;
        return HttpClientRequest.post(url).pipe(
          HttpClientRequest.bodyText(json, "application/json"),
          HttpClientRequest.setHeaders({
            "webhook-id": id,
            "webhook-timestamp": timestamp,
            "webhook-signature": yield* signaturesOf(`${id}.${timestamp}.${json}`, secrets),
          }),
        );
      }),
    Slack: ({ url }) =>
      Effect.succeed(
        post(Redacted.value(url), {
          text: textOf(telling, forSlack, ({ href, label }) => `<${forSlack(href)}|${forSlack(label)}>`),
          unfurl_links: false,
          unfurl_media: false,
        }),
      ),
    Discord: ({ url }) =>
      Effect.succeed(
        post(Redacted.value(url), {
          embeds: [
            {
              title: cut(256)(forDiscord(telling.title)),
              ...(telling.link === null ? {} : { url: telling.link.href }),
              fields: Array.map(telling.facts, ({ name, value }) => ({
                name: cut(256)(name),
                value: cut(1024)(forDiscord(value)),
              })),
            },
          ],
          allowed_mentions: { parse: [] },
        }),
      ),
    Teams: ({ url }) => Effect.succeed(post(Redacted.value(url), cardOf(telling))),
    Telegram: ({ chat, token }) =>
      Effect.succeed(
        post(`https://api.telegram.org/bot${encodeURIComponent(Redacted.value(token))}/sendMessage`, {
          chat_id: chat,
          text: cut(4096)(textOf(telling, identity, ({ href }) => href)),
          link_preview_options: { is_disabled: true },
        }),
      ),
  });

/** Sends it, and answers with what came back, whatever that means. */
export const send = Effect.fn("Channels.send")(function* (destination: Channelled, parcel: Parcel) {
  const { outward } = yield* Http;
  const request = yield* requestFor(destination, parcel);
  const answer = yield* exchange(outward, HttpClientRequest.setHeader(request, "user-agent", "wsctl")).pipe(
    Effect.timeoutOrElse({
      duration: "15 seconds",
      orElse: () => unreachable("There was no answer within 15 seconds."),
    }),
  );
  return { ...answer, text: without([destination, parcel.secrets], answer.text) };
});

const busy = 429;
const gone = 410;

/**
 * Whether an answer says that it has arrived. A program may be under repair,
 * so it is asked again unless it says that it wants no more. A channel that
 * says no will say so again.
 */
export const judge = (destination: Channelled, answer: Answer): Effect.Effect<void, ModuleError> => {
  if (isSuccess(answer)) return Effect.void;
  const { status, text } = answer;
  const detail = Array.join([`${status}`, ...Array.filter([cut(200)(text)], String.isNonEmpty)], " ");
  const isFinal = destination._tag === "Program" ? status === gone : status >= 400 && status < 500 && status !== busy;
  return isFinal ? refused(detail) : unreachable(detail);
};
