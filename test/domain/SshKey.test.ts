import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema, String } from "effect";
import { Base64 } from "effect/encoding";

import { SshKey } from "#domain/SshKey";

import { edKey, rsaKey } from "../support/keys.ts";

const read = Schema.decodeOption(SshKey);
const isRead = (text: string) => Option.isSome(read(text));

/** The line of a key that has these parts, each behind its length. */
const lineOf = (kind: string, ...parts: Array.NonEmptyReadonlyArray<Uint8Array>) => {
  const bytes = Array.flatMap(parts, (part) => {
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, part.length);
    return [...length, ...part];
  });
  return `${kind} ${Base64.encode(new Uint8Array(bytes))}`;
};
const named = (name: string) => new TextEncoder().encode(name);
const exponent = new Uint8Array([1, 0, 1]);
const modulus = (length: number) => new Uint8Array(length).fill(0xc5);

describe("An SSH key", () => {
  it("is the line of its public file, of one of the two kinds, with or without who it is of", () => {
    assert.deepStrictEqual(read(edKey), Option.some(edKey));
    assert.deepStrictEqual(read(rsaKey), Option.some(rsaKey));
    const [kind, body = ""] = String.split(edKey, " ");
    assert.isTrue(isRead(`${kind} ${body}`));
    assert.deepStrictEqual(read(`  ${edKey}\n`), Option.some(edKey), "as a file ends with a line break");
  });

  it("is a whole one, which is what it says that it is", () => {
    const [, body = ""] = String.split(edKey, " ");
    assert.isFalse(isRead(""));
    assert.isFalse(isRead("ssh-ed25519"));
    assert.isFalse(isRead(`ssh-rsa ${body}`));
    assert.isFalse(isRead(`ssh-ed25519 ${String.slice(0, -4)(body)}`));
    assert.isFalse(isRead(`ssh-ed25519 ${body}AAAA`));
    assert.isTrue(isRead(lineOf("ssh-ed25519", named("ssh-ed25519"), modulus(32))));
    assert.isFalse(isRead(lineOf("ssh-ed25519", named("ssh-ed25519"), modulus(31))));
    assert.isFalse(isRead(lineOf("ssh-ed25519", named("ssh-ed25519"), modulus(32), modulus(32))));
    assert.isFalse(isRead("-----BEGIN OPENSSH PRIVATE KEY-----"), "the half that nobody else may have");
  });

  it("is none that can be broken", () => {
    assert.isTrue(isRead(lineOf("ssh-rsa", named("ssh-rsa"), exponent, modulus(256))));
    assert.isFalse(isRead(lineOf("ssh-rsa", named("ssh-rsa"), exponent, modulus(128))));
    assert.isFalse(isRead(lineOf("ssh-dss", named("ssh-dss"), modulus(256))));
  });

  it("brings neither a command nor a second key", () => {
    assert.isFalse(isRead(`command="rm -rf /" ${edKey}`));
    assert.isFalse(isRead(`${edKey}\n${rsaKey}`));
    assert.isFalse(isRead(`${edKey}\u2028${rsaKey}`));
  });
});
