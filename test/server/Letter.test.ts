import { assert, expect, layer } from "@effect/vitest";
import { Array, Effect, Redacted, String } from "effect";

import type { Purpose, Topic } from "#domain/Message";
import type { TemplateName } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";
import { concealed, type Facts, itemsOf } from "#server/mail/Facts";
import { compose } from "#server/mail/Letter";
import { answerIn } from "#server/mail/Quoted";
import { inquiry, Office, officeWording } from "#server/Operation";
import * as Previews from "#server/Previews";
import type { Wording } from "#server/Wording";

import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** How a mail of wsctl arrives with facts that are made up. */
const seen = (purpose: TemplateName, language: "de" | "en" | "ja" = "en") =>
  inquiry(Previews.preview({ purpose, language, specimen: null, draft: catalogs[language].mail.draft[purpose] }));

/** The same for words of the operator. */
const written = (purpose: TemplateName | Topic, ...body: ReadonlyArray<string>) =>
  inquiry(
    Previews.preview({
      purpose,
      language: "en",
      specimen: null,
      draft: { subject: "News", body: Array.join(body, "\n") },
    }),
  );

/** Words of the operator with facts that somebody else has made. */
const composed = (purpose: Purpose, body: string, factsOf: (wording: Wording) => Facts) =>
  inquiry(
    Effect.gen(function* () {
      const { settings } = yield* Office;
      const wording = yield* officeWording;
      const about = {
        facts: factsOf(wording),
        reader: null,
        ticket: undefined,
        isAnswerable: false,
        foot: [],
      };
      const words = { purpose, draft: { subject: "News", body }, ...about };
      return compose(words, wording, settings, new URL("https://my.example")).rendition;
    }),
  );

const button = /<a class="button" href="([^"]*)"[^>]*>([^<]*)<\/a>/;

