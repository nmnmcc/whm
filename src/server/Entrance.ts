/**
 * How people come in, one step after the other. Somebody shows a password, a
 * passkey, a code from a mail or an account elsewhere, then a second step if
 * they have one, and then there is a session. What a browser has shown so far
 * is noted (`SignIns.ts`), so that nothing is sent twice, and nobody can go on
 * with a step that somebody else has made.
 *
 * Neither what is answered to strangers nor the time that it takes tells
 * whether an address belongs to somebody.
 */
import { and, count, gt } from "drizzle-orm";
import { type DateTime, Effect, Option, Predicate, type Redacted } from "effect";

import type { Realm } from "#domain/Access";
import type { BegunSignIn, Confirmation, PasswordReset, SecondStep, SignIn } from "#domain/Credentials";
import { Refused, Unauthorized } from "#domain/Errors";
import type { Recovery } from "#domain/LettingIn";
import type { PasskeyProof } from "#domain/Passkeys";
import type { Email } from "#domain/Text";

import { Actor, asThemselves, columns } from "./Actor.ts";
import { Arrival } from "./Arrivals.ts";
import * as Blocks from "./Blocks.ts";
import * as Credentials from "./Credentials.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as LettingIn from "./LettingIn.ts";
import * as Limits from "./Limits.ts";
import type { Login } from "./Logins.ts";
import * as Logins from "./Logins.ts";
import * as MailAccounts from "./MailAccounts.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { auditPerson, first, inquiry, known, Office, office, operation } from "./Operation.ts";
import * as PasswordLocks from "./PasswordLocks.ts";
import * as SecondSteps from "./SecondSteps.ts";
import { Passwords } from "./security/Passwords.ts";
import * as Sessions from "./Sessions.ts";
import * as SignIns from "./SignIns.ts";
import * as Staff from "./Staff.ts";

const { sessions } = tables;

/** Many people may share the address of an office or a mobile network. */
const visits: Limits.Limit = { limit: 100, window: "15 minutes" };

/** Refuses staff who are not where they may sign in. Answers where somebody is. */
const placeOf = Effect.fnUntraced(function* (realm: Realm) {
  const { ip } = columns(yield* Actor);
  return realm === "customer" || (yield* Blocks.isStaffPlace(ip)) ? ip : yield* refuse("sign_in_elsewhere");
});

/** The same for strangers, who cannot try something too often from there either. */
const welcome = Effect.fnUntraced(function* (realm: Realm, what: "passkey" | "sign-in" = "sign-in") {
  const ip = yield* placeOf(realm);
  yield* Limits.allow([what, Limits.visitorOf(ip)], visits);
  return ip;
});

/** Where somebody stands who has shown the first thing: they are in, or have to show another. */
export const pass = Effect.fn("Entrance.pass")(function* (login: Login) {
  const { email, isOpen, person } = login;
  if (!isOpen) return yield* refuse("account_closed");
  const isAsked = Logins.isTwoStep(login);
  return {
    answer: isAsked
      ? ({ _tag: "SecondStep", email, ...SecondSteps.meansOf(login) } as const)
      : ({ _tag: "Entered" } as const),
    /** For the browser: that of the session, or that with which it goes on. */
    token: yield* isAsked ? SignIns.goOn(person, "second_step") : Sessions.begin(person),
  };
});

/** Looks at a password. Answers what counts the wrong ones, so that it can begin anew once somebody is in. */
const checkPassword = Effect.fnUntraced(function* (
  { email, password, realm }: SignIn & { readonly realm: Realm },
  login: Option.Option<Login>,
  rule: "credentials_wrong" | "password_wrong",
) {
  const passwords = yield* Passwords;
  const { ip } = columns(yield* Actor);
  const lock = yield* PasswordLocks.of(realm, email, login);
  const until = lock.network === null ? null : yield* Blocks.closedUntil(ip);
  if (until !== null) return yield* PasswordLocks.closed(lock, until);
  const tried = yield* operation(PasswordLocks.count(lock));
  if (!tried.isOpen) return yield* PasswordLocks.closed(lock, tried.until);
  const isRight = yield* passwords.verify(
    password,
    Option.flatMap(login, ({ passwordHash }) => Option.fromNullOr(passwordHash)),
  );
  if (isRight) return lock;
  yield* operation(PasswordLocks.noteWrong(lock, tried, email, login));
  const { triesLeft } = tried;
  return yield* triesLeft === 0 ? PasswordLocks.closed(lock, tried.until) : new Refused({ rule, triesLeft });
});

