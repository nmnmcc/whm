/**
 * Certificates of X.509, as some providers sign with keys whose certificates
 * they send along, or name by the serial number of one. A certificate is
 * believed only as far as a module checks it: by its dates, its name, and
 * the signature of an issuer that the module trusts.
 *
 * @since 0.1.0
 */
import { AsnConvert } from "@peculiar/asn1-schema";
import { Certificate as Asn1 } from "@peculiar/asn1-x509";
import { Array, DateTime, Effect, Option, pipe, Record, Result, String } from "effect";
import { Digest, KeyFormat, Signature } from "effect/crypto";
import { Base64, Hex } from "effect/encoding";

import { type ModuleError, refused } from "#server/modules/ModuleError";

/**
 * What a certificate says, and what its issuer signed.
 *
 * @since 0.1.0
 */
export interface Certificate {
  /** The serial number in decimal digits. */
  readonly serialNumber: string;
  /** The same in hexadecimal digits in capitals, without zeros in front. */
  readonly serialHex: string;
  /** The common name of its subject, and of its issuer, empty where a name has none. */
  readonly subject: string;
  readonly issuer: string;
  /** The whole names of its subject and of its issuer in DER, in hexadecimal digits, which link a chain. */
  readonly subjectName: string;
  readonly issuerName: string;
  readonly notBefore: DateTime.Utc;
  readonly notAfter: DateTime.Utc;
  /** The key of its subject, as SubjectPublicKeyInfo. */
  readonly publicKey: Uint8Array;
  /** What the issuer signed, how, and the signature. */
  readonly signed: Uint8Array;
  readonly algorithm: string;
  readonly signature: Uint8Array;
}

const commonName = "2.5.4.3";

const nameOf = (name: Asn1["tbsCertificate"]["subject"]): string =>
  pipe(
    Array.flatten(Array.map(name, (rdn) => Array.fromIterable(rdn))),
    Array.findFirst(({ type }) => type === commonName),
    Option.match({ onNone: () => "", onSome: ({ value }) => value.toString() }),
  );

const hexOf = (bytes: ArrayBuffer): string =>
  pipe(Hex.encode(new Uint8Array(bytes)), String.toUpperCase, String.replace(/^0+(?=.)/, ""));

const derOf = (name: Asn1["tbsCertificate"]["subject"]): string =>
  Hex.encode(new Uint8Array(AsnConvert.serialize(name)));

/** No certificate comes near this length. Strangers send some too, and to read a very long one takes seconds. */
const longest = 16 * 1024;

/**
 * Reads a certificate in PEM, or the Base64 of its DER without the lines
 * around it, as some providers send it.
 *
 * @since 0.1.0
 */
export const read = (text: string): Effect.Effect<Certificate, ModuleError> =>
  Effect.gen(function* () {
    if (text.length > longest) return yield* refused("The certificate is too long.");
    const base64 = String.replace(/-----[^-]+-----|\s/g, "")(text);
    const der = yield* Result.match(Base64.decode(base64), {
      onFailure: () => refused("The certificate is not in PEM."),
      onSuccess: Effect.succeed,
    });
    const asn1 = yield* Effect.try({
      try: () => AsnConvert.parse(der, Asn1),
      catch: () => "The certificate cannot be read.",
    }).pipe(Effect.catch(refused));
    const { issuer, serialNumber, subject, subjectPublicKeyInfo, validity } = asn1.tbsCertificate;
    const serialHex = hexOf(serialNumber);
    return {
      serialNumber: BigInt(`0x${serialHex}`).toString(10),
      serialHex,
      subject: nameOf(subject),
      issuer: nameOf(issuer),
      subjectName: derOf(subject),
      issuerName: derOf(issuer),
      notBefore: DateTime.makeUnsafe(validity.notBefore.getTime()),
      notAfter: DateTime.makeUnsafe(validity.notAfter.getTime()),
      publicKey: new Uint8Array(AsnConvert.serialize(subjectPublicKeyInfo)),
      signed: new Uint8Array(AsnConvert.serialize(asn1.tbsCertificate)),
      algorithm: asn1.signatureAlgorithm.algorithm,
      signature: new Uint8Array(asn1.signatureValue),
    };
  });

/**
 * Whether a certificate is valid at a moment.
 *
 * @since 0.1.0
 */
export const isValidAt = ({ notAfter, notBefore }: Certificate, moment: DateTime.Utc): boolean =>
  DateTime.isGreaterThanOrEqualTo(moment, notBefore) && DateTime.isLessThanOrEqualTo(moment, notAfter);

/** How issuers sign certificates: with RSA and SHA-256, or SHA-1 in chains that are older. */
const hashes: Readonly<Record<string, Digest.Algorithm>> = {
  "1.2.840.113549.1.1.11": Digest.sha256,
  "1.2.840.113549.1.1.5": Digest.sha1,
};

/**
 * The key of a certificate, to verify what its subject signed with RSA and
 * SHA-256.
 *
 * @since 0.1.0
 */
export const keyOf = ({ publicKey }: Certificate) =>
  KeyFormat.decodePublic(
    KeyFormat.spki,
    Signature.rsaPkcs1v15({ hash: Digest.sha256, modulusLength: 2048 }),
    publicKey,
  ).pipe(Effect.option);

/**
 * Whether a certificate names another one's subject as its issuer, with the
 * whole name, and was signed with its key, with RSA and SHA-256 or SHA-1.
 *
 * @since 0.1.0
 */
export const isIssuedBy = (certificate: Certificate, issuer: Certificate) =>
  Effect.gen(function* () {
    const hash = Record.get(hashes, certificate.algorithm);
    if (Option.isNone(hash) || certificate.issuerName !== issuer.subjectName) return false;
    const signature = yield* Signature.Signature;
    return yield* KeyFormat.decodePublic(
      KeyFormat.spki,
      Signature.rsaPkcs1v15({ hash: hash.value, modulusLength: 2048 }),
      issuer.publicKey,
    ).pipe(
      Effect.flatMap((key) => signature.verify(key, certificate.signature, certificate.signed)),
      Effect.orElseSucceed(() => false),
    );
  });
