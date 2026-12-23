/** Files as an import wants them, with a line or two for each kind of record, to go on from. */
import { Array, Effect, Record } from "effect";

import { columnsOf, type ImportFile, type ImportPlan } from "#domain/Imports";

import * as Csv from "../Csv.ts";
import type { Lines } from "./Reading.ts";

/** The plan that goes with them. It says of what stands in the files what it means here. */
export const plan: typeof ImportPlan.Encoded = {
  source: "old-system",
  days: "ymd",
  decimal: ".",
  columns: { customers: { taxId: "VAT number" } },
  values: { services: { product: { "Basic 5 GB": "Starter" } } },
};

const lines: Readonly<Record<ImportFile, Lines>> = {
  customers: [
    {
      id: "1",
      email: "kim@example.com",
      name: "Kim Lee",
      company: "Lee Consulting",
      address1: "Invalidenstraße 116",
      city: "Berlin",
      postcode: "10115",
      country: "DE",
      phone: "+49 30 123456",
      registeredOn: "2021-04-01",
      verified: "yes",
      credit: "5.00",
    },
  ],
  contacts: [
    { id: "1", customer: "1", email: "books@example.com", name: "Accounting", language: "de", copies: "invoice" },
  ],
  services: [
    {
      id: "10",
      customer: "1",
      product: "Basic 5 GB",
      status: "active",
      domain: "example.com",
      username: "example",
      cycle: "monthly",
      recurringAmount: "10.00",
      registeredOn: "2021-04-01",
      paidUntil: "2027-01-01",
    },
    {
      id: "11",
      customer: "1",
      parent: "10",
      name: "Another address",
      taxed: "yes",
      status: "active",
      cycle: "monthly",
      recurringAmount: "2.00",
      registeredOn: "2022-01-01",
      paidUntil: "2027-01-01",
    },
  ],
  domains: [
    {
      id: "20",
      customer: "1",
      name: "example.com",
      status: "active",
      years: "1",
      recurringAmount: "12.00",
      registeredOn: "2021-04-01",
      expiresOn: "2027-04-01",
      nameservers: "ns1.example.net ns2.example.net",
    },
  ],
  invoices: [
    {
      id: "30",
      customer: "1",
      number: "2026-0815",
      status: "paid",
      issuedOn: "2026-11-24",
      dueOn: "2026-12-01",
      paidOn: "2026-11-30",
      total: "11.90",
      tax1Name: "VAT",
      tax1Rate: "19",
      tax1: "1.90",
    },
    {
      id: "31",
      customer: "1",
      number: "2026-0911",
      status: "unpaid",
      issuedOn: "2026-12-18",
      dueOn: "2027-01-01",
      total: "14.28",
      tax1Name: "VAT",
      tax1Rate: "19",
      tax1: "2.28",
    },
  ],
  lines: [
    { invoice: "30", description: "Web hosting for December", amount: "10.00", taxed: "yes" },
    { invoice: "31", description: "Web hosting for January", amount: "10.00", taxed: "yes", service: "10" },
    { invoice: "31", description: "Another address for January", amount: "2.00", taxed: "yes", service: "11" },
  ],
  payments: [
    {
      id: "40",
      customer: "1",
      invoice: "30",
      gateway: "stripe",
      reference: "pi_example",
      paidOn: "2026-11-30",
      amount: "11.90",
      fee: "0.43",
    },
  ],
  tickets: [
    {
      id: "50",
      customer: "1",
      number: "384512",
      department: "Support",
      subject: "The website is slow",
      status: "answered",
      service: "10",
    },
  ],
  messages: [
    {
      id: "501",
      ticket: "50",
      author: "customer",
      writtenAt: "2026-12-01 09:00",
      message: "Every page takes ten seconds.",
    },
    {
      id: "502",
      ticket: "50",
      author: "staff",
      writtenAt: "2026-12-01 10:30",
      message: "We have moved it to a faster server.",
    },
  ],
};

/** The files, with all columns that they can have. */
export const files = Effect.all(
  Record.map(lines, (rows, file) => {
    const columns = columnsOf(file);
    const titles = plan.columns?.[file] ?? {};
    return Csv.plain([
      Array.map(columns, (column) => titles[column] ?? column),
      ...Array.map(rows, (row) => Array.map(columns, (column) => row[column] ?? "")),
    ]);
  }),
);
