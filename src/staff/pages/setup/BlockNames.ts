/** What a rule of the block list is called: the network or the domain that it is about. */
import type { Wording } from "#components/Words";
import type { BlockedSubject } from "#domain/Blocks";
import { writtenAs } from "#domain/Network";

export const subjectName = ({ format }: Wording, subject: BlockedSubject): string =>
  subject._tag === "Network" ? writtenAs(subject.at) : format.host(subject.at);
