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
import { Array, Context, type DateTime, Effect, Option, Predicate, type Redacted } from "effect";

import type { Realm } from "#domain/Access";
import type {
  AccountRequest,
  BegunSignIn,
  CodeRequest,
  Confirmation,
  Joining,
  PasswordReset,
  SecondStep,
  SignIn,
  StaffLink,
} from "#domain/Credentials";
import { Refused, Unauthorized } from "#domain/Errors";
import type { Recovery } from "#domain/LettingIn";
import type { Message } from "#domain/Message";
import type { PasskeyCreated, PasskeyProof } from "#domain/Passkeys";
import type { Person } from "#domain/Person";
import type { Email } from "#domain/Text";
import type { CodePurpose, SignInWay } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, asThemselves, columns } from "./Actor.ts";
import { Arrival } from "./Arrivals.ts";
import * as Blocks from "./Blocks.ts";
import * as Credentials from "./Credentials.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as FirstKeys from "./FirstKeys.ts";
import * as Guesses from "./Guesses.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as LettingIn from "./LettingIn.ts";
import * as Limits from "./Limits.ts";
import type { Held, Login } from "./Logins.ts";
import * as Logins from "./Logins.ts";
import * as MailAccounts from "./MailAccounts.ts";
import * as NewPasswords from "./NewPasswords.ts";
import * as Offered from "./Offered.ts";
import { auditPerson, first, inquiry, known, Office, office, operation } from "./Operation.ts";
import * as SecondSteps from "./SecondSteps.ts";
import { Passwords } from "./security/Passwords.ts";
import * as Sessions from "./Sessions.ts";
import * as SignIns from "./SignIns.ts";
import * as Staff from "./Staff.ts";

const { sessions } = tables;

/** Many people may share the address of an office or a mobile network. */
const visits: Limits.Limit = { limit: 100, window: "15 minutes" };

/** Refuses whoever is not where they may sign in, before anything that they show is looked at. Answers where they are. */
const placeOf = Effect.fnUntraced(function* (realm: Realm) {
  const { ip } = columns(yield* Actor);
  yield* Blocks.admit(realm === "customer" ? "customers" : "staff");
  return realm === "customer" || (yield* Blocks.isStaffPlace(ip)) ? ip : yield* refuse("sign_in_elsewhere");
});

/** The same for strangers, who cannot try something too often from there either. */
const welcome = Effect.fnUntraced(function* (realm: Realm, what: "passkey" | "sign-in" = "sign-in") {
  const ip = yield* placeOf(realm);
  yield* Limits.allow([what, Limits.visitorOf(ip)], visits);
  return ip;
});

/**
 * Where somebody stands who has shown the first thing: they are in, or have to
 * show another. If the first was something from a mail, `readAt` is the address
 * where they read it, which is theirs once they have shown the other as well.
 */
export const pass = Effect.fn("Entrance.pass")(function* (login: Held, shown: SignInWay, readAt: Email | null) {
  const { email, isOpen, person } = login;
  if (!isOpen) return yield* refuse("account_closed");
  const isAsked = Logins.isTwoStep(login);
  return {
    answer: isAsked
      ? ({ _tag: "SecondStep", email, ...SecondSteps.meansOf(login) } as const)
      : ({ _tag: "Entered" } as const),
    /** For the browser: that of the session, or that with which it goes on. */
    token: yield* isAsked
      ? SignIns.goOn(person, { stage: "second_step", shown }, readAt)
      : Sessions.begin(person, [shown]),
  };
});

