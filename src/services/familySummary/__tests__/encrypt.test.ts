import fs from "node:fs";
import path from "node:path";

import { Decrypter } from "age-encryption";

import { createFamilySummary, familySummaryJson } from "@/src/domain/familySummary";
import {
  encryptForKinfile, KinfileKeyError, kinfileKeyFingerprint, parseKinfileImportKey,
} from "@/src/services/familySummary/encrypt";
import { installCryptoForHermes } from "@/src/services/familySummary/hermesCrypto";
import { familySummarySeed } from "@/src/testing/familySummaryFixture";

// Test-only keys, made for these fixtures. Never use them for real data (#966).
const testing = path.join(__dirname, "../../../testing");
const read = (name: string) => fs.readFileSync(path.join(testing, name), "utf8");
const recipient = read("familySummaryFixture.test-recipient.txt").trim();
const identity = read("familySummaryFixture.test-only-key.txt").split(/\r?\n/u).find((line) => line.startsWith("AGE-SECRET-KEY-"))!;
const encryptedFixture = path.join(testing, "familySummaryFixture.v1.test.age");

async function decrypt(file: Uint8Array) {
  const decrypter = new Decrypter();
  decrypter.addIdentity(identity);
  return decrypter.decrypt(file, "text");
}

describe("family summary encryption (#966)", () => {
  it("round-trips the summary through the Kinfile key", async () => {
    const json = familySummaryJson(createFamilySummary(familySummarySeed()));
    const file = await encryptForKinfile(json, recipient);
    expect(new TextDecoder().decode(file.slice(0, 21))).toBe("age-encryption.org/v1");
    expect(new TextDecoder().decode(file)).not.toContain("Sample");
    expect(await decrypt(file)).toBe(json);
  });

  it("writes the committed encrypted fixture, which opens to the v1 plaintext", async () => {
    const json = read("familySummaryFixture.v1.json").replaceAll("\r\n", "\n");
    if (process.env.UPDATE_FAMILY_SUMMARY_FIXTURE === "1") {
      fs.writeFileSync(encryptedFixture, await encryptForKinfile(json, recipient));
    }
    expect(await decrypt(new Uint8Array(fs.readFileSync(encryptedFixture)))).toBe(json);
  });

  it("reads a key file with a trailing line break and shows its fingerprint", () => {
    expect(parseKinfileImportKey(`  ${recipient}\r\n`)).toBe(recipient);
    expect(kinfileKeyFingerprint(recipient)).toBe(`${recipient.slice(0, 8)}…${recipient.slice(-8)}`);
  });

  it.each([
    ["", "empty"],
    ["age1qyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqszqgpqyqs3290gq", "starts with age1pq1"],
    ["AGE-SECRET-KEY-PQ-1ABC", "starts with age1pq1"],
    [`${recipient}\n${recipient}`, "single line"],
    ["age1pq1Upper", "typo"],
  ])("refuses a malformed key %#", (text, message) => {
    expect(() => parseKinfileImportKey(text)).toThrow(KinfileKeyError);
    expect(() => parseKinfileImportKey(text)).toThrow(new RegExp(message, "u"));
  });

  it("refuses a key with a bad checksum or cut short before it is saved", () => {
    const typo = `${recipient.slice(0, -1)}${recipient.endsWith("q") ? "p" : "q"}`;
    expect(() => parseKinfileImportKey(typo)).toThrow("typo or is cut short");
    expect(() => parseKinfileImportKey(recipient.slice(0, 40))).toThrow("typo or is cut short");
  });

  it("refuses to encrypt to a key with a bad checksum or cut short", async () => {
    const typo = `${recipient.slice(0, -1)}${recipient.endsWith("q") ? "p" : "q"}`;
    await expect(encryptForKinfile("{}", typo)).rejects.toThrow(KinfileKeyError);
    await expect(encryptForKinfile("{}", recipient.slice(0, 40))).rejects.toThrow(KinfileKeyError);
    await expect(encryptForKinfile("{}", "not a key")).rejects.toThrow(KinfileKeyError);
  });

  it("installs only what is missing, and never Math.random", () => {
    const secure = jest.fn((array) => array);
    const scope: { crypto?: { getRandomValues?: unknown; subtle?: unknown }; DOMException?: unknown } = {};
    expect(installCryptoForHermes(scope as never, secure as never)).toEqual({
      addedDomException: true, addedRandom: true, addedSubtleStub: true,
    });
    expect(scope.crypto?.getRandomValues).toBe(secure);
    const again = installCryptoForHermes(scope as never, jest.fn() as never);
    expect(again).toEqual({ addedDomException: false, addedRandom: false, addedSubtleStub: false });
  });

  it("makes WebCrypto calls fail as NotSupportedError, so the library takes its pure-JS path", async () => {
    const scope: { crypto?: { subtle?: { importKey: () => Promise<unknown> } }; DOMException?: unknown } = {};
    installCryptoForHermes(scope as never, jest.fn() as never);
    await expect(scope.crypto?.subtle?.importKey()).rejects.toMatchObject({ name: "NotSupportedError" });
  });
});
