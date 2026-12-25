/** How people come into the account of somebody else with a browser. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, pipe, String } from "effect";
import type { Page } from "playwright-core";

import { password } from "#demo/Browser";
import { hanako, joao, lena, staffEmail } from "#demo/Sample";

import { Installation } from "./installation.ts";
import { asked, browsers, giveDevice, listenTo, obstacles, opened, signIn, visitor } from "./person.ts";
import { at, send, services } from "./walk.ts";

const account = "Lena Schmidt";

/** The menu at the end of the bar, which is named after the account that the page shows. */
const menuOf = (page: Page) => page.locator(".bar-end").getByRole("button", { name: account });

/** Has the sample customer invite somebody. Answers where the link of the mail leads. */
const invite = Effect.fn("invite")(function* (email: string) {
  const { invitationTo, url } = yield* Installation;
  const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
  yield* signIn(context, url, "customer", lena);
  const page = yield* opened(context);
  yield* asked(() => page.goto(at("/account/members?do=invite"), { waitUntil: "networkidle" }));
  const form = page.locator("dialog[open]");
  yield* asked(() => form.getByLabel("E-Mail-Adresse").fill(email));
  yield* asked(() => form.getByRole("radio", { name: "Rechnungen und Zahlungen" }).check());
  yield* asked(() => form.getByRole("button", { name: "Senden" }).click());
  yield* asked(() => page.locator("main tbody tr").filter({ hasText: email }).waitFor());
  return yield* invitationTo(email);
}, Effect.scoped);