/** Looks at a password. Answers what has counted this try, so that it is taken off once somebody is in. */
const checkPassword = Effect.fnUntraced(function* (
  { email, password, realm }: SignIn & { readonly realm: Realm },
  login: Option.Option<Login>,
  rule: "credentials_wrong" | "password_wrong",
) {
  const passwords = yield* Passwords;
  const guess = yield* Guesses.of("password", realm, email, login);
  const tried = yield* Guesses.take(guess);
  const isRight = yield* passwords.verify(
    password,
    Option.flatMap(login, ({ passwordHash }) => Option.fromNullOr(passwordHash)),
  );
  if (isRight) return guess;
  yield* operation(Guesses.noteWrong(guess, tried));
  const { triesLeft, ...counter } = Guesses.tightest(tried);
  return yield* triesLeft === 0 ? Guesses.refusal(guess, counter) : new Refused({ rule, triesLeft });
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
    const guess = yield* checked;
    if (Predicate.isNull(passwordHash)) return yield* refuse("credentials_wrong");
    const renewed = (yield* passwords.isOutdated(passwordHash)) ? yield* passwords.hash(password) : null;
    return yield* operation(
      Effect.gen(function* () {
        const held = yield* Logins.holdSame(login, "credentials_wrong");
        if (renewed !== null) yield* Logins.change(held, { passwordHash: renewed });
        const outcome = yield* pass(held, "password", null);
        if (outcome.answer._tag === "Entered") yield* Guesses.giveBack(guess);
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

/** Lets somebody in who has shown all that they have to, unless it does not count any more by now. */
const letIn = <A, E, R>(person: Person, ip: string, enter: Effect.Effect<A, E, R>) =>
  operation(
    Effect.gen(function* () {
      const { isOpen } = yield* Logins.hold(person);
      return yield* isOpen ? enter : refuse("account_closed");
    }),
  ).pipe(asThemselves(person, ip));

/** Signs in whoever has shown a passkey. Answers the token of the session. */
export const signInWithPasskey = Effect.fn("Entrance.signInWithPasskey")(function* (realm: Realm, proof: PasskeyProof) {
  const ip = yield* welcome(realm);
  const { login, settle } = yield* SecondSteps.ownerOfPasskey(realm, proof);
  return yield* letIn(login.person, ip, Effect.andThen(settle, Sessions.begin(login.person, ["passkey"])));
});

/** Begins with a code for an address. Who gets it is said by whoever begins. Answers the token of the browser. */
const sendCode = Effect.fnUntraced(function* <E, R>(
  email: Email,
  purpose: CodePurpose,
  send: (person: Person | null, sent: typeof Message.cases.SignInCode.Type) => Effect.Effect<unknown, E, R>,
) {
  const ip = yield* welcome("customer");
  const found = yield* inquiry(Logins.byEmail("customer", email));
  yield* Limits.allowShared("mail code", email, yield* Guesses.strangerFor(found), Limits.mailsToAddress);
  return yield* operation(
    Effect.gen(function* () {
      const { device } = yield* Arrival;
      const person = Option.match(found, { onNone: () => null, onSome: (login) => login.person });
      const { code, token, until } = yield* SignIns.beginWithCode(email, person, purpose);
      yield* send(person, { _tag: "SignInCode", code, until, device, ip });
      return token;
    }),
  );
});

/** Sends a code to somebody, unless they do not get in with one. Then the mail tells them, as the page cannot. */
const mailCode = Effect.fnUntraced(function* (
  person: Person,
  address: Email,
  { device, ip, ...sent }: typeof Message.cases.SignInCode.Type,
) {
  const isTaken = Array.contains(Logins.waysIn(yield* Logins.byPerson(person)), "mail");
  yield* mail(
    { _tag: "PersonAt", person, address },
    isTaken ? { ...sent, device, ip } : { _tag: "MailCodesOff", device, ip },
  );
});

/**
 * Sends a code to whoever signs in with an address, or wants to choose a new
 * password. Answers the token with which the browser goes on, in any case.
 */
export const requestCode = Effect.fn("Entrance.requestCode")(function* ({ email, purpose }: CodeRequest) {
  return yield* sendCode(
    email,
    purpose,
    Effect.fnUntraced(function* (person, sent) {
      if (person === null) return;
      yield* mailCode(person, email, sent);
      if (purpose === "password") yield* auditPerson(person, { _tag: "PasswordResetRequested" });
    }),
  );
});

/**
 * Sends a code to whoever wants an account. Whoever has one with the address
 * already gets one that signs them in, and only the mail says so.
 */
export const requestAccountCode = Effect.fn("Entrance.requestAccountCode")(function* ({
  email,
  language,
}: AccountRequest) {
  const { settings } = yield* office;
  if (settings.registration === "closed") return yield* refuse("registration_closed");
  yield* Accounts.admit(email);
  return yield* sendCode(email, "account", (person, sent) =>
    person === null
      ? mail({ _tag: "Newcomer", email, language }, { ...sent, _tag: "AccountCode" })
      : mailCode(person, email, sent),
  );
});

/** Sends a link to an administrator who has forgotten the password. The answer does not tell whether there is one. */
export const requestReset = Effect.fn("Entrance.requestReset")(function* (email: Email) {
  const ip = yield* welcome("staff");
  const { device } = yield* Arrival;
  const { settings } = yield* office;
  if (!settings.staffReset) return yield* refuse("reset_closed");
  const found = yield* inquiry(Logins.byEmail("staff", email));
  yield* Limits.allowShared("reset", email, yield* Guesses.strangerFor(found), Limits.mailsToAddress);
  return yield* Option.isSome(found) && found.value.isOpen
    ? operation(Credentials.sendReset(found.value.person, { device, ip }))
    : Effect.void;
});

/** Where somebody stands who has shown with a code that they read the mails at an address. */
const passWithCode = Effect.fnUntraced(function* (login: Held, readAt: Email, purpose: CodePurpose) {
  const { passwordHash, person, verifiedAt } = login;
  const isTwoStep = Logins.isTwoStep(login);
  // With a second step it may still be somebody else, who has to show that first.
  if (!isTwoStep) yield* Credentials.prove(person, readAt, null);
  // Whoever chose the password that was there until now may have been somebody else, so there is none any more.
  const hasLostPassword = !isTwoStep && Predicate.isNull(verifiedAt) && Predicate.isNotNull(passwordHash);
  return purpose === "password" || hasLostPassword
    ? {
        answer: { _tag: "NewPassword", email: readAt } as const,
        token: yield* SignIns.goOn(person, { stage: "new_password" }, readAt),
      }
    : yield* pass(login, "mail", readAt);
});

/** Goes on with the code from a mail: into the account, to the second step, to a new password, or to a new account. */
export const enterCode = Effect.fn("Entrance.enterCode")(function* (token: Redacted.Redacted, code: Redacted.Redacted) {
  const ip = yield* welcome("customer");
  const { email, person } = yield* inquiry(SignIns.codeFor(token));
  const login = person === null ? Option.none() : Option.some(yield* inquiry(Logins.byPerson(person)));
  const entered = Effect.gen(function* () {
    const guess = yield* Guesses.of("mail_code", "customer", email, login);
    const tried = yield* Guesses.take(guess);
    const outcome = yield* operation(
      Effect.gen(function* () {
        const holder = person === null ? null : yield* Logins.hold(person);
        const shown = yield* SignIns.tryCode(token, code);
        if (shown._tag === "Wrong") return shown;
        // Nobody was sent this code, so it was a guess.
        if (holder === null && shown.purpose !== "account") return { _tag: "Wrong", triesLeft: 0 } as const;
        // It shows nothing of the address with which they sign in by now.
        if (holder !== null && holder.email !== email) return yield* refuse("sign_in_expired");
        // They may have switched such codes off since it was sent.
        if (holder !== null && !Array.contains(Logins.waysIn(holder), "mail")) return yield* refuse("sign_in_expired");
        yield* Guesses.giveBack(guess);
        return yield* holder === null
          ? Effect.map(SignIns.introduce(email), (next) => ({
              answer: { _tag: "NewAccount", email } as const,
              token: next,
            }))
          : passWithCode(holder, email, shown.purpose);
      }),
    );
    if (!("triesLeft" in outcome)) return outcome;
    yield* operation(Guesses.noteWrong(guess, tried));
    const triesLeft = Math.min(outcome.triesLeft, Guesses.tightest(tried).triesLeft);
    return yield* new Refused({ rule: "code_wrong", triesLeft });
  });
  return yield* person === null ? entered : entered.pipe(asThemselves(person, ip));
});

/** Who has begun something in a browser and is that far, and where they read a mail for that. */
const holderOf = Effect.fnUntraced(function* (
  realm: Realm,
  token: Redacted.Redacted,
  stage: "new_password" | "second_step",
) {
  const attempt = yield* SignIns.find(token);
  const person = attempt?.stage === stage ? Logins.subjectIn(attempt) : null;
  if (attempt === undefined || person === null || Logins.realmOf(person) !== realm) {
    return yield* refuse("sign_in_expired");
  }
  return {
    login: yield* Logins.byPerson(person),
    email: attempt.email,
    /** What they have shown before the second step. */
    shown: Option.toArray(Option.fromNullOr(attempt.shown)),
  };
});

/** Has a browser ask for one of the passkeys of somebody who has shown the first thing. */
export const requestSecondPasskey = Effect.fn("Entrance.requestSecondPasskey")(function* (
  realm: Realm,
  token: Redacted.Redacted,
) {
  yield* welcome(realm);
  const { login } = yield* inquiry(holderOf(realm, token, "second_step"));
  return yield* SecondSteps.requestProof(login);
});

/** Signs in somebody who has shown the second step as well. Answers the token of the session. */
export const showSecondStep = Effect.fn("Entrance.showSecondStep")(function* (
  realm: Realm,
  token: Redacted.Redacted,
  shown: SecondStep,
) {
  const ip = yield* welcome(realm);
  const { email, login, shown: before } = yield* inquiry(holderOf(realm, token, "second_step"));
  const { person } = login;
  const { settle, way } = yield* SecondSteps.prove(login, shown).pipe(asThemselves(person, ip));
  const enter = Effect.gen(function* () {
    // It is gone if the password was changed in the meantime.
    yield* SignIns.take(token, "second_step");
    yield* settle;
    yield* Guesses.giveBack(yield* Guesses.of("password", realm, login.email, Option.some(login)));
    const session = yield* Sessions.begin(person, Array.append(before, way));
    if (email !== null) yield* Credentials.prove(person, email, session);
    return session;
  });
  return yield* letIn(person, ip, enter);
});

/** What somebody can do who has shown the first thing and has lost the second. */
export const recovery = Effect.fn("Entrance.recovery")(
  function* (realm: Realm, token: Redacted.Redacted) {
    const {
      login: { email, person, secondStepsEndAt },
    } = yield* holderOf(realm, token, "second_step");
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
  const { login } = yield* inquiry(holderOf(realm, token, "second_step"));
  const { isOpen, person } = login;
  return yield* isOpen ? LettingIn.ask(login, token).pipe(asThemselves(person, ip)) : refuse("account_closed");
});

/**
 * Signs in somebody whom their own device or a colleague has let in. Answers
 * the token of the session. On the side of customers, that is asked for the
 * second step before anything that matters. An administrator is known to a
 * colleague, and begins anew with what they set up next.
 */
export const enterLetIn = Effect.fn("Entrance.enterLetIn")(function* (realm: Realm, token: Redacted.Redacted) {
  const ip = yield* welcome(realm);
  const { login, shown } = yield* inquiry(holderOf(realm, token, "second_step"));
  const { person } = login;
  const ways = Array.append(shown, "let_in" as const);
  const enter = Effect.gen(function* () {
    yield* LettingIn.goOn(token);
    yield* Guesses.giveBack(yield* Guesses.of("password", realm, login.email, Option.some(login)));
    if (person._tag === "User") {
      yield* SecondSteps.tell(person, "let_in");
      return yield* Sessions.begin(person, ways);
    }
    yield* SecondSteps.removeAll(person);
    yield* Sessions.endAll(person);
    return yield* Sessions.begin(person, ways);
  });
  return yield* letIn(person, ip, enter);
});

/**
 * Takes the change of an address back for whoever has the link that was sent to the one before. Answers the token with
 * which the browser goes on to a new password, as the one before is gone.
 */
export const restoreEmail = Effect.fn("Entrance.restoreEmail")(function* (token: Redacted.Redacted) {
  const ip = yield* welcome("customer");
  const { login } = yield* inquiry(Credentials.linkOf(token, "restore"));
  return yield* operation(
    Effect.flatMap(Credentials.restoreEmail(token), ({ email, person }) =>
      SignIns.goOn(person, { stage: "new_password" }, email),
    ),
  ).pipe(asThemselves(login.person, ip));
});

/** With what somebody may choose a password, and what they see of whose it is. */
const choiceOf = Effect.fnUntraced(function* (login: Login, expiresAt: DateTime.Utc) {
  const { email, person } = login;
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
  return { email, expiresAt, devices: (yield* devices).count, hasSecondStep: Logins.isTwoStep(login) };
});

/** How far whoever is in a picture of a page has come. Nobody can do anything there. */
export const Pictured = Context.Reference<BegunSignIn | null>("wsctl/server/Entrance/Pictured", {
  defaultValue: () => null,
});

/** How far a browser has come. */
export const begun = Effect.fn("Entrance.begun")(function* (realm: Realm, token: Redacted.Redacted) {
  const nothing: BegunSignIn = { _tag: "Nothing" };
  const attempt = yield* SignIns.find(token);
  if (attempt === undefined) return nothing;
  const { email, expiresAt, purpose, sentAt, stage } = attempt;
  if (stage === "code") {
    if (realm === "staff" || Predicate.isNull(email) || Predicate.isNull(purpose) || Predicate.isNull(sentAt)) {
      return nothing;
    }
    const sender = yield* MailAccounts.sender;
    const answer: BegunSignIn = { _tag: "Code", email, purpose, sender, sentAt, expiresAt };
    return answer;
  }
  if (stage === "new_account") {
    const answer: BegunSignIn =
      realm === "staff" || Predicate.isNull(email) ? nothing : { _tag: "NewAccount", email, expiresAt };
    return answer;
  }
  const person = Logins.subjectIn(attempt);
  if (person === null || Logins.realmOf(person) !== realm) return nothing;
  const login = yield* Logins.byPerson(person);
  const answer: BegunSignIn =
    stage === "second_step"
      ? { _tag: "SecondStep", email: login.email, ...SecondSteps.meansOf(login) }
      : { _tag: "NewPassword", ...(yield* choiceOf(login, expiresAt)) };
  return answer;
});

/** Which customer's password the link from a mail lets somebody choose, if it is still good. */
export const passwordLink = Effect.fn("Entrance.passwordLink")((token: Redacted.Redacted) =>
  Credentials.linkOf(token, "reset").pipe(
    Effect.flatMap(({ expiresAt, login }) =>
      login.person._tag === "User" ? choiceOf(login, expiresAt) : Effect.succeed(null),
    ),
    Effect.catchTag("Refused", () => Effect.succeed(null)),
  ),
);

const linkOfStaff = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { expiresAt, login } = yield* Credentials.linkOf(token, "reset");
  const { person } = login;
  return person._tag === "Admin" ? { expiresAt, login, person } : yield* refuse("link_expired");
});

/** The same for one of the staff, who may also be somebody new. */
export const staffLink = Effect.fn("Entrance.staffLink")(
  function* (token: Redacted.Redacted) {
    const { expiresAt, login, person } = yield* linkOfStaff(token);
    const { settings } = yield* Office;
    const link: StaffLink = Logins.isInvited(login)
      ? {
          _tag: "Invitation",
          email: login.email,
          expiresAt,
          needsSecondStep: settings.staffSecondStep,
          ...(yield* Staff.invited(person.id)),
        }
      : { _tag: "NewPassword", ...(yield* choiceOf(login, expiresAt)) };
    return link;
  },
  Effect.catchTag("Refused", () => Effect.succeed(null)),
);

/** Somebody new among the staff, whose account nobody has accepted yet. */
const colleagueOf = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const link = yield* linkOfStaff(token);
  return Logins.isInvited(link.login) ? link : yield* refuse("link_expired");
});

/** What a browser needs to have a device make the first passkey of somebody new among the staff. */
export const proposeColleaguePasskey = Effect.fn("Entrance.proposeColleaguePasskey")(function* (
  token: Redacted.Redacted,
) {
  const { login, person } = yield* colleagueOf(token);
  return yield* SecondSteps.offerTo(person, login);
});

/**
 * Accepts the account of somebody new among the staff, with what they sign in from then on. Answers the token of their
 * session, and recovery codes for a passkey.
 */
export const join = Effect.fn("Entrance.join")(function* ({ key, name, token }: Joining) {
  // Strangers do not make wsctl hash passwords without a link.
  const { login, person } = yield* inquiry(colleagueOf(token));
  const ip = yield* welcome("staff");
  const accepted = Effect.gen(function* () {
    if (!login.isOpen) return yield* refuse("account_closed");
    const passwordHash = yield* FirstKeys.hashOf(key);
    return yield* operation(
      Effect.gen(function* () {
        yield* Credentials.take(token, "reset");
        const held = yield* Logins.hold(person);
        // Somebody else may have followed another link meanwhile, or the address may be another one now.
        if (!Logins.isInvited(held) || held.email !== login.email) return yield* refuse("link_expired");
        yield* Staff.rename(person.id, name);
        if (passwordHash !== null) yield* NewPasswords.replace(held, passwordHash);
        const codes = yield* FirstKeys.keep(person, key);
        yield* auditPerson(person, { _tag: "AccountJoined" });
        return { codes, token: yield* Sessions.begin(person, ["mail"]) };
      }),
    );
  });
  return yield* accepted.pipe(asThemselves(person, ip));
});

/** Who chooses a new password, with the link from a mail or with a code that was just entered. */
const chooserOf = Effect.fnUntraced(function* (token: Redacted.Redacted | null, begunHere: Redacted.Redacted) {
  return yield* token === null ? holderOf("customer", begunHere, "new_password") : Credentials.linkOf(token, "reset");
});

/** A passkey stands for both steps. Whoever has set up a second one has to show that, and not to make another. */
const requireOneStep = (login: Login) => (Logins.isTwoStep(login) ? refuse("second_step_first") : Effect.void);

/** What a browser needs to have a device make a passkey that takes the place of a password. */
export const proposePasskeyInstead = Effect.fn("Entrance.proposePasskeyInstead")(function* (
  token: Redacted.Redacted | null,
  begunHere: Redacted.Redacted,
) {
  const { login } = yield* chooserOf(token, begunHere);
  yield* requireOneStep(login);
  return yield* SecondSteps.offerTo(login.person, login);
});

/** Has a passkey take the place of the password, which somebody else may know if they have forgotten it. */
const replaceByPasskey = Effect.fnUntraced(function* (login: Held, created: PasskeyCreated) {
  yield* requireOneStep(login);
  const { passwordHash, person } = login;
  const codes = yield* SecondSteps.keepFirstPasskey(person, created);
  yield* SecondSteps.tell(person, "passkey_added");
  if (Predicate.isNotNull(passwordHash)) {
    const current = yield* Logins.hold(person);
    yield* Logins.requireOther(current, "password");
    yield* NewPasswords.replace(current, null);
    yield* auditPerson(person, { _tag: "PasswordRemoved" });
    yield* SecondSteps.tell(person, "password_removed");
  }
  return codes;
});

const replaceByPassword = Effect.fnUntraced(function* (login: Held, passwordHash: string) {
  const { person } = login;
  yield* NewPasswords.replace(login, passwordHash);
  yield* auditPerson(person, { _tag: "PasswordChanged" });
  // Who chooses the first one was asked to by a mail just before.
  if (Predicate.isNotNull(login.passwordHash)) yield* SecondSteps.tell(person, "password");
  return [];
});

/**
 * Chooses a password with the link from a mail, or with a code that was just entered, or a passkey instead, and signs in
 * with it. Answers in which realm, how far they are, and recovery codes for a passkey.
 */
export const resetPassword = Effect.fn("Entrance.resetPassword")(function* (
  { endsOthers, key, token }: PasswordReset,
  begunHere: Redacted.Redacted,
) {
  // Strangers do not make wsctl hash passwords without a link or a code.
  const { email, login } = yield* inquiry(chooserOf(token, begunHere));
  const { person } = login;
  const realm = Logins.realmOf(person);
  const ip = yield* welcome(realm);
  const kept = Effect.gen(function* () {
    if (!login.isOpen) return yield* refuse("account_closed");
    const chosen =
      "passkey" in key ? key : { passwordHash: yield* NewPasswords.hash(key.password, Option.some(login)) };
    return yield* operation(
      Effect.gen(function* () {
        // That took long. What somebody has done meanwhile counts.
        const held = yield* Logins.hold(person);
        yield* token === null ? SignIns.take(begunHere, "new_password") : Credentials.take(token, "reset");
        if (email === null || held.email !== email) return yield* refuse("link_expired");
        // With a second step it may still be somebody else, who has to show that first.
        if (!Logins.isTwoStep(held)) yield* Credentials.prove(person, email, null);
        const current = yield* Logins.hold(person);
        const codes = yield* "passkey" in chosen
          ? replaceByPasskey(current, chosen.passkey)
          : replaceByPassword(current, chosen.passwordHash);
        yield* SignIns.voidLinks(person);
        // Whoever knew the password until now may have given something away with it, wherever they are.
        if (endsOthers) yield* Sessions.endAll(person);
        else yield* Offered.takeBack(person);
        return { realm, codes, ...(yield* pass(current, "mail", email)) };
      }),
    );
  });
  return yield* kept.pipe(asThemselves(person, ip));
});

/**
 * Has whoever has a session show again that they are not just passing by an
 * unattended screen: with a second step if they have one, or else with the
 * password. Answers what they still have to show.
 */
export const confirm = Effect.fn("Entrance.confirm")(function* (
  token: Redacted.Redacted,
  { code, passkey, password }: Confirmation,
) {
  const holder = yield* inquiry(Sessions.holderOf(token));
  if (Option.isNone(holder)) return yield* new Unauthorized();
  const person = holder.value;
  // Who acts for a customer is one of staff all the same.
  const realm = Logins.realmOf(person);
  const ip = yield* placeOf(realm);
  if (yield* Sessions.isConfirmed(token)) return { _tag: "Confirmed" } as const;
  const shown = Effect.gen(function* () {
    const login = yield* inquiry(Logins.byPerson(person));
    const proven = Effect.gen(function* () {
      if (!Logins.isTwoStep(login)) {
        if (Predicate.isNull(login.passwordHash)) return { _tag: "Nothing" } as const;
        if (password === undefined) return { _tag: "Password" } as const;
        const guess = yield* checkPassword(
          { realm, email: login.email, password },
          Option.some(login),
          "password_wrong",
        );
        const settle = Effect.andThen(Logins.holdSame(login, "password_wrong"), Guesses.giveBack(guess));
        return { _tag: "Shown", settle } as const;
      }
      const proof = passkey === undefined ? (code === undefined ? null : { code }) : { passkey };
      if (proof !== null) return { _tag: "Shown", ...(yield* SecondSteps.prove(login, proof)) } as const;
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
