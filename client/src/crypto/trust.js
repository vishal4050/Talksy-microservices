// The server hands out public keys, so it could hand out a fake one and read
// along. These codes let two people check that this is not happening.
import { concat, fromBase64, sha256, toBase64 } from "./bytes.js";

export const fingerprintOf = async ({ encryption, signing }) =>
  toBase64(await sha256(concat(fromBase64(encryption), fromBase64(signing))));

/** 60 digits. Both people see the same code if their keys are genuine. */
export const securityCode = async (fingerprintA, fingerprintB) => {
  const [first, second] = [fingerprintA, fingerprintB].sort();
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-512",
      concat(fromBase64(first), fromBase64(second))
    )
  );
  const groups = [];
  for (let i = 0; i < 60; i += 5) {
    const number = bytes.subarray(i, i + 5).reduce((sum, byte) => sum * 256 + byte, 0);
    groups.push(String(number % 100_000).padStart(5, "0"));
  }
  return groups.join(" ");
};
