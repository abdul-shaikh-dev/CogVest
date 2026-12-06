/**
 * Lets the age-encryption library run on Hermes (#966), the same way the
 * Kinfile app does. Import before using the library.
 *
 * - Hermes has no crypto.getRandomValues: take it from expo-crypto, which uses
 *   the platform's secure random source. Never fall back to Math.random.
 * - Hermes has no crypto.subtle: the library takes its pure-JS path only when a
 *   WebCrypto call fails with a NotSupportedError DOMException, so install
 *   stubs that reject that way.
 * - The library's stream reads are fixed in patches/age-encryption+0.3.1.patch.
 */
import { getRandomValues } from "expo-crypto";

type CryptoLike = {
  getRandomValues?: <T extends ArrayBufferView>(array: T) => T;
  subtle?: unknown;
};

export type CryptoSetupResult = { addedDomException: boolean; addedRandom: boolean; addedSubtleStub: boolean };

export function installCryptoForHermes(
  scope: { crypto?: CryptoLike; DOMException?: unknown } = globalThis as never,
  secureRandom: <T extends ArrayBufferView>(array: T) => T = getRandomValues as never,
): CryptoSetupResult {
  const result: CryptoSetupResult = { addedDomException: false, addedRandom: false, addedSubtleStub: false };
  if (typeof scope.DOMException === "undefined") {
    scope.DOMException = class DOMException extends Error {
      constructor(message?: string, name?: string) {
        super(message);
        this.name = name ?? "Error";
      }
    };
    result.addedDomException = true;
  }
  if (!scope.crypto) scope.crypto = {};
  if (typeof scope.crypto.getRandomValues !== "function") {
    scope.crypto.getRandomValues = secureRandom;
    result.addedRandom = true;
  }
  if (!scope.crypto.subtle) {
    const NotSupported = scope.DOMException as new (message: string, name: string) => Error;
    const reject = () => Promise.reject(new NotSupported("WebCrypto isn't available here", "NotSupportedError"));
    scope.crypto.subtle = { deriveBits: reject, exportKey: reject, generateKey: reject, importKey: reject };
    result.addedSubtleStub = true;
  }
  return result;
}

installCryptoForHermes();