layer(services, { timeout: "2 minutes", excludeTestServices: true })("Whoever is invited into an account", (it) => {
  it.effect("reads whose it is and what they may do there, and comes in with a passkey", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const email = "mara@example.com";
      const link = yield* invite(email);
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      const page = yield* opened(context);
      const problems = listenTo(page);
      const devices = yield* asked(() => context.newCDPSession(page));
      yield* asked(() => devices.send("WebAuthn.enable"));
      yield* asked(() =>
        devices.send("WebAuthn.addVirtualAuthenticator", {
          options: {
            protocol: "ctap2",
            transport: "internal",
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
          },
        }),
      );
      yield* asked(() => page.goto(link, { waitUntil: "networkidle" }));
      const text = yield* asked(() => page.locator("main").innerText());
      assert.include(text, account);
      assert.include(text, "Billing and payments");
      assert.include(text, email);
      assert.deepStrictEqual(yield* obstacles(page), []);

      yield* asked(() => page.getByLabel("Name", { exact: true }).fill("Mara Weber"));
      yield* asked(() => page.getByRole("button", { name: "Accept" }).click());
      yield* asked(() => page.locator(".fresh-codes .codes").waitFor());
      yield* asked(() => page.getByRole("checkbox").check());
      yield* asked(() => page.locator("main").getByRole("button", { name: "Done" }).click());
      yield* asked(() => menuOf(page).waitFor());

      // The link has done what it was for.
      const other = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* asked(() => other.goto(link, { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => other.getByText(account).count()), 0);
      assert.deepStrictEqual(yield* obstacles(other), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("signs in first if their address is known, and goes on in that account", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const link = yield* invite(joao);
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(link, { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Sign in and accept" }).click());
      yield* asked(() => page.waitForURL("**/login?next=*"));
      yield* asked(() => page.waitForLoadState("networkidle"));
      yield* send(page, { email: joao, password }, `**${link}`);
      yield* asked(() => page.waitForLoadState("networkidle"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.getByRole("button", { name: "Aceitar" }).click());
      yield* asked(() => menuOf(page).waitFor());
      assert.isTrue(new URL(page.url()).searchParams.has("account"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("asks for what they may not see there, and sees it once the owner lets them", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const theirs = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(theirs, url, "customer", joao);
      const page = yield* opened(theirs);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/accounts"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main tbody").getByRole("link", { name: account }).click());
      yield* asked(() => menuOf(page).waitFor());
      yield* asked(() => page.locator(".site-menu").getByRole("link", { name: "Produtos" }).click());
      yield* asked(() => page.getByText("Sem permissão").waitFor());
      yield* asked(() => page.waitForLoadState("networkidle"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.getByRole("textbox", { name: "Observação" }).fill("Quero ver o uso do site"));
      yield* asked(() => page.getByRole("button", { name: "Pedir", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { name: "Pedido de permissões" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);

      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const owner = yield* opened(context);
      yield* asked(() => owner.goto(at("/account/members"), { waitUntil: "networkidle" }));
      const row = owner.locator("main tbody tr").filter({ hasText: "Fragt Rechte an" });
      yield* asked(() => row.getByRole("link").first().click());
      yield* asked(() => owner.getByText("Quero ver o uso do site").waitFor());
      yield* asked(() => owner.waitForLoadState("networkidle"));
      assert.deepStrictEqual(yield* obstacles(owner), []);
      // What the member asks for while the owner reads is not what the owner allows: the page says so, and shows it.
      const more = { permissions: ["services", "domains"], time: "week", note: "E os domínios" };
      const again = yield* asked(() =>
        theirs.request.put(at("/api/account/rights/request"), {
          headers: { "sec-fetch-site": "same-origin" },
          data: more,
        }),
      );
      assert.isTrue(again.ok());
      yield* asked(() => owner.getByRole("button", { name: "Erlauben" }).click());
      yield* asked(() => owner.getByText("Nicht mehr vorhanden").waitFor());
      yield* asked(() => owner.getByText("E os domínios").waitFor());
      yield* asked(() => owner.getByRole("button", { name: "Erlauben" }).click());
      yield* asked(() => owner.getByRole("heading", { name: "Befristete Rechte" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(owner), []);

      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => page.getByText("Sem permissão").count()), 0);
      yield* asked(() => page.locator("main tbody").getByRole("link").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("finds the invitation in the menu and among their accounts, and declines it there", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      yield* invite(hanako);
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", hanako);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator(".bar-end .menu-open").click());
      yield* asked(() => page.locator(".menu-entry").filter({ hasText: account }).click());
      yield* asked(() => page.waitForURL("**/accounts*"));
      const row = page.locator("main tbody tr").filter({ hasText: account });
      yield* asked(() => row.waitFor());
      yield* asked(() => page.waitForLoadState("networkidle"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => row.getByRole("button", { name: "辞退" }).click());
      yield* asked(() => row.waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("is offered the whole account, and owns it once they accept", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      yield* invite(hanako);
      const theirs = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(theirs, url, "customer", hanako);
      const page = yield* opened(theirs);
      const problems = listenTo(page);
      const row = page.locator("main tbody tr").filter({ hasText: account });
      yield* asked(() => page.goto(at("/accounts"), { waitUntil: "networkidle" }));
      yield* asked(() => row.getByRole("button", { name: "承諾" }).click());
      yield* asked(() => menuOf(page).waitFor());

      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const owner = yield* opened(context);
      yield* asked(() => owner.goto(at("/account?edit=owner"), { waitUntil: "networkidle" }));
      const form = owner.locator("dialog[open]");
      yield* asked(() => form.getByRole("radio", { name: /hanako/ }).check());
      assert.deepStrictEqual(yield* obstacles(owner), []);
      yield* asked(() => form.getByRole("button", { name: "Senden" }).click());
      yield* asked(() => form.waitFor({ state: "hidden" }));
      yield* asked(() => owner.goto(at("/account?edit=owner"), { waitUntil: "networkidle" }));
      yield* asked(() => form.getByRole("button", { name: "Angebot zurücknehmen" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(owner), []);

      yield* asked(() => page.goto(at("/accounts"), { waitUntil: "networkidle" }));
      yield* asked(() => row.getByRole("button", { name: "承諾" }).click());
      yield* asked(() => menuOf(page).waitFor());
      yield* asked(() => page.goto(at("/account/members"), { waitUntil: "networkidle" }));
      const members = page.locator("main tbody tr");
      assert.include(yield* asked(() => members.filter({ hasText: hanako }).innerText()), "所有者");
      yield* asked(() => members.filter({ hasText: lena }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("has a passkey take the place of a password that is forgotten", () =>
    Effect.gen(function* () {
      const { recover, url } = yield* Installation;
      const token = pipe(yield* recover(staffEmail), String.trim, String.split("/"), Array.lastNonEmpty);
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const problems = listenTo(page);
      yield* giveDevice(page);
      yield* asked(() => page.goto(at(`/admin/password/${token}`), { waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.getByRole("button", { name: "Passkey" }).click());
      yield* asked(() => page.locator(".fresh-codes .codes").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.getByRole("checkbox").check());
      yield* asked(() => page.locator("main").getByRole("button", { name: "Done" }).click());
      yield* asked(() => page.waitForURL(`${url}/admin`));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
