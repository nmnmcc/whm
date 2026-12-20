import { NodeCrypto } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Redacted, Schema } from "effect";
import { TestClock } from "effect/testing";

import { type Channelled, judge, type Parcel, send } from "#server/modules/Channels";

import { type Reply, simulate } from "../../support/http.ts";

const parcel: Parcel = {
  id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
  json: '{"test": 2432232314}',
  secrets: [Redacted.make("whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw")],
  telling: {
    title: "<!channel> *Ada* & @here",
    facts: [{ name: "Subject", value: "[Click](https://evil.example) _now_ #1" }],
    link: { label: "Open in wsctl", href: "https://my.example/admin/tickets/1" },
  },
};

/** What a channel got, which answers as told. */
const sending = (destination: Channelled, reply: Reply = { body: "ok" }) =>
  Effect.gen(function* () {
    const { http, received } = yield* simulate(() => reply);
    const answer = yield* Effect.provide(send(destination, parcel), yield* Layer.build(http));
    const [request] = yield* received;
    assert(request !== undefined);
    assert.isTrue(request.isGuarded);
    assert.strictEqual(request.method, "POST");
    return { answer, request };
  });

const json = Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown));

const Cards = Schema.fromJsonString(
  Schema.Struct({ attachments: Schema.Array(Schema.Struct({ content: Schema.JsonObject })) }),
);

const secret = Redacted.make("https://channel.example/secret");

/** What an answer with a status means. */
const outcome = (destination: Channelled, status: number) =>
  Effect.gen(function* () {
    const { answer } = yield* sending(destination, { status, body: "Because." });
    return yield* Effect.match(judge(destination, answer), {
      onSuccess: () => "arrived",
      onFailure: ({ detail, reason }) => `${reason} ${detail}`,
    });
  });

layer(NodeCrypto.layer)("Channels", (test) => {
  test.effect("sign for programs as Standard Webhooks says", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2021-02-25T15:02:10Z")));
      const url = "https://program.example/events?from=wsctl";
      const { request } = yield* sending({ _tag: "Program", url });
      assert.strictEqual(request.url.href, url);
      assert.strictEqual(request.body, parcel.json);
      // The libraries of Standard Webhooks are tested with the same example.
      assert.deepInclude(request.headers, {
        "content-type": "application/json",
        "webhook-id": parcel.id,
        "webhook-timestamp": "1614265330",
        "webhook-signature": "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
      });
    }),
  );

  test.effect("write to Slack without calling anybody", () =>
    Effect.gen(function* () {
      const { request } = yield* sending({ _tag: "Slack", url: secret });
      assert.strictEqual(request.url.href, Redacted.value(secret));
      assert.deepStrictEqual(yield* json(request.body), {
        text:
          "&lt;!channel&gt; *Ada* &amp; @\u2060here\n" +
          "Subject: [Click]\u2060(https://evil.example) _now_ #1\n" +
          "<https://my.example/admin/tickets/1|Open in wsctl>",
        unfurl_links: false,
        unfurl_media: false,
      });
    }),
  );

  test.effect("write to Discord without markup", () =>
    Effect.gen(function* () {
      const { request } = yield* sending({ _tag: "Discord", url: secret });
      assert.deepStrictEqual(yield* json(request.body), {
        embeds: [
          {
            title: "<!channel\\> \\*Ada\\* & @here",
            url: "https://my.example/admin/tickets/1",
            fields: [{ name: "Subject", value: "\\[Click\\]\\(https\\://evil.example\\) \\_now\\_ \\#1" }],
          },
        ],
        allowed_mentions: { parse: [] },
      });
    }),
  );

  test.effect("write cards for Teams", () =>
    Effect.gen(function* () {
      const { request } = yield* sending({ _tag: "Teams", url: secret });
      const { attachments } = yield* Schema.decodeEffect(Cards)(request.body);
      assert.deepInclude(attachments[0]?.content, {
        type: "AdaptiveCard",
        actions: [{ type: "Action.OpenUrl", title: "Open in wsctl", url: "https://my.example/admin/tickets/1" }],
      });
    }),
  );

  test.effect("write to Telegram as the bot, in plain text", () =>
    Effect.gen(function* () {
      const token = Redacted.make("123456:ABC-DEF");
      const { request } = yield* sending({ _tag: "Telegram", token, chat: "@example" });
      assert.strictEqual(request.url.href, "https://api.telegram.org/bot123456%3AABC-DEF/sendMessage");
      assert.deepStrictEqual(yield* json(request.body), {
        chat_id: "@example",
        text:
          "<!channel> *Ada* & @here\nSubject: [Click](https://evil.example) _now_ #1\n" +
          "https://my.example/admin/tickets/1",
        link_preview_options: { is_disabled: true },
      });
    }),
  );

  test.effect("know an answer that another try would not change", () =>
    Effect.gen(function* () {
      const program: Channelled = { _tag: "Program", url: "https://program.example/" };
      const slack: Channelled = { _tag: "Slack", url: secret };
      const statuses = [200, 302, 404, 410, 429, 500];
      assert.deepStrictEqual(yield* Effect.forEach(statuses, (status) => outcome(program, status)), [
        "arrived",
        "Unreachable 302 Because.",
        "Unreachable 404 Because.",
        "Refused 410 Because.",
        "Unreachable 429 Because.",
        "Unreachable 500 Because.",
      ]);
      assert.deepStrictEqual(yield* Effect.forEach(statuses, (status) => outcome(slack, status)), [
        "arrived",
        "Unreachable 302 Because.",
        "Refused 404 Because.",
        "Refused 410 Because.",
        "Unreachable 429 Because.",
        "Unreachable 500 Because.",
      ]);
    }),
  );
});
