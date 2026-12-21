/** What the benchmark has to know of a system to measure it. The runner knows nothing else about any of them. */
import type { Array, Effect, FileSystem, Scope } from "effect";
import type { Digest } from "effect/crypto";
import type { HttpClient } from "effect/http";
import type { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { Input } from "./Containers.ts";
import type { Meter } from "./Meter.ts";
import type { Cores, SideName } from "./Results.ts";
import type { Spoiled } from "./Spoiled.ts";

/**
 * Every system has the same records. The customers are numbered from 1, and
 * customer `n` has two services and the ten invoices up to number `10 * n`,
 * the last of which is not paid yet.
 */
export const amounts = { customers: 10_000, services: 20_000, invoices: 100_000 };

/** How many visitors there are at once. They are as many for each system. */
export const visitors: Readonly<Record<Cores, number>> = { 1: 16, 8: 64 };

/** The first invoice of a customer, which is paid. */
export const firstInvoice = (customer: number): number => 10 * (customer - 1) + 1;
/** The last invoice of a customer, which is not. */
export const lastInvoice = (customer: number): number => 10 * customer;
/** Numbers of invoices have the same length, so that none is the beginning of another. */
export const numberOf = (invoice: number): string => `INV-${100_000 + invoice}`;
export const emailOf = (customer: number): string => `customer${customer}@example.com`;

export interface Page {
  readonly path: string;
  /** What stands in the page if it is the right one, and not in any other. */
  readonly about: string;
}

/** What a browser or a program sends to be known. */
export type Headers = Readonly<Record<string, string>>;

export interface Pages {
  readonly front: Page;
  readonly signIn: Page;
  readonly store: Page;
  /** The pages of a customer. */
  readonly home: (customer: number) => Page;
  readonly invoices: (customer: number) => Page;
  readonly invoice: (customer: number) => Page;
  /** The pages of staff. */
  readonly customers: Page;
  readonly customer: (customer: number) => Page;
  /** The same customer for a program. */
  readonly customerInApi: (customer: number) => Page;
}

export interface Database {
  /** With its version. */
  readonly title: string;
  readonly meter: Meter;
  /** Does what the SQL says that it reads. */
  readonly client: (statements: Input) => ChildProcess.StandardCommand;
}

/** A system that has started, with the records and with everyone signed in. */
export interface Running {
  /** Where it answers. If there are several, a visitor always goes to the same. */
  readonly urls: Array.NonEmptyReadonlyArray<string>;
  readonly version: string;
  /** What runs it, with its version. */
  readonly runtime: string;
  readonly meter: Meter;
  readonly database: Database;
  readonly pages: Pages;
  readonly customer: (customer: number) => Headers;
  readonly staff: Headers;
  readonly program: Headers;
  /** SQL that changes the first invoice of a customer, so that nothing about it may be kept. */
  readonly change: (customer: number) => string;
}

export interface Side {
  readonly name: SideName;
  /** The programs that have to be installed. */
  readonly needs: ReadonlyArray<string>;
  /** Installs the system from nothing. It is gone with its scope. */
  readonly start: (
    cores: Cores,
  ) => Effect.Effect<
    Running,
    Spoiled,
    | ChildProcessSpawner.ChildProcessSpawner
    | Digest.Digest
    | FileSystem.FileSystem
    | HttpClient.HttpClient
    | Scope.Scope
  >;
}
