// Reads messages brought over from the old Talksy. They were encrypted with
// one key that every copy of the app contained, so they were never private.
// Nothing new is written in this format, and the chat marks them as old.
import { md5 } from "hash-wasm";
import { concat, fromBase64, fromUtf8, utf8 } from "./bytes.js";

const KEY = utf8("your-super-secret-key-for-talksy");

const hexToBytes = (hex) => Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16));

export const decryptLegacy = async (content) => {
  if (!content) return "";
  try {
    // OpenSSL format, as written by crypto-js: "Salted__", salt, ciphertext.
    const data = fromBase64(content);
    if (fromUtf8(data.slice(0, 8)) !== "Salted__") return content;
    const salt = data.slice(8, 16);

    let derived = new Uint8Array();
    let block = new Uint8Array();
    while (derived.length < 48) {
      block = hexToBytes(await md5(concat(block, KEY, salt)));
      derived = concat(derived, block);
    }
    const key = await crypto.subtle.importKey(
      "raw", derived.slice(0, 32), "AES-CBC", false, ["decrypt"]
    );
    return fromUtf8(
      await crypto.subtle.decrypt(
        { name: "AES-CBC", iv: derived.slice(32, 48) }, key, data.slice(16)
      )
    );
  } catch {
    return content;
  }
};
