/**
 * The only module that talks to the age library (#966). It encrypts to one
 * post-quantum Kinfile import key; CogVest never holds a secret key.
 */
import "./hermesCrypto";
import { Encrypter } from "age-encryption";

const recipientPattern = /^age1pq1[0-9a-z]+$/u;
const typoMessage = "That key has a typo or is cut short. Copy it again from Kinfile.";

export class KinfileKeyError extends Error {}

/**
 * The key from Kinfile's `kinfile-import-key.txt` or a paste: one `age1pq1…`
 * line. Surrounding spaces and line breaks are dropped; anything else is refused.
 */
export function parseKinfileImportKey(text: string) {
  const key = text.trim();
  if (!key) throw new KinfileKeyError("That file or text is empty. Pick the key file Kinfile saved, or paste its key.");
  if (/\s/u.test(key)) throw new KinfileKeyError("That has more than one line. A Kinfile import key is a single line.");
  if (!key.startsWith("age1pq1")) {
    throw new KinfileKeyError("That isn't a Kinfile import key. It starts with age1pq1.");
  }
  if (!recipientPattern.test(key)) throw new KinfileKeyError(typoMessage);
  // The library checks the checksum and length; adding a recipient encrypts nothing.
  try {
    new Encrypter().addRecipient(key);
  } catch {
    throw new KinfileKeyError(typoMessage);
  }
  return key;
}

export function isKinfileImportKey(value: string) {
  return recipientPattern.test(value);
}

/** The first and last 8 characters, as Kinfile shows them. */
export function kinfileKeyFingerprint(key: string) {
  return `${key.slice(0, 8)}…${key.slice(-8)}`;
}

export async function encryptForKinfile(text: string, key: string): Promise<Uint8Array> {
  if (!isKinfileImportKey(key)) throw new KinfileKeyError("The saved Kinfile key is invalid. Add it again.");
  const encrypter = new Encrypter();
  // The library also checks the key's checksum and length.
  try {
    encrypter.addRecipient(key);
  } catch {
    throw new KinfileKeyError(typoMessage);
  }
  return encrypter.encrypt(text);
}
