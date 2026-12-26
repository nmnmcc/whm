import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, pipe, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Language } from "#domain/Language";
import type { Draft } from "#domain/Message";
import { TemplateName, type TemplatesChange } from "#domain/Templates";
import { Line } from "#domain/Text";
import { Email } from "#domain/Text";
import { catalogs } from "#localization/Catalogs";
import { Actor, inPerson } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import type { Letter } from "#server/mail/Mailer";
import { inquiry, operation } from "#server/Operation";
import * as Previews from "#server/Previews";
import * as Provisioning from "#server/Provisioning";
import * as Templates from "#server/Templates";

import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const draft = (subject: string, body: string) => ({ subject: Line.make(subject), body });

const view = (name: TemplateName) => inquiry(Templates.view(name));

const isOwn = ({ subject }: Letter) => subject === "Votre serveur example.com";

/** Why these words for a mail with a link to a new password are refused. */
const refusal = (subject: string, body: string) =>
  Effect.flip(operation(Templates.save("ResetPassword", "en", draft(subject, body))));

/** What a text about an invoice looks like. */
const lookOf = (body: string) =>
  Effect.map(
    inquiry(
      Previews.preview({ purpose: "Invoice", language: "en", specimen: null, draft: draft("{{invoice}}", body) }),
    ),
    ({ text }) => text,
  );