/** Signs in somebody who knows the password. */
export const signIn = Effect.fn("Entrance.signIn")(function* (realm: Realm, { email, password }: SignIn) {
  const passwords = yield* Passwords;
  const ip = yield* welcome(realm);
  const found = yield* inquiry(Logins.byEmail(realm, email));
  const checked = checkPassword({ realm, email, password }, found, "credentials_wrong");
  if (Option.isNone(found)) return yield* Effect.andThen(checked, refuse("credentials_wrong"));
  const login = found.value;
  const { passwordHash, person } = login;
  const attempt = Effect.gen(function* () {
    const lock = yield* checked;
    if (Predicate.isNull(passwordHash)) return yield* refuse("credentials_wrong");
    const isOutdated = yield* passwords.isOutdated(passwordHash);
    const next = isOutdated ? yield* passwords.hash(password) : passwordHash;
    return yield* operation(
      Effect.gen(function* () {
        // It may have been changed since it was looked at.
        if (!(yield* Logins.change(login, { passwordHash: next }))) return yield* refuse("credentials_wrong");
        const outcome = yield* pass(login);
        if (outcome.answer._tag === "Entered") yield* PasswordLocks.clear(lock);
        return outcome;
      }),
    );
  });
  return yield* attempt.pipe(asThemselves(person, ip));
});

/** Has a browser ask for a passkey, with which someone signs in without telling who they are before. */
export const requestPasskey = Effect.fn("Entrance.requestPasskey")(function* (realm: Realm) {
  // The page asks for one by itself, so that this happens more often than anything else.
  yield* welcome(realm, "passkey");
  return yield* SecondSteps.requestPasskey(realm);
});

/** Signs in whoever has shown a passkey. Answers the token of the session. */
export const signInWithPasskey = Effect.fn("Entrance.signInWithPasskey")(function* (realm: Realm, proof: PasskeyProof) {
  const ip = yield* welcome(realm);
  const { login, settle } = yield* SecondSteps.ownerOfPasskey(realm, proof);
  const { isOpen, person } = login;
  return yield* isOpen
    ? operation(Effect.andThen(settle, Sessions.begin(person))).pipe(asThemselves(person, ip))
    : refuse("account_closed");
});

/** Mails to an address. For codes, the browsers with which its owner has signed in are counted by themselves. */
const mails: Limits.Limit = { limit: 5, window: "1 hour" };
const mailsOfDay: Limits.Limit = { limit: 20, window: "1 day" };

/**
 * Sends a code to whoever signs in with an address, or wants to choose a new
 * password. Answers the token with which the browser goes on, in any case.
 */
export const requestCode = Effect.fn("Entrance.requestCode")(function* (email: Email, isForPassword: boolean) {
  const ip = yield* welcome("customer");
  const found = yield* inquiry(Logins.byEmail("customer", email));
  const who = yield* PasswordLocks.triedBy(found);
  yield* Limits.allow(["mail code", who, email], mails);
  yield* Limits.allow(["mail codes of a day", who, email], mailsOfDay);
  return yield* operation(
    Effect.gen(function* () {
      const { code, token } = yield* SignIns.beginWithCode(email, isForPassword);
      if (Option.isSome(found)) {
        const { person } = found.value;
        const { device } = yield* Arrival;
        yield* mail({ _tag: "Person", person }, { _tag: "SignInCode", code, device, ip });
        if (isForPassword) yield* auditPerson(person, { _tag: "PasswordResetRequested" });
      }
      return token;
    }),
  );
});

/** Sends a link to an administrator who has forgotten the password. The answer does not tell whether there is one. */
export const requestReset = Effect.fn("Entrance.requestReset")(function* (email: Email) {
  yield* welcome("staff");
  const { settings } = yield* office;
  if (!settings.staffReset) return yield* refuse("reset_closed");
  yield* Limits.allow(["reset", email], mails);
  return yield* operation(
    Effect.gen(function* () {
      const found = yield* Logins.byEmail("staff", email);
      if (Option.isSome(found) && found.value.isOpen) yield* Credentials.sendReset(found.value.person);
    }),
  );
});

