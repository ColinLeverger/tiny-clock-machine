// node tests/crypto.test.js — the encrypted backup: nothing leaves in clear,
// nothing is lost between two devices that send once a day.
const assert = require("node:assert/strict");
const C = globalThis.TCMCrypt = require("../js/crypto.js");
globalThis.addEventListener = () => {};
let file = null, puts = [], refuse = 0, repoOk = true;
globalThis.fetch = async (url, init) => {
  if (!url.includes("/contents/")) return { ok: repoOk, status: repoOk ? 200 : 404, json: async () => ({}) };
  if (init.method === "GET") return file ? { status: 200, ok: true, json: async () => file } : { status: 404, ok: false, json: async () => ({}) };
  const body = JSON.parse(init.body);
  if (refuse) { refuse--; return { status: 409, ok: false, json: async () => ({ message: "sha mismatch" }) }; }
  if ((file ? file.sha : undefined) !== body.sha) return { status: 409, ok: false, json: async () => ({ message: "sha mismatch" }) };
  puts.push(atob(body.content)); file = { sha: "s" + puts.length, content: body.content };
  return { status: 200, ok: true, json: async () => ({ content: { sha: file.sha } }) };
};
const S = require("../js/sync.js");
let saved = {}; // key store of the device in use
C.store.load = async () => saved.key; C.store.save = async k => { saved.key = k; }; C.store.clear = async () => { delete saved.key; };
function device(events) {
  const mem = {}, keys = {}, d = { events, extra: { settings: {}, days: {} }, status: [], mem, keys };
  d.use = () => { saved = keys; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } }; };
  d.boot = () => { d.use(); d.sync = S.create({ getEvents: () => d.events, setEvents: l => { d.events = l; }, getExtra: () => d.extra, setExtra: x => { d.extra = x; }, onStatus: (k, t) => d.status.push([k, t]) }); };
  d.boot(); return d;
}
const times = d => d.events.map(e => e.t).sort((a, b) => a - b);

(async () => {
  // crypto: round trip, fresh IV, padding, tampering, wrong key, bad code
  const code = C.newCode(), key = await C.importCode(code);
  assert.match(code, /^tcm1-[\w-]{43}$/); assert.notEqual(code, C.newCode()); assert.equal(key.extractable, false);
  const one = await C.seal(key, '{"a":1}'), two = await C.seal(key, '{"a":1}');
  assert.notEqual(one, two); assert.deepEqual(JSON.parse(await C.open(key, one)), { a: 1 });
  assert.equal(one.length, (await C.seal(key, '{"a":' + "1".repeat(3000) + "}")).length, "size hides the content");
  const t = JSON.parse(one); t.data = (t.data[0] === "A" ? "B" : "A") + t.data.slice(1);
  await assert.rejects(C.open(key, JSON.stringify(t)), /decrypt/);
  await assert.rejects(C.open(await C.importCode(C.newCode()), one), /decrypt/);
  await assert.rejects(C.importCode(code.slice(0, -1)), /recovery code/);
  assert.equal((await C.importCode(" " + code + "\n")).type, "secret");

  // cancelled, or a repository the token cannot see: nothing sent, not connected
  const a = device([{ k: "in", t: 1000 }]);
  await assert.rejects(a.sync.connect("me/r", "tok", "", async () => { throw new Error("Cancelled"); }), /Cancelled/);
  repoOk = false; await assert.rejects(a.sync.connect("me/r", "tok", "", async () => {}), /not found/); repoOk = true;
  assert.equal(puts.length, 0); assert.equal(a.sync.config(), null); assert.equal(a.mem["tcm-sync"], undefined);

  // a change while the code is on screen is not sent, in clear or otherwise
  let shown;
  await a.sync.connect("me/r", "tok", "", async c => {
    shown = c; a.events.push({ k: "out", t: 2000 }); a.sync.changed(); await a.sync.push(false);
    assert.equal(puts.length, 0); assert.equal(JSON.parse(a.mem["tcm-sync"]).enc, true);
  });
  assert.equal(puts.length, 1); assert.ok(C.isSealed(puts[0])); assert.ok(!/events|settings/.test(puts[0]));
  assert.ok(!JSON.stringify(a.mem).includes(shown), "the code is not left in localStorage");

  // once a day: later punches wait, page close and restart included
  const next = a.sync.config().next, tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  assert.equal(new Date(next).toDateString(), tomorrow.toDateString()); assert.ok(new Date(next).getHours() >= 9 && new Date(next).getHours() < 20);
  a.events.push({ k: "in", t: 3000 }); a.sync.changed();
  assert.equal(a.sync.flush(), undefined); a.boot(); await a.sync.start();
  assert.equal(puts.length, 1); assert.ok(a.sync.config().dirty); assert.equal(a.status.at(-1)[0], "dirty");

  // second device: refused without the code or with another, joins with it
  const b = device([]);
  await assert.rejects(b.sync.connect("me/r", "tok", "", async () => {}), /enter its recovery code/);
  await assert.rejects(b.sync.connect("me/r", "tok", C.newCode()), /decrypt/);
  assert.equal(puts.length, 1);
  await b.sync.connect("me/r", "tok", shown);
  assert.deepEqual(times(b), [1000, 2000]);
  // b deletes 2000, adds 4000, and sends now
  b.events = [{ k: "in", t: 1000 }, { k: "out", t: 4000 }]; b.sync.changed(); await b.sync.now();
  // a still waits with 3000: it merges b's copy without pushing
  const n = puts.length; a.use(); await a.sync.refresh();
  assert.deepEqual(times(a), [1000, 3000, 4000]); assert.equal(puts.length, n); assert.ok(a.sync.config().dirty);
  // its slot comes: sent, and both agree
  a.sync.config().next = Date.now() - 1; await a.sync.refresh();
  assert.equal(puts.length, n + 1); assert.ok(!a.sync.config().dirty);
  b.use(); await b.sync.refresh(); assert.deepEqual(times(b), [1000, 3000, 4000]);
  // refused push: merged and retried, still encrypted
  refuse = 1; b.events.push({ k: "in", t: 5000 }); b.sync.changed(); await b.sync.now();
  assert.deepEqual(times(b), [1000, 3000, 4000, 5000]); assert.ok(puts.every(p => C.isSealed(p)));

  // key gone from the browser: says so, sends nothing, not even with force
  delete b.keys.key; b.boot(); const m = puts.length;
  await b.sync.start(); assert.match(b.status.at(-1)[1], /key missing/);
  b.events.push({ k: "out", t: 6000 }); await b.sync.push(true); assert.equal(puts.length, m); assert.equal(b.events.length, 5);
  // a plain file planted in the repository is refused
  const good = file; file = { sha: "evil", content: btoa('{"events":[]}') };
  a.use(); await a.sync.refresh(); assert.match(a.status.at(-1)[1], /not encrypted/); assert.deepEqual(times(a), [1000, 3000, 4000]);
  // a repository already in clear stays plain, and refuses a code
  const c = device([]); await assert.rejects(c.sync.connect("me/r", "tok", code), /unencrypted copy/);
  await c.sync.connect("me/r", "tok"); assert.equal(c.sync.config().enc, false);
  file = good;

  // an emptied log is still a change to send, not a reason to pull
  a.use(); a.sync.disconnect(); assert.equal(a.mem["tcm-sync"], undefined); assert.equal(a.keys.key, undefined);
  assert.equal(a.events.length, 3, "disconnecting keeps the punches");
  console.log("crypto tests passed"); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
