import { assert, describe, it } from "@effect/vitest";
import { Array, String } from "effect";
import { Cookies, HttpServerRequest, HttpServerResponse } from "effect/http";

import { cookieNames, cookieOf, type Preference } from "#domain/Preferences";
import { remembering } from "#server/http/Reader";

const attributes = ["Max-Age=31536000", "Path=/", "Secure", "SameSite=Lax"];

describe("What a browser keeps of a reader", () => {
  it("is sent over encrypted connections only, whether the server or a page writes it", () => {
    const request = HttpServerRequest.fromWeb(new Request("https://my.example.com/?language=de"));
    const response = remembering(request, HttpServerResponse.empty());
    const ofServer = HttpServerResponse.toWeb(response).headers.get("set-cookie") ?? "";
    const names: ReadonlyArray<Preference> = ["language", "currency", "timeZone", "mode"];
    const ofPages = Array.map(names, (name) => Cookies.serializeCookie(cookieOf(name, "Europe/Berlin")));
    for (const cookie of [ofServer, ...ofPages]) assert.sameMembers(String.split(cookie, "; ").slice(1), attributes);
    assert.isTrue(String.startsWith("wsctl_language=de;")(ofServer));
  });

  it("is read as it was written", () => {
    const [written] = String.split(Cookies.serializeCookie(cookieOf("timeZone", "Europe/Berlin")), ";");
    const read = Cookies.parseHeader(written);
    assert.strictEqual(read[cookieNames.timeZone], "Europe/Berlin");
  });
});