/**
 * Whether what lets somebody in was all set up by them. Anybody can sign up
 * with the address of somebody else. Whoever reads the mails there then chooses
 * a password first, and with that shuts out whoever else it was.
 */
const isTheirs = Effect.fnUntraced(function* (login: Login) {
  const { read } = yield* Database;
  const { person } = login;
  if (person._tag === "Admin" || Logins.isTwoStep(login)) return true;
  const user = yield* read.query.users.findFirst({ where: { id: person.id }, ...Logins.proof });
  return user !== undefined && Logins.isProven(user);
});

/** Goes on with the code from a mail: into the account, to the second step, or to a new password. */
export const enterCode = Effect.fn("Entrance.enterCode")(function* (token: Redacted.Redacted, code: Redacted.Redacted) {
  const ip = yield* welcome("customer");
  const outcome = yield* operation(
    Effect.gen(function* () {
      const tried = yield* SignIns.tryCode(token, code);
      if (tried._tag === "Wrong") return tried;
      const found = yield* Logins.byEmail("customer", tried.email);
      // Nobody was sent this code, so it was a guess.
      if (Option.isNone(found)) return { _tag: "Wrong", triesLeft: 0 } as const;
      const login = found.value;
      const { email, person, verifiedAt } = login;
      return yield* Effect.gen(function* () {
        if (tried.isForPassword || !(yield* isTheirs(login))) {
          return {
            answer: { _tag: "NewPassword", email } as const,
            token: yield* SignIns.goOn(person, "new_password"),
          };
        }
        // With a second step it may still be somebody else, who has to show that first.
        if (person._tag === "User" && Predicate.isNull(verifiedAt) && !Logins.isTwoStep(login)) {
          yield* Credentials.markVerified(person.id);
        }
        return yield* pass(login);
      }).pipe(asThemselves(person, ip));
    }),
  );
  // The try counts, though it is refused.
  return "triesLeft" in outcome ? yield* new Refused({ rule: "code_wrong", triesLeft: outcome.triesLeft }) : outcome;
});

/** Who has begun something in a browser and is that far. */
const holderOf = Effect.fnUntraced(function* (
  realm: Realm,
  token: Redacted.Redacted,
  stage: "new_password" | "second_step",
) {
  const attempt = yield* SignIns.find(token);
  const person = attempt?.stage === stage ? SignIns.personOf(attempt) : null;
  if (person === null || Logins.realmOf(person) !== realm) return yield* refuse("sign_in_expired");
  return yield* Logins.byPerson(person);
});

/** Has a browser ask for one of the passkeys of somebody who has shown the first thing. */
export const requestSecondPasskey = Effect.fn("Entrance.requestSecondPasskey")(function* (
  realm: Realm,
  token: Redacted.Redacted,
) {
  yield* welcome(realm);
  return yield* SecondSteps.requestProof(yield* inquiry(holderOf(realm, token, "second_step")));
});

/** Signs in somebody who has shown the second step as well. Answers the token of the session. */
export const showSecondStep = Effect.fn("Entrance.showSecondStep")(function* (
  realm: Realm,
  token: Redacted.Redacted,
  shown: SecondStep,
) {
  const ip = yield* welcome(realm);
  const login = yield* inquiry(holderOf(realm, token, "second_step"));
  const { isOpen, person } = login;
  if (!isOpen) return yield* refuse("account_closed");
  const entered = Effect.gen(function* () {
    const settle = yield* SecondSteps.prove(login, shown);
    return yield* operation(
      Effect.gen(function* () {
        // It is gone if the password was changed in the meantime.
        yield* SignIns.take(token, "second_step");
        yield* settle;
        yield* PasswordLocks.clear(yield* PasswordLocks.of(realm, login.email, Option.some(login)));
        return yield* Sessions.begin(person);
      }),
    );
  });
  return yield* entered.pipe(asThemselves(person, ip));
});

