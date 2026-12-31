/* crypto.js — end-to-end encryption of the GitHub copy.
 * AES-256-GCM with one random 256-bit key: symmetric, so no post-quantum key
 * exchange is needed. The key is shown once as a recovery code, then kept in
 * IndexedDB as a CryptoKey the page can use but not read back. */
var TCMCrypt = (function (root) {
  var AAD = "tiny-clock/v1", BLOCK = 4096, PREFIX = "tcm1-";
  function bytes(s) { return new TextEncoder().encode(s); }
  function b64(u8) { var s = ""; u8.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  function newCode() {
    return PREFIX + b64(root.crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  async function importCode(code) {
    code = String(code || "").replace(/\s/g, "");
    if (!/^tcm1-[\w-]{43}$/.test(code)) throw new Error("This recovery code is incomplete or mistyped");
    var raw = unb64(code.slice(PREFIX.length).replace(/-/g, "+").replace(/_/g, "/") + "=");
    return root.crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  }
  function parsed(text) { try { return JSON.parse(text); } catch (_) { return null; } }
  function isSealed(text) { var x = parsed(text); return !!x && x.format === AAD; }
  // Padded with spaces (JSON ignores them) so the size does not count punches.
  async function seal(key, json) {
    var plain = bytes(json), padded = new Uint8Array(Math.ceil(plain.length / BLOCK) * BLOCK).fill(32);
    padded.set(plain);
    var iv = root.crypto.getRandomValues(new Uint8Array(12)); // never reused: a new one per push
    var ct = await root.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: bytes(AAD) }, key, padded);
    return JSON.stringify({ format: AAD, iv: b64(iv), data: b64(new Uint8Array(ct)) }) + "\n";
  }
  async function open(key, text) {
    var x = parsed(text);
    try {
      return new TextDecoder().decode(await root.crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(x.iv), additionalData: bytes(AAD) }, key, unb64(x.data)));
    } catch (_) { throw new Error("Cannot decrypt the GitHub copy: wrong recovery code, or a damaged file"); }
  }

  // One key per browser. IndexedDB and not localStorage: it can hold a
  // non-extractable CryptoKey.
  function db(mode, run) {
    return new Promise(function (resolve, reject) {
      var o = root.indexedDB.open("tcm-crypto", 1);
      o.onupgradeneeded = function () { o.result.createObjectStore("keys"); };
      o.onerror = function () { reject(o.error); };
      o.onsuccess = function () {
        var tx = o.result.transaction("keys", mode), q = run(tx.objectStore("keys"));
        tx.oncomplete = function () { o.result.close(); resolve(q.result); };
        tx.onerror = tx.onabort = function () { o.result.close(); reject(tx.error); };
      };
    });
  }
  var store = {
    load: function () { return db("readonly", function (s) { return s.get("backup"); }); },
    save: function (key) { return db("readwrite", function (s) { return s.put(key, "backup"); }); },
    clear: function () { return db("readwrite", function (s) { return s.delete("backup"); }); }
  };
  return { newCode: newCode, importCode: importCode, isSealed: isSealed, seal: seal, open: open, store: store };
})(typeof window !== "undefined" ? window : globalThis);
if (typeof module !== "undefined") module.exports = TCMCrypt;