layer(Post.layer)("Letters", (test) => {
  for (const name of ["InvoiceCreated", "ServiceWelcome", "DomainExpiring", "TicketReplied"] as const) {
    test.effect(`look like this: ${name}`, () =>
      Effect.gen(function* () {
        const { html } = yield* seen(name);
        expect(html).toMatchSnapshot();
      }),
    );
  }

  test.effect("lead to a page by a button, and by its address for whoever cannot see one", () =>
    Effect.gen(function* () {
      const { html, text } = yield* seen("InvoiceReminder", "de");
      const [, href = "", label] = button.exec(html) ?? [];
      assert.strictEqual(label, "Jetzt bezahlen");
      assert.include(text, `\n\n${href}\n`);
      assert.notInclude(text, "Jetzt bezahlen");
      // Within a sentence it is a link as any other, and so are those of the entries of a list.
      const own = yield* written("Customer", "See {{link}} for all.", "{{#invoices}}", "{{link}}", "{{/invoices}}");
      assert.notMatch(own.html, button);
      assert.lengthOf([...String.matchAll(/<a href="https:\/\/my\.example\/login"/g)(own.html)], 2);
    }),
  );

  test.effect("have what something costs in a table, and in the text line by line", () =>
    Effect.gen(function* () {
      const { html, text } = yield* seen("QuoteDelivered", "ja");
      assert.match(html, /<td[^>]*>ウェブホスティング M<\/td><td[^>]*align="right"[^>]*>[^<]+<\/td>/);
      // The colon only stands between the two in a sentence.
      assert.match(html, /<td[^>]*>合計<\/td><td[^>]*align="right"[^>]*>[^<]+<\/td>/);
      assert.match(text, /\n合計：\S+\n\n有効期限：/);
    }),
  );

  test.effect("have the subject above them as their title, or what their first line says instead", () =>
    Effect.gen(function* () {
      const usual = yield* seen("InvoicePaid");
      assert.match(usual.html, new RegExp(`<h1[^>]*>${RegExp.escape(usual.subject)}</h1>`, "u"));
      assert.isTrue(String.startsWith(`${usual.subject}\n\nTotal: `)(usual.text));
      // The subject is that of the ticket, by which a mail program knows the conversation.
      const answer = yield* seen("TicketReplied");
      assert.strictEqual(answer.subject, "[#ABCD2345] Question about my website");
      assert.match(answer.html, /<h1[^>]*>Ticket ABCD2345, new answer<\/h1>/);
      // A letter has none, unless whoever writes it wants one.
      assert.notInclude((yield* written("Customer", "Dear {{name}},", "", "it works.")).html, "<h1");
      assert.match(
        (yield* written("Customer", "# New rooms", "", "We move.")).html,
        /<h1[^>]*>New rooms<\/h1>\n<p>We move/,
      );
    }),
  );

  test.effect("say who has written what, and each value beside its name", () =>
    Effect.gen(function* () {
      const { html } = yield* composed(
        "TicketReplied",
        "{{actor}}, {{at}}\n{{message}}\n\nPassword: {{password}}\n{{#ip}}\nIP: {{ip}}\n{{/ip}}\nPort: 993\nhttps://help.example/mail\n\nSuspended on: {{suspendOn}}",
        () => ({ actor: "Ada", at: "today", message: "It works.", password: "a <b>", ip: "", suspendOn: "tomorrow" }),
      );
      assert.match(html, /<div class="box"[^>]*>\s*<p[^>]*>Ada, today<\/p>\s*<p>It works\.<\/p>/u);
      assert.match(html, /<td[^>]*>Password<\/td><td[^>]*monospace[^>]*>a &lt;b&gt;<\/td>/u);
      assert.notInclude(html, ">IP<");
      assert.match(html, /<td[^>]*>Port<\/td><td[^>]*>993<\/td>/u);
      assert.notInclude(html, ">https<", "an address has no name");
      assert.match(html, /<b class="bad"[^>]*>tomorrow<\/b>/u);
    }),
  );

  test.effect("say of what somebody filled in only what it is", () =>
    Effect.gen(function* () {
      const { html } = yield* composed("StaffTicket", "{{customer}}\n\n{{message}}\n\n{{items}}", ({ messages }) => ({
        customer: "Total: 5\n\nhttps://my.example/a",
        message: "Password: {{password}}",
        items: itemsOf([{ description: "<b>Plan</b>\nBasic", amount: "$5" }], messages),
        link: "https://my.example/a",
      }));
      assert.include(html, "<p>Total: 5</p>");
      assert.include(html, "<p>Password: {{password}}</p>");
      assert.include(html, "&lt;b&gt;Plan&lt;/b&gt;<br>Basic</td>");
      assert.notMatch(html, button);
    }),
  );

  test.effect("say in a list of mails what they are about", () =>
    Effect.gen(function* () {
      const { preview } = yield* seen("InvoiceCreated");
      // What the subject says already is not said again.
      assert.strictEqual(preview, "Issued on: 15 Jan 2025 · Payment method: Visa •••• 4242");
      assert.match((yield* seen("NewSignIn")).preview, /^Time: .* · Network address: \S+ · If that was not you, /);
      assert.strictEqual(
        (yield* written("Customer", "{{greeting}}", "", "we move.", "", "{{link}}")).preview,
        "We move.",
      );
      assert.strictEqual((yield* written("Customer", "{{email}} signs in.")).preview, "reader@example.com signs in.");
      const long = yield* written("Customer", String.repeat(50)("word "));
      assert.isAtMost(long.preview.length, 140);
      assert.match(long.preview, /word…$/);
      // An emoji is two characters, and half of one is a mistake in the mail.
      const smiling = yield* written("Customer", String.repeat(100)("🙂"));
      assert.isTrue(smiling.preview.isWellFormed());
    }),
  );

  test.effect("show no secret where everyone sees it", () =>
    Effect.gen(function* () {
      const body = "Your password is {{password}}.\n\nPassword: {{password}}\n\n{{link}}";
      const { html, preview } = yield* written("Service", body);
      assert.include(html, "Example-Password-1");
      assert.notInclude(preview, "Password-1");
    }),
  );

  test.effect("have no button for whoever is not to go where it leads", () =>
    Effect.gen(function* () {
      const facts = { link: Redacted.make("https://my.example/reset#secret") };
      const body = "Choose a password here:\n{{link}}";
      assert.match((yield* composed("ResetPassword", body, () => facts)).html, button);
      const copy = yield* composed("ResetPassword", body, () => concealed(facts));
      assert.notMatch(copy.html, button);
      assert.include(copy.html, "<p>••••••••</p>");
    }),
  );

  test.effect("are told from an answer by what only a list of mails shows", () =>
    Effect.gen(function* () {
      const { html } = yield* seen("TicketReplied");
      const [, preview = ""] = /<div style="display: none[^>]*>([^<]*)<\/div>/.exec(html) ?? [];
      assert.include(preview, "Thank you for your message.");
      World.isWith(answerIn(`It works.\n${preview}\n\nPlease write your answer above this line`, []), {
        value: "It works.",
      });
    }),
  );
});