/** What somebody can do who has shown the first thing and has lost the second. */
export const recovery = Effect.fn("Entrance.recovery")(
  function* (realm: Realm, token: Redacted.Redacted) {
    const { email, person, secondStepsEndAt } = yield* holderOf(realm, token, "second_step");
    const answer: Recovery = {
      email,
      waiting: yield* LettingIn.waiting(token),
      devices: person._tag === "User" ? yield* Sessions.devicesOf(person) : [],
      colleagues: person._tag === "Admin" ? yield* Staff.helpersOf(person.id) : [],
      secondStepsEndAt,
    };
    return answer;
  },
  Effect.catchTag("Refused", () => Effect.succeed(null)),
);

/** Has the browser of somebody wait until they are let in, who has shown the first thing. */
export const askToBeLetIn = Effect.fn("Entrance.askToBeLetIn")(function* (realm: Realm, token: Redacted.Redacted) {
  const ip = yield* welcome(realm);
  const { isOpen, person } = yield* inquiry(holderOf(realm, token, "second_step"));
  return yield* isOpen ? LettingIn.ask(person, token).pipe(asThemselves(person, ip)) : refuse("account_closed");
});

/**
 * Signs in somebody whom their own device or a colleague has let in. Answers
 * the token of the session. On the side of customers, that is asked for the
 * second step before anything that matters. An administrator is known to a
 * colleague, and begins anew with what they set up next.
 */
export const enterLetIn = Effect.fn("Entrance.enterLetIn")(function* (realm: Realm, token: Redacted.Redacted) {
  const ip = yield* welcome(realm);
  const login = yield* inquiry(holderOf(realm, token, "second_step"));
  const { isOpen, person } = login;
  if (!isOpen) return yield* refuse("account_closed");
  const entered = operation(
    Effect.gen(function* () {
      yield* LettingIn.goOn(token);
      yield* PasswordLocks.clear(yield* PasswordLocks.of(realm, login.email, Option.some(login)));
      if (person._tag === "User") {
        yield* SecondSteps.tell(person, "let_in");
        return yield* Sessions.begin(person, "first");
      }
      yield* SecondSteps.removeAll(person);
      yield* Sessions.endAll(person);
      return yield* Sessions.begin(person);
    }),
  );
  return yield* entered.pipe(asThemselves(person, ip));
});

/**
 * Takes the change of an address back for whoever has the link that was sent to the one before. Answers the token with
 * which the browser goes on to a new password, as the one before is gone.
 */
export const restoreEmail = Effect.fn("Entrance.restoreEmail")(function* (token: Redacted.Redacted) {
  const ip = yield* welcome("customer");
  const { login } = yield* inquiry(Credentials.linkOf(token, "restore"));
  return yield* operation(
    Effect.flatMap(Credentials.restoreEmail(token), (person) => SignIns.goOn(person, "new_password")),
  ).pipe(asThemselves(login.person, ip));
});

/** With what somebody may choose a password, and what they see of whose it is. */
const choiceOf = Effect.fnUntraced(function* ({ email, person }: Login, expiresAt: DateTime.Utc) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const devices = known(
    first(
      read
        .select({ count: count() })
        .from(sessions)
        .where(and(Logins.isOf(sessions, person), gt(sessions.expiresAt, now))),
    ),
  );
  return { email, expiresAt, devices: (yield* devices).count };
});

/** How far a browser has come. */
export const begun = Effect.fn("Entrance.begun")(function* (realm: Realm, token: Redacted.Redacted) {
  const nothing: BegunSignIn = { _tag: "Nothing" };
  const attempt = yield* SignIns.find(token);
  if (attempt === undefined) return nothing;
  const { email, expiresAt, isForPassword, sentAt, stage } = attempt;
  if (stage === "code") {
    if (realm === "staff" || Predicate.isNull(email) || Predicate.isNull(sentAt)) return nothing;
    const sender = yield* MailAccounts.sender;
    const answer: BegunSignIn = { _tag: "Code", email, isForPassword, sender, sentAt, expiresAt };
    return answer;
  }
  const person = SignIns.personOf(attempt);
  if (person === null || Logins.realmOf(person) !== realm) return nothing;
  const login = yield* Logins.byPerson(person);
  const answer: BegunSignIn =
    stage === "second_step"
      ? { _tag: "SecondStep", email: login.email, ...SecondSteps.meansOf(login) }
      : { _tag: "NewPassword", ...(yield* choiceOf(login, expiresAt)) };
  return answer;
});

