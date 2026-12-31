/* sync.js — GitHub Contents API backup of the punch log.
 * One JSON file in a private repo: {events, settings, days} (an older file
 * that is a bare punch list still loads). Pushed after every change with the
 * file sha, so two devices cannot silently overwrite each other; pulled back
 * when this browser has nothing. First connect merges both copies; a refused
 * push (another device wrote in between) is merged three ways and retried.
 * A new repository gets an encrypted file (crypto.js), sent about once a day:
 * a commit two seconds after each punch would give the hours away. */
var TCMSync = (function (root) {
  var Crypt = root.TCMCrypt || require("./crypto.js");
  var KEY = "tcm-sync", PATH = "tiny-clock.json";
  // ponytail: branch is always main; add an input if a repo ever needs another.
  var BRANCH = "main";

  function load() { try { return JSON.parse(root.localStorage.getItem(KEY) || "null"); } catch (_) { return null; } }
  function union(a, b) {
    var seen = {}, out = [];
    a.concat(b).forEach(function (e) {
      if (!e || (e.k !== "in" && e.k !== "out") || typeof e.t !== "number" || !isFinite(e.t)) return;
      var key = e.k + e.t, old = seen[key];
      var source = /^(recorded|typical|capped|manual|reviewed)$/.test(e.source) ? e.source : null;
      if (!old) { old = { k: e.k, t: e.t }; seen[key] = old; out.push(old); }
      // A reviewed timestamp wins; an older client without metadata cannot erase its origin.
      if (source && old.source !== "reviewed") old.source = source;
      if (e.reviewed === true) old.reviewed = true;
    });
    return out;
  }
  function keys(list) { var s = {}; list.forEach(function (e) { s[e.k + e.t] = 1; }); return s; }
  // Three-way merge of punch lists. `base` is the copy GitHub last acknowledged
  // from this device: base − local is what this device deleted (an edit is a
  // delete plus an add), local − base what it added, and the other device's
  // deletes are simply absent from `remote`. Punches are a set, so no clocks.
  // ponytail: both devices moving the same punch keeps both times; the extra
  // one shows up as an open or orphan row in the history, to fix by hand.
  function merge(base, local, remote) {
    var inBase = keys(base), inLocal = keys(local), inRemote = keys(remote);
    var baseSource = {}; base.forEach(function (e) { baseSource[e.k + e.t] = [e.source, !!e.reviewed].join(":"); });
    var kept = remote.filter(function (e) { return !(inBase[e.k + e.t] && !inLocal[e.k + e.t]); });
    return union(kept, local.filter(function (e) { return !inBase[e.k + e.t] || (inRemote[e.k + e.t] && [e.source, !!e.reviewed].join(":") !== baseSource[e.k + e.t]); }));
  }
  // What travels with the punches: settings {target, end, since, leaveYYYY:
  // [days on 1 January, total by 31 December] or [] once cleared} and day
  // marks {dayKey: "off"|"half"|"work"} ("work" = a public holiday worked as a
  // normal day). Anything odd is dropped.
  function cleanExtra(x) {
    x = x || {};
    var s = x.settings || {}, d = x.days || {}, out = { settings: {}, days: {} };
    if (s.target > 0) out.settings.target = +s.target;
    if (/^\d\d:\d\d$/.test(s.end)) out.settings.end = s.end;
    if (s.since >= 0) out.settings.since = +s.since;
    Object.keys(s).forEach(function (k) {
      var v = s[k];
      if (/^leave\d{4}$/.test(k)) { if (Array.isArray(v) && (!v.length || (v.length === 2 && v[0] >= 0 && v[1] >= v[0]))) out.settings[k] = v.map(Number); }
      // A setting from a newer version: carried along, never dropped.
      else if (/^[a-z]\w*$/i.test(k) && !/^(target|end|since)$/.test(k)) out.settings[k] = v;
    });
    Object.keys(d).forEach(function (k) { if (/^\d{4}-\d\d-\d\d$/.test(k) && (d[k] === "off" || d[k] === "half" || d[k] === "work")) out.days[k] = d[k]; });
    return out;
  }
  // Per key, b wins: for an import or a first connection, with no common past.
  function mergeExtra(a, b) {
    return { settings: Object.assign({}, a.settings, b.settings), days: Object.assign({}, a.days, b.days) };
  }
  // Three-way, per key, against what GitHub last acknowledged: a key this
  // device did not touch follows GitHub (removals included), else it wins.
  // A setting missing from GitHub is not a removal, only a version that did
  // not know it: clearing one is always written down (since: 0, leave: []).
  function mergeExtra3(base, local, remote) {
    function part(b, l, r) {
      var out = {};
      Object.keys(Object.assign({}, l, r)).forEach(function (k) {
        var v = JSON.stringify(l[k]) === JSON.stringify(b[k]) ? r[k] : l[k];
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    return { settings: part(base.settings, local.settings, Object.assign({}, local.settings, remote.settings)), days: part(base.days, local.days, remote.days) };
  }
  // The file: {events, settings, days}, or a bare punch list from before.
  function parse(json) {
    var x = JSON.parse(json);
    if (Array.isArray(x)) return { events: x, extra: cleanExtra() };
    if (!x || !Array.isArray(x.events)) throw new Error("not a punch log");
    return { events: x.events, extra: cleanExtra(x) };
  }
  // One setting, day or punch per line, in order, so the git history of the
  // file reads as what changed. ASCII only, for btoa.
  function serialize(events, extra) {
    function lines(o) { return "{" + Object.keys(o).sort().map(function (k) { return "\n" + JSON.stringify(k) + ": " + JSON.stringify(o[k]); }).join(",") + "\n}"; }
    var list = events.slice().sort(function (a, b) { return a.t - b.t; });
    return ('{\n"settings": ' + lines(extra.settings) + ',\n"days": ' + lines(extra.days) + ',\n"events": [\n' + list.map(function (e) { return JSON.stringify(e); }).join(",\n") + "\n]\n}\n")
      .replace(/[^\x00-\x7f]/g, function (c) { return "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4); });
  }

  // When the next automatic push of an encrypted copy may leave: tomorrow, at a
  // random time between 9:00 and 20:00, so that it does not follow the punches.
  function nextSlot(now) {
    var d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 9).getTime() + Math.floor(Math.random() * 11 * 3600000);
  }

  // opts: getEvents() -> list, setEvents(list) (persist without re-syncing),
  //       getExtra() -> {settings, days}, setExtra(extra), onStatus(kind, text)
  function create(opts) {
    var cfg = load(), timer = null, busy = false, rev = 0, key = null;
    function save() { if (cfg) root.localStorage.setItem(KEY, JSON.stringify(cfg)); else root.localStorage.removeItem(KEY); }
    function status(kind, text) { opts.onStatus(kind, text); }
    function when(t) { return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
    function extra() { return cleanExtra(opts.getExtra()); }

    async function api(method, body, keepalive) {
      var url = "https://api.github.com/repos/" + cfg.repo + "/contents/" + PATH + (method === "GET" ? "?ref=" + BRANCH : "");
      var headers = { Accept: "application/vnd.github+json", Authorization: "Bearer " + cfg.token, "X-GitHub-Api-Version": "2022-11-28" };
      if (body) headers["Content-Type"] = "application/json";
      var text = body ? JSON.stringify(body) : undefined;
      // Browsers refuse a keepalive request over 64 KB, about a year of punches.
      var r = await root.fetch(url, { method: method, headers: headers, body: text, cache: "no-store", keepalive: !!keepalive && (!text || text.length < 60000) });
      if (r.status === 404) return null;
      var data = await r.json().catch(function () { return {}; });
      if (!r.ok) { var e = new Error(data.message || "GitHub returned " + r.status); e.status = r.status; throw e; }
      return data;
    }
    async function read() {
      var f = await api("GET");
      return f && { sha: f.sha, text: atob(f.content.replace(/\s/g, "")) };
    }
    // Strict both ways: never push without the key, never accept a plain file
    // where an encrypted one is expected.
    function needKey() { if (!key) throw new Error("Encryption key missing on this device: disconnect, then reconnect with your recovery code"); }
    async function decode(f) {
      var text = f.text, sealed = Crypt.isSealed(text);
      if (cfg.enc) {
        needKey();
        if (!sealed) throw new Error("The GitHub copy is not encrypted any more, refusing it");
        text = await Crypt.open(key, text);
      } else if (sealed) throw new Error("The GitHub copy is encrypted: disconnect, then reconnect with your recovery code");
      var doc = parse(text);
      return { sha: f.sha, events: doc.events, extra: doc.extra };
    }
    async function remote() { var f = await read(); return f && decode(f); }
    // Plain copies go out after every change, encrypted ones at their slot.
    function due() { return !cfg.enc || !cfg.next || Date.now() >= cfg.next; }
    function waiting() { status("dirty", "Saved here, next send " + new Date(cfg.next).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })); }
    function conflict(e) { return e.status === 409 || e.status === 422; }
    function fail(e) {
      if (conflict(e)) status("conflict", "GitHub copy changed elsewhere: ⬆ overwrite it or ⬇ take it");
      else status("error", e.message);
    }
    // GitHub now holds `list` and `x`: they are the base of the next merge.
    function acked(sha, list, x) { cfg.sha = sha; cfg.base = union(list, []); cfg.baseExtra = x; cfg.at = Date.now(); save(); }
    async function put(sha, keepalive) {
      var list = union(opts.getEvents(), []), x = extra();
      var text = serialize(list, x);
      // Encrypting is asynchronous: a page closed right now may not send. It
      // stays dirty and goes out next time, the punches are in this browser.
      if (cfg.enc) { needKey(); text = await Crypt.seal(key, text); }
      var body = { message: "Punch log", content: btoa(text), branch: BRANCH };
      if (sha) body.sha = sha;
      var res = await api("PUT", body, keepalive);
      if (!res) throw new Error("GitHub cannot write to " + cfg.repo + ": check the repository and the token");
      if (cfg.enc) cfg.next = nextSlot(Date.now());
      acked(res.content.sha, list, x);
    }
    function take(r) {
      var list = union(r.events, []), mine = extra().settings;
      opts.setEvents(list);
      opts.setExtra({ settings: Object.assign({}, mine, r.extra.settings), days: r.extra.days });
      acked(r.sha, list, extra());
      sendBack(r);
    }
    // A setting this device has and GitHub lost (an older version saved without
    // it): send it back, or the other devices never see it.
    function sendBack(r) {
      if (Object.keys(extra().settings).some(function (k) { return !(k in r.extra.settings); })) changed();
    }

    async function push(force, keepalive) {
      if (!cfg || busy) return;
      busy = true; clearTimeout(timer); status("syncing", "Saving to GitHub…");
      try {
        var r0 = rev, sha = cfg.sha, r;
        if (force) { r = await remote(); sha = r && r.sha; }
        try { await put(sha, keepalive); }
        catch (e) {
          if (force || !conflict(e)) throw e;
          // Another device wrote in between: merge against what this device
          // last pushed and retry with the fresh sha. A second refusal is a
          // real race and lands in fail(), where ⬆ / ⬇ settle it by hand.
          r = await remote();
          opts.setEvents(merge(cfg.base || [], opts.getEvents(), r ? r.events : []));
          var theirs = r ? r.extra : cleanExtra();
          // No baseExtra yet: this device last synced with an older version.
          opts.setExtra(r && cfg.baseExtra ? mergeExtra3(cfg.baseExtra, extra(), theirs) : mergeExtra(theirs, extra()));
          await put(r && r.sha, keepalive);
        }
        // A punch made while the PUT was in flight is not in what GitHub got.
        if (rev !== r0) return changed();
        cfg.dirty = false; save();
        status("ok", "Saved to GitHub " + when(cfg.at));
      } catch (e) { fail(e); }
      finally { busy = false; }
    }
    async function pull() {
      if (!cfg || busy) return;
      busy = true; clearTimeout(timer); status("syncing", "Loading from GitHub…");
      try {
        var r = await remote();
        if (!r) { status("error", "No " + PATH + " on GitHub yet, push first"); return; }
        cfg.dirty = false; take(r);
        status("ok", "Loaded from GitHub " + when(cfg.at));
      } catch (e) { fail(e); }
      finally { busy = false; }
    }
    // Local is clean and GitHub moved on (another device wrote): take it.
    // Nothing local can be lost, everything here was already acknowledged.
    // An encrypted copy can wait a day to leave: meanwhile what the other
    // device sent is merged in here, without pushing.
    async function refresh() {
      if (!cfg || busy || (root.navigator && root.navigator.onLine === false)) return;
      if (cfg.dirty) { if (!cfg.enc) return; if (due()) return push(false); }
      busy = true;
      try {
        var r = await remote();
        // Dirty by now: a punch came in during the fetch. Taking GitHub's copy
        // would erase it, so its own push merges the two instead.
        if (cfg && !cfg.dirty && r && r.sha !== cfg.sha) { take(r); status("ok", "Loaded from GitHub " + when(cfg.at)); }
        else if (cfg && !cfg.dirty && r) { status("ok", "Up to date with GitHub " + when(Date.now())); sendBack(r); }
        else if (cfg && cfg.enc && r) {
          if (r.sha !== cfg.sha) {
            opts.setEvents(merge(cfg.base || [], opts.getEvents(), r.events));
            opts.setExtra(mergeExtra3(cfg.baseExtra || cleanExtra(), extra(), r.extra));
            acked(r.sha, r.events, r.extra);
          }
          if (!due()) waiting();
        }
      } catch (e) { fail(e); }
      finally { busy = false; }
      if (cfg && cfg.dirty && due()) { clearTimeout(timer); timer = setTimeout(function () { push(false); }, 2000); }
    }
    // The button: send what waits, or look for news.
    function now() { return cfg && cfg.dirty ? push(false) : refresh(); }
    // First connection: merge both copies (GitHub's settings and marks win,
    // the usual case being a new device with defaults), then push the result.
    // An empty repository is encrypted: with `code` when given, else with a new
    // key whose code goes through onCode(code), resolved once it is written
    // down. A repository that already holds a plain file stays plain.
    async function connect(repo, token, code, onCode) {
      repo = (repo || "").trim(); token = (token || "").trim(); code = (code || "").trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Repository must be owner/name");
      if (!token) throw new Error("Token is required");
      var given = code ? await Crypt.importCode(code) : null, r = null;
      // enc until proven plain: a reload half-way must never push in clear.
      cfg = { repo: repo, token: token, sha: null, dirty: true, enc: true }; key = given;
      busy = true; status("syncing", "Connecting…");
      try {
        var f = await read();
        if (f && !Crypt.isSealed(f.text)) {
          if (given) throw new Error("This repository holds an unencrypted copy, and its history would keep it: use a new, empty one");
          cfg.enc = false;
        } else if (f && !given) throw new Error("This backup is encrypted: enter its recovery code");
        else if (!f) {
          var found = await root.fetch("https://api.github.com/repos/" + repo, { method: "GET", headers: { Authorization: "Bearer " + token }, cache: "no-store" });
          if (!found.ok) throw new Error("Repository not found, or this token has no access to it");
          if (!given) {
            code = Crypt.newCode();
            await onCode(code);
            key = await Crypt.importCode(code);
          }
        }
        if (f) r = await decode(f);
        if (cfg.enc) await Crypt.store.save(key);
        save();
      } catch (e) { cfg = null; key = null; save(); fail(e); throw e; }
      finally { busy = false; }
      if (r) {
        opts.setEvents(union(opts.getEvents(), r.events));
        opts.setExtra(mergeExtra(extra(), r.extra));
        cfg.sha = r.sha; cfg.base = union(r.events, []); cfg.baseExtra = r.extra; save();
      }
      return push(false);
    }
    function disconnect() {
      clearTimeout(timer);
      if (cfg && cfg.enc) Crypt.store.clear().catch(function () {});
      cfg = null; key = null; save(); status("off", "Not connected");
    }
    function changed() {
      if (!cfg) return;
      rev++; cfg.dirty = true; save(); clearTimeout(timer);
      if (!due()) return waiting();
      status("dirty", "Waiting to save…");
      timer = setTimeout(function () { push(false); }, 2000);
    }
    function flush() { if (cfg && cfg.dirty && !busy && due()) return push(false, true); }
    function start() {
      root.addEventListener("pagehide", flush);
      root.addEventListener("online", flush);
      if (root.document) root.document.addEventListener("visibilitychange", function () { if (root.document.hidden) flush(); else if (cfg && cfg.dirty && due()) push(false); else refresh(); });
      if (!cfg) { status("off", "Not connected"); return; }
      if (!cfg.enc || key) return resume();
      return Crypt.store.load().then(function (k) { if (!cfg) return; key = k || null; needKey(); return resume(); }).catch(fail);
    }
    function resume() {
      if (!opts.getEvents().length && !(cfg.enc && cfg.dirty)) return pull();
      if (cfg.dirty && due()) return push(false);
      if (!cfg.dirty) status("ok", "Saved to GitHub" + (cfg.at ? " " + when(cfg.at) : ""));
      return refresh();
    }
    return { config: function () { return cfg; }, connect: connect, disconnect: disconnect, changed: changed,
      push: push, pull: pull, refresh: refresh, flush: flush, start: start, now: now };
  }
  return { create: create, union: union, merge: merge, cleanExtra: cleanExtra, mergeExtra: mergeExtra, mergeExtra3: mergeExtra3, parse: parse, serialize: serialize, nextSlot: nextSlot, PATH: PATH };
})(typeof window !== "undefined" ? window : globalThis);
if (typeof module !== "undefined") module.exports = TCMSync;