layer(Post.layer, { buildPerTest: true })("Templates", (test) => {
  test.effect("of the operator replace those of wsctl in one language, until they are reset", () =>
    Effect.gen(function* () {
      const { id, email } = yield* World.addCustomer("Ada", { language: "de" });
      const send = Post.clear.pipe(
        Effect.andThen(Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" })),
        Effect.andThen(Post.onlyLetter),
      );
      const own = draft("Moin {{name}}", "{{#link}}Los geht’s: {{link}}{{/link}}{{^link}}Nichts{{/link}} {{{email}}}");
      yield* operation(Templates.save("Welcome", "de", own));
      yield* operation(Templates.save("Welcome", "ja", draft("ようこそ", "{{greeting}}")));
      const replaced = yield* send;
      assert.strictEqual(replaced.subject, "Moin Ada");
      assert.include(replaced.text, `Los geht’s: https://my.example/login ${email}`);

      const { drafts, replaced: languages } = yield* view("Welcome");
      assert.deepStrictEqual([...languages], ["ja", "de"]);
      assert.deepStrictEqual(drafts.de, own);
      assert.deepStrictEqual(drafts.fr, catalogs.fr.mail.draft.Welcome);

      yield* operation(Templates.reset("Welcome", "de"));
      assert.strictEqual((yield* send).subject, "Konto angelegt: customer0@example.com");
      assert.deepStrictEqual([...(yield* view("Welcome")).replaced], ["ja"]);
    }),
  );

  test.effect("are refused if they cannot be filled in", () =>
    Effect.gen(function* () {
      const unknown = { rule: "template_variable_unknown" };
      World.isWith(yield* refusal("Hello {{nmae}}", "{{link}}"), { ...unknown, detail: "nmae" });
      World.isWith(yield* refusal("Hello", "{{#link}}{{invoice}}{{/link}}"), { ...unknown, detail: "invoice" });
      World.isWith(yield* refusal("Hello", "{{^password}}None{{/password}}"), { ...unknown, detail: "password" });
      World.isWith(yield* refusal("Hello", "{{> footer}}"), { ...unknown, detail: "footer" });
      World.isWith(yield* refusal("Hello", "{{#link}}{{.}}{{/link}}"), { ...unknown, detail: "." });
      World.isWith(yield* refusal("Hello", "{{constructor}}"), { ...unknown, detail: "constructor" });
      World.isWith(yield* refusal("Hello", "{{#link}}here"), { rule: "template_unreadable" });
      World.isWith(yield* refusal("Hello {{link", "here"), { rule: "template_unreadable" });
      assert.isEmpty((yield* view("ResetPassword")).replaced);
    }),
  );

  test.effect("say something about each entry of a list, and are refused if they take it for a text", () =>
    Effect.gen(function* () {
      const text = yield* lookOf("{{#lines}}\n- {{description}} ({{amount}}) of {{invoice}}\n{{/lines}}\nThat is all.");
      assert.match(text, /^- .+ \(US\$20\.00\) of INV-1024\n- example\.com \(US\$12\.00\) of INV-1024\nThat is all\./);
      assert.match(yield* lookOf("{{#lines}}{{/lines}}{{^lines}}Nothing{{/lines}}Something"), /^Something/);
      const refused = (body: string) => Effect.flip(lookOf(body));
      World.isWith(yield* refused("{{lines}}"), { rule: "template_list_alone", detail: "lines" });
      World.isWith(yield* refused("{{description}}"), { rule: "template_variable_unknown", detail: "description" });
      World.isWith(yield* refused("{{^lines}}{{description}}{{/lines}}"), { detail: "description" });
      World.isWith(yield* refused("{{#lines}}{{dueDay}}{{/lines}}"), { detail: "dueDay" });
      // Ten lines that say ten lines each would soon be more than there is time for.
      const nested = "{{#lines}}{{#link}}{{#lines}}{{amount}}{{/lines}}{{/link}}{{/lines}}";
      World.isWith(yield* refused(nested), { rule: "template_list_in_list", detail: "lines" });
    }),
  );

  test.effect("that are switched off send nothing, and keep their words", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const welcome = Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" });
      yield* operation(Templates.save("Welcome", "en", draft("Hi", "{{greeting}}")));
      yield* operation(Templates.change({ messages: ["Welcome"], change: "off" }));
      yield* welcome;
      assert.isEmpty(yield* Post.letters);
      const entry = Array.findFirst(yield* inquiry(Templates.list), ({ message }) => message === "Welcome");
      World.isWith(Option.getOrUndefined(entry), { disabled: true, kind: "general", replaced: ["en"] });
      yield* operation(Templates.change({ messages: ["Welcome"], change: "on" }));
      yield* welcome;
      assert.strictEqual((yield* Post.onlyLetter).subject, "Hi");
    }),
  );

  test.effect("remember what they said, by whom, and what of wsctl's own words is new since", () =>
    Effect.gen(function* () {
      const { id: adminId } = yield* Post.addAdmin({ email: Email.make("grace@example.com") });
      const asGrace = Effect.provideService(Actor, inPerson(adminId));
      const first = draft("Hi", "{{greeting}}");
      const second = draft("Hello", "{{greeting}}");
      const save = (words: Draft) => operation(Templates.save("Welcome", "en", words)).pipe(asGrace);
      assert.isEmpty(yield* inquiry(Templates.versions("Welcome")));
      yield* save(first);
      yield* save(first);
      yield* save(second);
      yield* operation(Templates.reset("Welcome", "en"));
      const kept = yield* inquiry(Templates.versions("Welcome"));
      assert.deepStrictEqual(Array.map(kept, Struct.pick(["language", "draft", "admin"])), [
        { language: "en", draft: second, admin: "Grace Hopper" },
        { language: "en", draft: first, admin: "Grace Hopper" },
      ]);

      yield* save(first);
      const entry = Effect.map(view("Welcome"), Struct.pick(["behind", "originals"]));
      const fresh = yield* entry;
      assert.isEmpty(fresh.behind);
      assert.deepStrictEqual(fresh.originals.en, catalogs.en.mail.draft.Welcome);
      // An older wsctl had other words when somebody last looked at them.
      const { templateVersions } = tables;
      yield* operation(Writer.use((writer) => writer.update(templateVersions).set({ original: second })));
      assert.deepStrictEqual([...(yield* entry).behind], ["en"]);
      yield* save(first);
      assert.isEmpty((yield* entry).behind);

      const own = yield* operation(
        Templates.add({ name: Line.make("News"), topic: "Customer", drafts: { en: first, de: second } }),
      );
      const edited = { name: Line.make("News"), drafts: { en: second, de: second } };
      yield* operation(Templates.edit(own, edited));
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Templates.versions(own)), ({ draft: { subject }, language }) => [language, subject]),
        [
          ["en", "Hello"],
          ["de", "Hello"],
          ["en", "Hi"],
        ],
      );
    }),
  );

  test.effect("are found by what they say in any language", () =>
    Effect.gen(function* () {
      yield* operation(Templates.save("Welcome", "de", draft("Moin", "{{greeting}} Schön, dass Sie da sind")));
      assert.deepStrictEqual(yield* inquiry(Templates.saying("schön, dass")), ["Welcome"]);
      assert.include(yield* inquiry(Templates.saying(catalogs.ja.mail.draft.Welcome.subject)), "Welcome");
      assert.isEmpty(yield* inquiry(Templates.saying("Nobody says that")));
    }),
  );

  test.effect("are switched off, on and reset several at once, and count what was sent with them", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "Welcome" });
      yield* operation(Templates.save("Welcome", "en", draft("Hi", "{{greeting}}")));
      yield* operation(Templates.save("Welcome", "de", draft("Moin", "{{greeting}}")));
      const messages = ["Welcome", "InvoicePaid"] as const;
      const change = (wanted: TemplatesChange["change"]) => operation(Templates.change({ messages, change: wanted }));
      const states = Effect.map(inquiry(Templates.list), (entries) =>
        Array.map(messages, (message) =>
          pipe(
            Array.findFirst(entries, (entry) => entry.message === message),
            Option.map(({ disabled, lately: { sent }, replaced }) => ({ disabled, replaced: [...replaced], sent })),
            Option.getOrUndefined,
          ),
        ),
      );
      yield* change("off");
      const changed: ReadonlyArray<Language> = ["en", "de"];
      assert.sameDeepMembers(yield* states, [
        { disabled: true, replaced: Array.intersection(Language.literals, changed), sent: 1 },
        { disabled: true, replaced: [], sent: 0 },
      ]);
      yield* change("on");
      yield* change("restore");
      assert.deepStrictEqual(yield* states, [
        { disabled: false, replaced: [], sent: 1 },
        { disabled: false, replaced: [], sent: 0 },
      ]);
      yield* TestClock.adjust("31 days");
      World.isWith((yield* view("Welcome")).lately, { sent: 0, lastAt: null });
    }),
  );

  test.effect("can be looked at in every language before they are used", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        companyName: "Hosting <One>",
        companyAddress: {
          country: "US",
          area: "",
          locality: "",
          district: "",
          postcode: "",
          sortingCode: "",
          lines: ["1 Main Street"],
        },
      });
      yield* Effect.forEach(TemplateName.literals, (name) =>
        Effect.gen(function* () {
          const { drafts } = yield* view(name);
          yield* Effect.forEach(Language.literals, (language) =>
            Effect.gen(function* () {
              const seen = yield* inquiry(
                Previews.preview({ purpose: name, language, specimen: null, draft: drafts[language] }),
              );
              const at = `${language} ${name}`;
              assert.notMatch(seen.subject + seen.text, /\{\{|\}\}|undefined|\[object/, at);
              assert.notMatch(seen.subject, /\n|^\s|\s$/, at);
              assert.include(seen.html, `<html lang="${language}">`, at);
              assert.notInclude(seen.html, "<One>", at);
            }),
          );
        }),
      );
      const words = {
        purpose: "Customer",
        language: "en",
        specimen: null,
        draft: draft("News", "{{invoice}}"),
      } as const;
      World.isWith(yield* Effect.flip(inquiry(Previews.preview(words))), { detail: "invoice" });
    }),
  );

  test.effect("are tried out by sending them to oneself", () =>
    Effect.gen(function* () {
      const { id } = yield* Post.addAdmin({ email: Email.make("grace@example.com") });
      const trial = inquiry(
        Previews.sendTest({
          purpose: "TicketReplied",
          language: "pt-BR",
          specimen: null,
          draft: draft("{{ticket}}", "{{greeting}}"),
        }),
      ).pipe(Effect.provideService(Actor, inPerson(id)));
      yield* trial;
      const letter = yield* Post.onlyLetter;
      assert.strictEqual(letter.to.address, "grace@example.com");
      assert.strictEqual(letter.subject, "[#ABCD2345] ABCD2345");
      assert.include(letter.text, "Olá, Grace Hopper!");
      assert.isEmpty(yield* Database.use(({ read }) => read.query.emailLogs.findMany()));
      yield* Post.answer("grace@example.com", "Unreachable");
      World.isWith(yield* Effect.flip(trial), { _tag: "ModuleError", reason: "Unreachable" });
    }),
  );

  test.effect("welcome the customers of some products in another way, and take leave of them", () =>
    Effect.gen(function* () {
      const drafts = { fr: draft("Votre serveur {{domain}}", "{{greeting}}\n{{username}}") };
      const servers = { name: Line.make("Servers"), topic: "Service", drafts } as const;
      const welcomeTemplateId = yield* operation(Templates.add(servers));
      const { id } = yield* World.addCustomer("Ada", { language: "ja" });
      const productId = yield* World.addProduct({
        prices: { monthly: 1000 },
        values: { welcomeTemplateId, farewellTemplateId: welcomeTemplateId },
      });
      const service = yield* World.running(id, productId);
      const written = Array.findFirst(yield* Post.letters, isOwn);
      const { lately, products } = yield* inquiry(Templates.viewOwn(welcomeTemplateId));
      assert.strictEqual(lately.sent, 1);
      assert.strictEqual((yield* view("ServiceWelcome")).lately.sent, 0);
      assert.deepStrictEqual(
        Array.map(products, ({ id: used, use }) => [used, use]),
        [
          [productId, "welcome"],
          [productId, "farewell"],
        ],
      );
      assert.deepStrictEqual(yield* inquiry(Templates.saying("VOTRE serveur")), [welcomeTemplateId]);
      // There is no other language to write it in, so all of it is in this one.
      assert.include(Option.getOrThrow(written).text, "Bonjour Ada,");
      // The end of a service can have a text of its own too.
      yield* Provisioning.terminate({ customerId: id, id: service.id }, "asked");
      yield* World.work;
      assert.lengthOf(Array.filter(yield* Post.letters, isOwn), 2);

      World.isWith(yield* Effect.flip(operation(Templates.remove(welcomeTemplateId))), { rule: "in_use" });
      World.isWith(yield* Effect.flip(operation(Templates.add(servers))), { rule: "mail_templates_name_taken" });
      const broken = { name: Line.make("Servers"), drafts: { en: draft("Hello", "{{invoice}}") } };
      const edit = operation(Templates.edit(welcomeTemplateId, broken));
      World.isWith(yield* Effect.flip(edit), { rule: "template_variable_unknown" });
    }),
  );
});