/** Whose password the link from a mail lets somebody choose, if it is still good. */
export const passwordLink = Effect.fn("Entrance.passwordLink")((token: Redacted.Redacted) =>
  Credentials.linkOf(token, "reset").pipe(
    Effect.flatMap(({ expiresAt, login }) => choiceOf(login, expiresAt)),
    Effect.catchTag("Refused", () => Effect.succeed(null)),
  ),
);

/**
 * Chooses a password with the link from a mail, or with a code that was just
 * entered, and signs in with it. Answers in which realm, and how far they are.
 */
export const resetPassword = Effect.fn("Entrance.resetPassword")(function* (
  { endsOthers, password, token }: PasswordReset,
  begunHere: Redacted.Redacted,
) {
  // Strangers do not make wsctl hash passwords without a link or a code.
  const login = yield* inquiry(
    token === null
      ? holderOf("customer", begunHere, "new_password")
      : Effect.map(Credentials.linkOf(token, "reset"), (link) => link.login),
  );
  const { person, verifiedAt } = login;
  const realm = Logins.realmOf(person);
  const ip = yield* welcome(realm);
  const chosen = Effect.gen(function* () {
    if (!login.isOpen) return yield* refuse("account_closed");
    const passwordHash = yield* NewPasswords.hash(password, Option.some(login));
    return yield* operation(
      Effect.gen(function* () {
        yield* token === null ? SignIns.take(begunHere, "new_password") : Credentials.takeLink(token);
        if (!(yield* NewPasswords.replace(login, passwordHash))) return yield* refuse("link_expired");
        yield* Credentials.claim(login);
        yield* Credentials.voidLinks(person);
        // Until now somebody else may have been signed in with an address that nobody had shown to be theirs.
        if (endsOthers || (person._tag === "User" && Predicate.isNull(verifiedAt))) yield* Sessions.endAll(person);
        yield* auditPerson(person, { _tag: "PasswordChanged" });
        // Who chooses the first one was asked to by a mail just before.
        if (Predicate.isNotNull(login.passwordHash)) yield* SecondSteps.tell(person, "password");
        return { realm, ...(yield* pass(login)) };
      }),
    );
  });
  return yield* chosen.pipe(asThemselves(person, ip));
});

/**
 * Has whoever has a session show again that they are not just passing by an
 * unattended screen: with a second step if they have one, or else with the
 * password. Answers what they still have to show.
 */
export const confirm = Effect.fn("Entrance.confirm")(function* (
  realm: Realm,
  token: Redacted.Redacted,
  { code, passkey, password }: Confirmation,
) {
  const ip = yield* placeOf(realm);
  const holder = yield* inquiry(Sessions.holderOf(token));
  if (Option.isNone(holder)) return yield* new Unauthorized();
  if (yield* Sessions.isConfirmed(token)) return { _tag: "Confirmed" } as const;
  const person = holder.value;
  const shown = Effect.gen(function* () {
    const login = yield* inquiry(Logins.byPerson(person));
    const proven = Effect.gen(function* () {
      if (!Logins.isTwoStep(login)) {
        if (Predicate.isNull(login.passwordHash)) return { _tag: "Nothing" } as const;
        if (password === undefined) return { _tag: "Password" } as const;
        const lock = yield* checkPassword(
          { realm, email: login.email, password },
          Option.some(login),
          "password_wrong",
        );
        return { _tag: "Shown", settle: PasswordLocks.clear(lock) } as const;
      }
      const proof = passkey === undefined ? (code === undefined ? null : { code }) : { passkey };
      if (proof !== null) return { _tag: "Shown", settle: yield* SecondSteps.prove(login, proof) } as const;
      const { hasAuthenticator, hasPasskeys } = SecondSteps.meansOf(login);
      const request = hasPasskeys ? yield* SecondSteps.requestProof(login) : null;
      return { _tag: "SecondStep", hasAuthenticator, passkey: request } as const;
    });
    const answer = yield* proven;
    if (answer._tag !== "Shown") return answer;
    yield* operation(
      Effect.gen(function* () {
        yield* answer.settle;
        yield* Sessions.confirm(token);
        return yield* auditPerson(person, { _tag: "PersonConfirmed" });
      }),
    );
    return { _tag: "Confirmed" } as const;
  });
  return yield* shown.pipe(asThemselves(person, ip));
});
