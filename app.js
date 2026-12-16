/* 道众新人培训 · 播放器 v2（纯前端，内容用口令加密）
   12-11 张总要求：声音可选；右下角嘟嘟会动；画面更美观、有动效；学习中途随机跳出抽问防走神 */
(function () {
  "use strict";
  var $app = document.getElementById("app");
  var S = { meta: null, key: null, data: null, user: null, prog: {}, speed: 1, voice: "charles" };
  try { S.speed = +JSON.parse(localStorage.getItem("dz_speed") || "1") || 1; } catch (e) {}
  var cache = {};
  var PAL = [["#3b5bff", "#8a5cff"], ["#0ea5e9", "#3b5bff"], ["#10b981", "#0ea5e9"], ["#8b5cf6", "#ec4899"],
    ["#f97316", "#ef4444"], ["#ef4444", "#f59e0b"], ["#06b6d4", "#6366f1"], ["#f59e0b", "#f97316"]];

  /* ---------- 小工具 ---------- */
  function ls(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null");
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function toast(msg) {
    var d = document.createElement("div");
    d.className = "toast"; d.textContent = msg; document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 2800);
  }
  function b64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function el(id) { return document.getElementById(id); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function shuffle(a, r) { r = r || Math.random; for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function aurora() {
    var d = '<div class="aurora"><i></i><i></i><i></i></div><div class="dots">';
    for (var i = 0; i < 16; i++) d += '<b style="left:' + rnd(2, 98).toFixed(1) + '%;animation-duration:' + rnd(9, 20).toFixed(1) + 's;animation-delay:-' + rnd(0, 20).toFixed(1) + 's;width:' + rnd(2, 5).toFixed(1) + 'px;height:' + rnd(2, 5).toFixed(1) + 'px"></b>';
    return d + '</div>';
  }
  function palOf(c) { var i = courses().indexOf(c); return PAL[(i < 0 ? 0 : i) % PAL.length]; }
  /* 12-14 审美收敛：全站一套颜色，不再按课换配色（palOf 留着备用） */
  function palStyle(c) { return ""; }
  var ICO_VOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>';

  /* ---------- 解密 ---------- */
  function deriveKey(pass) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: b64(S.meta.salt), iterations: S.meta.iter, hash: "SHA-256" },
        base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    });
  }
  function dec(buf, key) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key || S.key, buf.slice(12));
  }
  /* 网络偶尔会断一下：失败后隔 1 秒、2.5 秒各重试一次 */
  function getBin(path, n) {
    n = n || 0;
    return fetch(path + "?v=" + S.meta.ver).then(function (r) {
      if (!r.ok) throw new Error("加载失败：" + path);
      return r.arrayBuffer();
    }).catch(function (e) {
      if (n >= 2) { e.net = true; throw e; }
      return new Promise(function (res) { setTimeout(res, n ? 2500 : 1000); }).then(function () { return getBin(path, n + 1); });
    });
  }
  function blobUrl(path, type) {
    if (!path) return Promise.resolve(null);
    if (cache[path]) return cache[path];
    cache[path] = getBin(path).then(dec).then(function (b) {
      return URL.createObjectURL(new Blob([b], { type: type }));
    });
    cache[path].catch(function () { delete cache[path]; });
    return cache[path];
  }
  /* 视频比较大：边下边报进度（老浏览器没有 body 读取器时退回普通下载） */
  function videoUrl(path, onPct) {
    if (cache[path]) return cache[path];
    var p = fetch(path + "?v=" + S.meta.ver).then(function (r) {
      if (!r.ok) throw new Error("加载失败：" + path);
      var total = +r.headers.get("content-length") || 0;
      if (!r.body || !r.body.getReader || !total) return r.arrayBuffer();
      var rd = r.body.getReader(), got = 0, parts = [];
      return (function pump() {
        return rd.read().then(function (x) {
          if (x.done) {
            var all = new Uint8Array(got), o = 0;
            parts.forEach(function (c) { all.set(c, o); o += c.length; });
            return all.buffer;
          }
          parts.push(x.value); got += x.value.length; onPct(Math.min(got / total, 1));
          return pump();
        });
      })();
    }).then(dec).then(function (b) { return URL.createObjectURL(new Blob([b], { type: "video/mp4" })); });
    cache[path] = p;
    p.catch(function () { delete cache[path]; });
    return p;
  }
  function tryLogin(pass) {
    return deriveKey(pass).then(function (key) {
      return getBin("d/data.bin").then(function (buf) { return dec(buf, key); }).then(function (plain) {
        S.key = key;
        S.data = JSON.parse(new TextDecoder().decode(plain));
        var vs = voices(), saved = ls("dz_voice");
        S.voice = vs.some(function (v) { return v.id === saved; }) ? saved : vs[0].id;
        return true;
      });
    });
  }

  /* ---------- 声音 ---------- */
  function voices() { return (S.data && S.data.voices && S.data.voices.length) ? S.data.voices : [{ id: "charles", name: "男声", desc: "沉稳" }]; }
  function voiceName(id) { var v = voices().filter(function (x) { return x.id === id; })[0]; return v ? v.name : "男声"; }
  function audioOf(s) {
    if (!s.audio) return null;
    if (typeof s.audio === "string") return { p: s.audio, v: null };
    var v = s.audio[S.voice] ? S.voice : (s.audio.charles ? "charles" : Object.keys(s.audio)[0]);
    return { p: s.audio[v], v: v };
  }
  function t0Of(l, v) { if (l.t0 == null) return null; return typeof l.t0 === "object" ? l.t0[v] : l.t0; }

  /* ---------- 进度 ---------- */
  function pkey() { return "dz_prog_" + S.user.name + "_" + S.user.phone; }
  function loadProg() { S.prog = ls(pkey()) || {}; }
  function saveProg() { ls(pkey(), S.prog); }
  function P(cid) { return S.prog[cid] || (S.prog[cid] = { front: 0, passed: false, best: null, tries: 0 }); }
  function courses() { return S.data.courses.filter(function (c) { return c.chapters.length; }); }
  function finals() { return S.data.courses.filter(function (c) { return !c.chapters.length; }); }
  function flat(c) {
    var out = [];
    c.chapters.forEach(function (ch, ci) { ch.slides.forEach(function (s, si) { out.push({ s: s, ci: ci, si: si }); }); });
    return out;
  }
  function allCoursesPassed() { return courses().every(function (c) { return P(c.id).passed; }); }

  /* ---------- 路由 ---------- */
  function go(h) { location.hash = h; }
  window.addEventListener("hashchange", route);
  function route() {
    stopPlayer();
    if (!S.data || !S.user) return renderLogin();
    var h = location.hash.replace(/^#\/?/, "").split("/");
    if (h[0] === "c" && h[1]) return renderCourse(h[1]);
    if (h[0] === "x" && h[1]) return renderExam(h[1]);
    renderHome();
  }

  function topbar(dark) {
    return '<div class="top' + (dark ? " dark" : "") + '"><img src="logo.png" alt=""><span class="brand">道众新人培训</span><span class="sp"></span>' +
      '<span class="who">' + esc(S.user.name) + '（' + esc(S.user.phone) + '）</span>' +
      '<button class="lk" id="home">课程首页</button><button class="lk" id="out">退出</button></div>';
  }
  function bindTop() {
    var h = el("home"); if (h) h.onclick = function () { go("/"); };
    var o = el("out"); if (o) o.onclick = function () {
      if (!confirm("退出后需要重新输入姓名和口令，学习进度会保留。确定退出？")) return;
      localStorage.removeItem("dz_user"); localStorage.removeItem("dz_pass"); S.user = null; S.data = null; route();
    };
  }

  /* ---------- 登录 ---------- */
  function renderLogin() {
    var u = ls("dz_user") || {};
    $app.innerHTML =
      '<div class="login">' + aurora() + '<div class="card"><div class="peek"><img src="dudu.webp" alt=""></div>' +
      '<h1><span>道众</span>新人培训</h1><p class="hint">看完课件、通过考试，就完成了入职培训</p>' +
      '<div class="field"><label>姓名</label><input id="nm" value="' + esc(u.name || "") + '" placeholder="例如：张三"></div>' +
      '<div class="field"><label>手机号后四位</label><input id="ph" maxlength="4" inputmode="numeric" value="' + esc(u.phone || "") + '" placeholder="例如：1234"></div>' +
      '<div class="field"><label>培训口令（问人事要）</label><input id="pw" type="password" placeholder="口令"></div>' +
      '<div class="err" id="er"></div><button class="btn wide" id="go">开始学习</button></div></div>';
    var btn = el("go");
    function submit() {
      var name = el("nm").value.replace(/[|\s]+/g, " ").trim();
      var phone = el("ph").value.trim();
      var pass = el("pw").value.trim();
      var er = el("er");
      if (!name) return (er.textContent = "请填写姓名");
      if (!/^\d{4}$/.test(phone)) return (er.textContent = "手机号后四位是 4 个数字");
      if (!pass) return (er.textContent = "请填写口令");
      btn.disabled = true; btn.textContent = "正在打开……"; er.textContent = "";
      tryLogin(pass).then(function () {
        S.user = { name: name, phone: phone };
        ls("dz_user", S.user); ls("dz_pass", pass);
        loadProg(); route();
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = "开始学习";
        er.textContent = e && e.net ? "网络不通，培训内容没下载下来。请检查网络后再点一次" : "口令不对，请向人事确认";
      });
    }
    btn.onclick = submit;
    el("pw").onkeydown = function (e) { if (e.key === "Enter") submit(); };
  }

  /* ---------- 首页 ---------- */
  function renderHome() {
    var cs = courses(), fs = finals();
    var total = cs.length + fs.length;
    var done = cs.concat(fs).filter(function (c) { return P(c.id).passed; }).length;
    var R = 56, C = 2 * Math.PI * R;
    var html = topbar() + '<div class="homewrap"><div class="hero">' + aurora() + '<div class="in"><div class="grow">' +
      '<h2>你好，' + esc(S.user.name) + '</h2><p>' + (done === total ? "全部课程都通过了，培训完成！" :
        "共 " + total + " 门课，每门看完就能考，90 分及格。嘟嘟陪你一起学。") + '</p></div>' +
      '<div class="ring"><svg width="132" height="132"><circle cx="66" cy="66" r="' + R + '" stroke="rgba(255,255,255,.15)" stroke-width="10" fill="none"/>' +
      '<circle class="fg" id="rg" cx="66" cy="66" r="' + R + '" stroke="url(#gg)" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '"/>' +
      '<defs><linearGradient id="gg"><stop offset="0" stop-color="#ff9a2e"/><stop offset="1" stop-color="#ff9a2e"/></linearGradient></defs></svg>' +
      '<div class="v"><b>' + done + '/' + total + '</b><small>已通过</small></div></div>' +
      '<div class="mini"><img src="dudu.webp" alt=""></div></div></div><div class="home"><div class="grid">';
    cs.forEach(function (c, i) {
      var p = P(c.id), n = flat(c).length, tag;
      if (p.passed) tag = '<span class="tag ok">✓ 已通过 · ' + p.best + ' 分</span>';
      else if (p.tries > 0) tag = '<span class="tag bad">未通过 · 最高 ' + p.best + ' 分</span>';
      else if (p.front >= n) tag = '<span class="tag go">已学完，去考试</span>';
      else if (p.front > 0) tag = '<span class="tag go">学到 ' + Math.round(p.front / n * 100) + '%</span>';
      else tag = '<span class="tag">未开始</span>';
      html += '<div class="cc" style="' + palStyle(c) + ';animation-delay:' + (i * 60) + 'ms"><div class="thumb"><div class="no">第 ' + (i + 1) + ' 课 · 约 ' + (c.minutes || "") + ' 分钟</div>' +
        '<h3>' + esc(c.title) + '</h3><div class="num">' + (i + 1 < 10 ? "0" : "") + (i + 1) + '</div></div><div class="body">' +
        '<div class="sub">' + esc(c.subtitle || "") + '</div><div class="meta">' + tag +
        '<span><button class="btn ghost" data-c="' + c.id + '">' + (p.front > 0 ? "继续学" : "开始学") + '</button>' +
        (p.front >= n ? ' <button class="btn" data-x="' + c.id + '">考试</button>' : "") + '</span></div></div></div>';
    });
    fs.forEach(function (c) {
      var p = P(c.id), open = allCoursesPassed();
      var tag = p.passed ? '<span class="tag ok">已通过 · ' + p.best + ' 分</span>' :
        (open ? '<span class="tag go">可以考了</span>' : '<span class="tag">前面的课都通过后解锁</span>');
      html += '<div class="cc"><div class="thumb"><div class="no">结业</div><h3>' + esc(c.title) + '</h3></div><div class="body">' +
        '<div class="sub">' + esc(c.subtitle || "所有课程通过后参加，90 分及格。") + '</div><div class="meta">' + tag +
        (open ? '<button class="btn" data-x="' + c.id + '">开始考试</button>' : "") + '</div></div></div>';
    });
    html += '</div>';
    if (allCoursesPassed()) {
      html += '<div class="finish"><b>8 门课全部通过，培训完成了。</b> <span id="fin">' +
        (ls(pkey() + "_sent") ? "成绩已经发给人事。" : "正在把成绩发给人事……") + '</span>' +
        ' <button class="btn ghost" id="resend" style="display:none">重新发送成绩</button></div>';
    }
    if (S.data.links && S.data.links.length) {
      html += '<div class="sec">推荐学习（不考试）</div><div class="links">';
      S.data.links.forEach(function (l) {
        html += '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.title) + '<small>' + esc(l.desc || "") + '</small></a>';
      });
      html += '</div>';
    }
    html += '</div></div>';
    $app.innerHTML = html; bindTop();
    // 12-14：回到首页时看一眼线上有没有发新版；有就自动刷新（首页没有会丢的东西），不用让人按 Ctrl+F5
    fetch("d/meta.json?t=" + Date.now()).then(function (r) { return r.json(); }).then(function (m) {
      if (m && m.ver && m.ver !== S.meta.ver && !S.sending && !sessionStorage.getItem("dz_rl_" + m.ver)) {
        sessionStorage.setItem("dz_rl_" + m.ver, "1"); location.reload();
      }
    }).catch(function () {});
    setTimeout(function () { var r = el("rg"); if (r) r.style.strokeDashoffset = C * (1 - done / total); }, 120);
    $app.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { go("/c/" + b.dataset.c); }; });
    $app.querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { go("/x/" + b.dataset.x); }; });
    var rs = el("resend");
    if (rs) {
      rs.onclick = function () { rs.style.display = "none"; sendSummary(el("fin")); };
      if (!ls(pkey() + "_sent")) sendSummary(el("fin"));
    }
  }

  /* ---------- 嘟嘟 ---------- */
  var TIPS = ["认真听哦～", "这页要记住！", "跟上，别走神～", "坐直了没？", "我在盯着你学哦", "加油，快学完了！", "累了就喝口水", "这个考试会考哦"];
  var CHEERS = ["嘿嘿～", "一起加油！", "你学得真认真！", "别戳我啦～", "嘟嘟陪你学！"];
  function Mascot(host) {
    var m = document.createElement("div");
    m.className = "mascot";
    m.innerHTML = '<div class="shadow"></div><div class="flip"><div class="body"><img src="dudu.webp" alt="">' +
      '<i class="lid" style="left:27.95%;top:32.82%;width:18.33%;height:8.05%"></i>' +
      '<i class="lid" style="left:53.63%;top:32.82%;width:18.78%;height:8.05%"></i></div></div><div class="bubble"></div>';
    host.appendChild(m);
    var self = { el: m, x: 0, busy: false, dead: false, quietMode: false, timers: [] };
    var ACTS = ["walk", "jump", "hop", "wiggle", "spin", "dance", "shake", "quiet", "lean", "sleepy"];
    function later(fn, ms) { var t = setTimeout(function () { if (!self.dead) fn(); }, ms); self.timers.push(t); return t; }
    function clear() { ACTS.forEach(function (a) { m.classList.remove(a); }); var z = m.querySelector(".zz"); if (z) z.remove(); }
    self.act = function (name, ms, cb) {
      clear(); void m.offsetWidth; m.classList.add(name); self.busy = true;
      later(function () { m.classList.remove(name); self.busy = false; if (cb) cb(); }, ms);
    };
    self.walkTo = function (x) {
      var dx = x - self.x; if (Math.abs(dx) < 10) return;
      clear(); m.classList.toggle("left", dx < 0);
      var dur = Math.abs(dx) / 55;
      m.style.setProperty("--mt", dur + "s"); m.style.setProperty("--mx", x + "px");
      m.classList.add("walk"); self.busy = true; self.x = x;
      later(function () { m.classList.remove("walk"); self.busy = false; if (Math.random() < .5) later(function () { m.classList.remove("left"); }, 600); }, dur * 1000);
    };
    self.say = function (txt, ms) {
      var b = m.querySelector(".bubble"); b.textContent = txt; b.classList.add("show");
      clearTimeout(self.sayT); self.sayT = later(function () { b.classList.remove("show"); }, ms || 2600);
    };
    self.hearts = function (n) {
      for (var i = 0; i < (n || 3); i++) (function (i) {
        later(function () {
          var h = document.createElement("span"); h.className = "heart"; h.textContent = "♥";
          h.style.setProperty("--hx", rnd(-50, 50).toFixed(0) + "px"); m.appendChild(h);
          setTimeout(function () { h.remove(); }, 1500);
        }, i * 160);
      })(i);
    };
    self.quiet = function (on, txt) {
      self.quietMode = on; clear();
      if (on) {
        m.classList.add("quiet", "sleepy");
        var z = document.createElement("span"); z.className = "zz"; z.textContent = "z"; m.appendChild(z);
        if (txt) self.say(txt, 3000);
      } else { self.act("hop", 1500); }
    };
    function blink() {
      if (self.dead) return;
      if (!m.classList.contains("sleepy")) {
        m.classList.add("blink"); setTimeout(function () { m.classList.remove("blink"); }, 130);
        if (Math.random() < .25) setTimeout(function () { m.classList.add("blink"); setTimeout(function () { m.classList.remove("blink"); }, 120); }, 260);
      }
      later(blink, rnd(2200, 5200));
    }
    function idle() {
      if (self.dead) return;
      if (!self.busy && !self.quietMode) {
        var r = Math.random();
        if (r < .26) self.walkTo(-Math.round(rnd(0, 60)));
        else if (r < .37) self.act("jump", 950);
        else if (r < .46) self.act("hop", 1500);
        else if (r < .54) self.act("wiggle", 1300);
        else if (r < .61) self.act("spin", 1100);
        else if (r < .67) { self.act("dance", 2400); self.hearts(2); }
        else if (r < .75) self.act("lean", 2400);
        else if (r < .87) { clear(); m.classList.add("quiet"); self.busy = true; later(function () { m.classList.remove("quiet"); self.busy = false; }, rnd(5000, 9000)); }
        else self.say(pick(TIPS));
      }
      later(idle, rnd(3500, 8000));
    }
    m.onclick = function (e) { e.stopPropagation(); if (self.quietMode) return; self.act("hop", 1500); self.hearts(3); self.say(pick(CHEERS)); };
    self.destroy = function () { self.dead = true; self.timers.forEach(clearTimeout); };
    later(blink, 1500); later(idle, 2500);
    return self;
  }

  /* ---------- 课件版式 ---------- */
  function items(s) { return s.items || []; }
  function chars(t) {
    return String(t || "").split("").map(function (ch, i) {
      return ch === " " ? " " : '<span class="ch" style="--d:' + i + '">' + esc(ch) + '</span>';
    }).join("");
  }
  function head(s, cls, extra) {
    var wm = String(s.kicker || "").split(/[·\s]/).filter(Boolean).pop() || "";
    return '<div class="sl ' + cls + '"' + (extra || "") + '>' + (wm ? '<div class="wm">' + esc(wm) + '</div>' : "") +
      (s.kicker ? '<div class="kick">' + esc(s.kicker) + '</div><br>' : "") +
      '<div class="ttl">' + chars(s.title) + '</div>';
  }
  function frame(s, cls) { return s.image ? '<div class="frame ' + (cls || "") + '"><img data-img="' + esc(s.image) + '" alt=""></div>' : ""; }
  var L = {
    cover: function (s) {
      var m = String(s.kicker || "").match(/(\d+)/), n = m ? (m[1].length < 2 ? "0" : "") + m[1] : "";
      return '<div class="sl l-cover">' + (s.image ? '<img class="bgimg" data-img="' + esc(s.image) + '" alt="">' : "") +
        (n ? '<div class="bigno" data-n="' + n + '">' + n + '</div>' : "") +
        '<div class="kick">' + esc(s.kicker || "") + '</div><div class="ttl">' + chars(s.title) + '</div><div class="bar2"></div></div>';
    },
    bullets: function (s) {
      var n = items(s).length, two = !s.image && n >= 5;
      var h = '<div class="row"><div class="ul' + (s.image && n >= 5 ? ' many' : '') + (two ? ' two" style="grid-template-rows:repeat(' + Math.ceil(n / 2) + ',auto)' : "") + '">';
      items(s).forEach(function (it, i) {
        h += '<div class="li it" data-i="' + i + '"><div class="n">' + (i + 1) + '</div><div><div class="t">' + esc(it.text) + '</div>' +
          (it.sub ? '<div class="d">' + esc(it.sub) + '</div>' : "") + '</div></div>';
      });
      h += '</div>' + (s.image ? '<div class="pic">' + frame(s) + (s.caption ? '<div class="cap">' + esc(s.caption) + '</div>' : "") + '</div>' : "") + '</div>';
      return head(s, "l-bullets") + h + '</div>';
    },
    numbers: function (s) {
      var h = '<div class="nums">';
      items(s).forEach(function (it, i) {
        var num = String(it.num || "");
        h += '<div class="nb glass it" data-i="' + i + '"><div class="big' + (num.length > 5 ? " sm" : "") + '" data-num="' + esc(num) + '">' + esc(num) + '</div>' +
          '<div class="t">' + esc(it.text) + '</div>' + (it.sub ? '<div class="d">' + esc(it.sub) + '</div>' : "") + '</div>';
      });
      return head(s, "l-numbers") + h + '</div></div>';
    },
    steps: function (s) {
      var n = items(s).length, cols = n <= 4 ? n : 3;
      var h = '<div class="track"><i style="width:0"></i></div><div class="steps" style="grid-template-columns:repeat(' + cols + ',1fr)">';
      items(s).forEach(function (it, i) {
        h += '<div class="st glass it" data-i="' + i + '"><span class="k">第 ' + (i + 1) + ' 步</span><div class="t">' + esc(it.text) + '</div>' +
          (it.sub ? '<div class="d">' + esc(it.sub) + '</div>' : "") + '</div>';
      });
      return head(s, "l-steps") + h + '</div></div>';
    },
    cards: function (s) {
      var n = items(s).length, cols = n <= 3 ? n : (n === 4 ? 2 : 3);
      var h = '<div class="cards" style="grid-template-columns:repeat(' + cols + ',1fr)">';
      items(s).forEach(function (it, i) {
        h += '<div class="cd glass it" data-i="' + i + '"><div class="t">' + esc(it.text) + '</div>' + (it.sub ? '<div class="d">' + esc(it.sub) + '</div>' : "") + '</div>';
      });
      return head(s, "l-cards") + h + '</div></div>';
    },
    image: function (s) {
      var h = '<div class="row"><div class="big">' + frame(s) + '</div>';
      if (items(s).length) {
        h += '<div class="notes">';
        items(s).forEach(function (it, i) {
          h += '<div class="note it" data-i="' + i + '"><div class="t">' + esc(it.text) + '</div>' + (it.sub ? '<div class="d">' + esc(it.sub) + '</div>' : "") + '</div>';
        });
        h += '</div>';
      }
      return head(s, "l-image") + h + '</div></div>';
    },
    table: function (s) {
      var t = s.table || { head: [], rows: [] };
      var h = '<div class="tw' + (t.rows.length > 6 ? " dense" : "") + '"><table><thead><tr>' + t.head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join("") + '</tr></thead><tbody>';
      t.rows.forEach(function (r, i) {
        h += '<tr class="it" data-i="' + i + '">' + r.map(function (x) { return '<td>' + esc(x) + '</td>'; }).join("") + '</tr>';
      });
      return head(s, "l-table") + h + '</tbody></table></div></div>';
    },
    video: function (s) {
      return head(s, "l-video") + '<div class="vbox"><video id="vd" playsinline controlslist="nodownload noplaybackrate" disablepictureinpicture></video>' +
        '<div class="vload" id="vl"><div>视频加载中 <span id="vpc">0%</span></div><div class="bar"><i id="vbar"></i></div><small>网络慢的话，可以直接点「下一页」跳过，这段不考</small></div></div>' +
        (s.caption ? '<div class="cap">' + esc(s.caption) + '</div>' : "") + '</div>';
    },
    quote: function (s) {
      var it = items(s)[0] || { text: s.title };
      return '<div class="sl l-quote"><div class="qm">“</div>' + (s.kicker ? '<div class="kick">' + esc(s.kicker) + '</div>' : "") +
        (it.text !== s.title ? '<div class="ttl">' + chars(s.title) + '</div>' : "") +
        '<div class="q it" data-i="0">' + esc(it.text) + '</div>' + (it.sub ? '<div class="d it" data-i="0">' + esc(it.sub) + '</div>' : "") + '</div>';
    }
  };

  /* ---------- 播放页 ---------- */
  var PL = null;
  function stopPlayer() {
    if (!PL) return;
    PL.dead = true;
    if (PL.audio) { PL.audio.pause(); PL.audio = null; }
    clearInterval(PL.timer); clearTimeout(PL.next); clearTimeout(PL.qtimer); cancelAnimationFrame(PL.raf);
    window.removeEventListener("resize", PL.fit); if (PL.ro) PL.ro.disconnect();
    document.removeEventListener("keydown", PL.key);
    document.removeEventListener("click", PL.closeMenus);
    if (PL.mascot) PL.mascot.destroy();
    PL = null;
  }

  function renderCourse(cid) {
    var c = S.data.courses.filter(function (x) { return x.id === cid; })[0];
    if (!c || !c.chapters.length) return go("/");
    var list = flat(c), p = P(cid);
    var startAt = Math.min(p.front, list.length - 1);
    var drawer = '<div class="drawer" id="dw">', k = 0, segs = "";
    c.chapters.forEach(function (ch, ci) {
      drawer += '<h4>' + (ci + 1) + '. ' + esc(ch.title) + '</h4>';
      ch.slides.forEach(function (s) { drawer += '<button class="s" data-k="' + k + '">' + esc(s.title) + '</button>'; k++; });
      segs += '<div class="seg" style="flex:' + ch.slides.length + '"><i></i></div>';
    });
    drawer += '</div>';
    var vmenu = voices().map(function (v) { return '<button data-voice="' + v.id + '"' + (v.id === S.voice ? ' class="on"' : "") + '>' + esc(v.name) + '<small>' + esc(v.desc || "") + '</small></button>'; }).join("");
    var smenu = [2, 1.75, 1.5, 1.25, 1, 0.75].map(function (x) { return '<button data-v="' + x + '"' + (x === S.speed ? ' class="on"' : "") + '>' + (x === 1 ? "1.0× 正常" : x + "×") + '</button>'; }).join("");
    $app.innerHTML = '<div class="playpage" style="' + palStyle(c) + '">' + topbar(true) + '<div class="player">' + drawer +
      '<div class="stagewrap" id="sw"><div class="stage" id="st">' + aurora() +
      '<div class="chip"><span class="dot"></span><span id="chp"></span><span class="pg" id="ps"></span></div>' +
      '<div class="slot" id="slot"></div><div class="subs" id="sb"></div></div></div>' +
      '<div class="rot">手机竖着看字太小：请把手机横过来，或者用电脑打开</div>' +
      '<div class="ctrl"><button class="ib" id="toc">☰ 目录</button><button class="ib" id="pv">‹ 上一页</button><button class="ib pri" id="pp">❚❚</button>' +
      '<button class="ib" id="nx">下一页 ›</button><button class="ib" id="rp">↺ 重听</button>' +
      '<div class="prog" id="pg">' + segs + '<span class="knob" id="kn"></span></div><span class="pos" id="pos"></span>' +
      '<div class="menuw"><button class="ib" id="vb">' + ICO_VOL + esc(voiceName(S.voice)) + '</button><div class="menu" id="vm">' + vmenu + '</div></div>' +
      '<div class="menuw"><button class="ib" id="spd">' + (S.speed === 1 ? "倍速" : S.speed + "×") + '</button><div class="menu" id="spdm">' + smenu + '</div></div>' +
      '<button class="ib ex" id="ex" style="display:none">去考试 →</button></div></div></div>';
    bindTop();
    PL = { c: c, list: list, cur: startAt, playing: true, fit: null, plan: quizPlan(c) };
    PL.mascot = Mascot(el("st"));
    PL.fit = function () {
      var w = el("sw"), st = el("st");
      if (!w || !st) return;
      var pad = w.clientWidth < 900 ? 12 : 32;
      var sc = Math.min((w.clientWidth - pad) / 1280, (w.clientHeight - pad * 0.75) / 720);
      st.style.transform = "scale(" + sc + ")";
      st.style.left = (w.clientWidth - 1280 * sc) / 2 + "px";
      st.style.top = (w.clientHeight - 720 * sc) / 2 + "px";
    };
    window.addEventListener("resize", PL.fit); PL.fit();
    if (window.ResizeObserver) { PL.ro = new ResizeObserver(PL.fit); PL.ro.observe(el("sw")); }
    el("pv").onclick = function () { if (PL.cur > 0) show(PL.cur - 1); };
    el("nx").onclick = function () { if (PL.cur < P(cid).front && PL.cur < list.length - 1) show(PL.cur + 1); };
    el("rp").onclick = function () { show(PL.cur); };
    el("pp").onclick = function () { setPlaying(!PL.playing); };
    el("toc").onclick = function (e) { e.stopPropagation(); el("dw").classList.toggle("open"); };
    function menu(btn, box, onpick) {
      el(btn).onclick = function (e) { e.stopPropagation(); var o = el(box).classList.contains("open"); PL.closeMenus(); if (!o) el(box).classList.add("open"); };
      el(box).querySelectorAll("button").forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation(); el(box).querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
          el(box).classList.remove("open"); onpick(b);
        };
      });
    }
    menu("spd", "spdm", function (b) {
      S.speed = +b.dataset.v; ls("dz_speed", S.speed);
      el("spd").textContent = S.speed === 1 ? "倍速" : S.speed + "×";
      if (PL.audio) PL.audio.playbackRate = S.speed;
    });
    menu("vb", "vm", function (b) {
      if (PL.quiz) return;
      S.voice = b.dataset.voice; ls("dz_voice", S.voice);
      el("vb").innerHTML = ICO_VOL + esc(voiceName(S.voice));
      PL.mascot.say("换成" + voiceName(S.voice) + "啦！"); PL.mascot.act("hop", 1500);
      show(PL.cur);
    });
    PL.closeMenus = function () { ["spdm", "vm"].forEach(function (id) { var x = el(id); if (x) x.classList.remove("open"); }); var d = el("dw"); if (d) d.classList.remove("open"); };
    document.addEventListener("click", PL.closeMenus);
    el("dw").onclick = function (e) { e.stopPropagation(); };
    el("ex").onclick = function () { go("/x/" + cid); };
    $app.querySelectorAll(".drawer .s").forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.k;
        if (i <= P(cid).front && i < list.length) { show(i); el("dw").classList.remove("open"); }
        else toast("还没学到这里，先按顺序看完前面的内容");
      };
    });
    el("pg").onclick = function (e) {
      var r = el("pg").getBoundingClientRect(), i = Math.floor((e.clientX - r.left) / r.width * list.length);
      i = Math.max(0, Math.min(list.length - 1, i));
      if (i <= P(cid).front) show(i); else toast("还没学到这里，先按顺序看完前面的内容");
    };
    PL.key = function (e) {
      if (!PL || PL.quiz || /INPUT|TEXTAREA/.test((e.target || {}).tagName)) return;
      if (e.target && e.target.tagName === "BUTTON") e.target.blur(); // 焦点在按钮上时，空格会再点一次按钮
      if (e.code === "Space") { e.preventDefault(); setPlaying(!PL.playing); }
      if (e.key === "ArrowLeft") el("pv").click();
      if (e.key === "ArrowRight") el("nx").click();
    };
    document.addEventListener("keydown", PL.key);
    show(startAt);
    setTimeout(function () { if (PL) { PL.mascot.act("jump", 950); PL.mascot.say(p.front ? "欢迎回来，接着学！" : "我是嘟嘟，陪你学这门课！", 3200); } }, 700);
  }

  function setPlaying(on) {
    if (!PL || PL.quiz) return;
    PL.playing = on;
    el("pp").innerHTML = on ? "❚❚" : "▶";
    if (PL.audio) { if (on) PL.audio.play().catch(needClick); else PL.audio.pause(); }
    if (!on) PL.mascot.quiet(true, "暂停中，等你回来～");
    else if (PL.mascot.quietMode) PL.mascot.quiet(false);
  }
  /* 只有浏览器不让自动播放（NotAllowedError）才要用户点一下；翻页打断播放（AbortError）不算 */
  function needClick(e) {
    if (e && e.name && e.name !== "NotAllowedError") return;
    setPlaying(false);
    if (el("sb")) el("sb").innerHTML ='<span class="msg">点下面橙色的播放键，开始播放</span>';
  }

  function refreshUI() {
    var p = P(PL.c.id), n = PL.list.length, s = PL.list[PL.cur];
    el("pv").disabled = PL.cur === 0;
    el("nx").disabled = !(PL.cur < p.front && PL.cur < n - 1);
    el("pos").textContent = (PL.cur + 1) + " / " + n;
    el("chp").textContent = "第 " + (s.ci + 1) + " 章 · " + PL.c.chapters[s.ci].title;
    el("ps").textContent = (s.si + 1) + " / " + PL.c.chapters[s.ci].slides.length;
    el("ex").style.display = p.front >= n ? "" : "none";
    var k = 0;
    $app.querySelectorAll("#pg .seg").forEach(function (seg, ci) {
      var m = PL.c.chapters[ci].slides.length, f = Math.max(0, Math.min(m, p.front - k));
      seg.querySelector("i").style.width = (f / m * 100) + "%"; k += m;
    });
    el("kn").style.left = ((PL.cur + .5) / n * 100) + "%";
    $app.querySelectorAll(".drawer .s").forEach(function (b) {
      var i = +b.dataset.k;
      b.className = "s" + (i === PL.cur ? " cur" : "") + (i < p.front ? " done" : "") + (i > p.front ? " lock" : "");
    });
  }

  function show(i) {
    if (!PL || PL.quiz) return; // 抽问没答完不能翻页
    if (PL.audio) { PL.audio.pause(); PL.audio = null; }
    clearInterval(PL.timer); clearTimeout(PL.next); cancelAnimationFrame(PL.raf);
    var old = PL.el, prevCh = PL.list[PL.cur] ? PL.list[PL.cur].ci : -1;
    PL.cur = i; PL.line = -1; PL.lit = -1;
    var s = PL.list[i].s, slot = el("slot");
    var wrap = document.createElement("div");
    wrap.innerHTML = (L[s.layout] || L.bullets)(s);
    var node = wrap.firstChild; node.classList.add("enter");
    if (old) { old.classList.remove("enter"); old.classList.add("leave"); setTimeout(function () { old.remove(); }, 520); }
    slot.appendChild(node); PL.el = node;
    node.querySelectorAll("[data-img]").forEach(function (im) {
      im.onload = function () { fitSlide(node); };
      blobUrl(im.dataset.img, "image/webp").then(function (u) { if (u) im.src = u; });
    });
    fitSlide(node);
    refreshUI();
    reveal(0); el("sb").innerHTML = "";
    if (s.layout === "cover" && PL.list[i].ci !== prevCh && i > 0) { PL.mascot.act("jump", 950); PL.mascot.say("新的一章！"); }
    // 提前下载下一页
    var nxt = PL.list[i + 1];
    if (nxt) {
      var na = audioOf(nxt.s); if (na) blobUrl(na.p, "audio/mpeg").catch(function () {});
      if (nxt.s.image) blobUrl(nxt.s.image, "image/webp").catch(function () {});
    }
    var lines = s.script || [];
    var token = PL;
    if (s.video) {
      // 12-14：新人反馈这页黑屏卡住。视频不考，进来就放开“下一页”；下载时显示进度
      var pv = P(PL.c.id); if (pv.front < i + 1) { pv.front = i + 1; saveProg(); refreshUI(); }
      var onPct = function (f) {
        if (PL !== token || PL.cur !== i) return;
        var a = el("vpc"), b = el("vbar"); if (a) a.textContent = Math.round(f * 100) + "%"; if (b) b.style.width = Math.round(f * 100) + "%";
      };
      videoUrl(s.video, onPct).then(function (u) {
        if (PL !== token || PL.cur !== i) return;
        var v = el("vd"); if (!v) return;
        var vl = el("vl"); if (vl) vl.style.display = "none";
        v.src = u; v.playbackRate = S.speed; v.defaultPlaybackRate = S.speed; PL.audio = v;
        var subs = s.subs || [];
        v.ontimeupdate = function () {
          var txt = ""; subs.forEach(function (x) { if (v.currentTime >= x.at) txt = x.text; });
          el("sb").textContent = txt;
        };
        v.onended = function () { slideDone(i); };
        if (PL.playing) v.play().catch(needClick);
      }).catch(function () {
        if (PL !== token || PL.cur !== i) return;
        var vl = el("vl"); if (vl) vl.innerHTML = '<div>视频没加载出来</div><small>这段不考，点「下一页」继续；想看可以点「重听」再试</small>';
        slideDone(i);
      });
      return;
    }
    var au = audioOf(s);
    if (au) {
      PL.lv = au.v;
      // 12-14：网慢时配音要下几秒，这期间给个提示，免得以为卡住了
      var waitT = setTimeout(function () {
        if (PL === token && PL.cur === i && !PL.audio && el("sb") && !el("sb").innerHTML) el("sb").innerHTML = '<span class="msg wait">配音加载中……</span>';
      }, 900);
      blobUrl(au.p, "audio/mpeg").then(function (u) {
        clearTimeout(waitT);
        if (PL !== token || PL.cur !== i) return;
        var w = el("sb").querySelector(".wait"); if (w) el("sb").innerHTML = "";
        var a = new Audio(u); a.playbackRate = S.speed; PL.audio = a;
        a.onended = function () { slideDone(i); };
        (function loop() {
          if (PL !== token || PL.cur !== i) return;
          if (!a.paused) tick(a.currentTime, null, a.duration);
          PL.raf = requestAnimationFrame(loop);
        })();
        if (PL.playing) a.play().catch(needClick);
      }).catch(function () {
        clearTimeout(waitT);
        if (PL !== token || PL.cur !== i) return;
        el("sb").innerHTML = "";
        toast("这一页的配音没下载下来，先放字幕；点「↺ 重听」可以再试");
        fallback(lines, i);
      });
    } else fallback(lines, i);
  }

  /* 内容太多的页自动缩小，保证不被下面的字幕条和嘟嘟挡住（舞台 720 高，内容最低到 584） */
  var CONTENT_BOTTOM = 562;  /* 12-14：嘟嘟头顶在 572，留出余量 */
  function fitSlide(node) {
    if (!node || !node.parentNode) return;
    node.querySelectorAll(".l-numbers .big").forEach(function (b) {
      b.style.fontSize = "";
      if (b.scrollWidth > b.clientWidth + 1) b.style.fontSize = Math.floor(parseFloat(getComputedStyle(b).fontSize) * b.clientWidth / b.scrollWidth) + "px";
    });
    var box = node.querySelector(".row,.nums,.steps,.cards,.tw,.vbox");
    if (!box) return;
    box.style.transform = ""; box.style.width = "";
    var avail = CONTENT_BOTTOM - box.offsetTop;
    if (box.offsetHeight <= avail) return;
    // 缩小后一行能放更多字、高度会变，所以用二分法找“刚好放得下”的最大比例
    function fits(s) { box.style.transform = "scale(" + s + ")"; box.style.width = (100 / s) + "%"; return box.offsetHeight * s <= avail; }
    box.style.transformOrigin = "0 0";
    var lo = 0.5, hi = 1;
    for (var k = 0; k < 7; k++) { var mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    fits(lo);
  }

  /* 没有配音时按字数估时长 */
  function fallback(lines, i) {
    var t = 0;
    lines.forEach(function (l) { l._t0 = t; t += Math.max(2.2, (l.say || "").length / 4.5); });
    var total = t, now = 0;
    PL.lv = "_";
    PL.timer = setInterval(function () {
      if (!PL || !PL.playing || PL.quiz) return;
      now += 0.1 * S.speed; tick(now, lines, total);
      if (now >= total) { clearInterval(PL.timer); slideDone(i); }
    }, 100);
  }

  function lineStart(l) { return PL.lv === "_" ? l._t0 : t0Of(l, PL.lv); }
  function tick(t, lines, dur) {
    if (!PL) return;
    var s = PL.list[PL.cur].s; lines = lines || s.script || [];
    var k = -1;
    for (var j = 0; j < lines.length; j++) { var t0 = lineStart(lines[j]); if (t0 != null && t >= t0) k = j; }
    if (k < 0) return;
    var txt = lines[k].say || "";
    if (k !== PL.line) {
      PL.line = k; PL.lit = -1; PL.ck = -1; PL.cks = chunks(txt);
      PL.cum = []; var w = 0;
      for (var x = 0; x < txt.length; x++) { w += /[，。；：！？、]/.test(txt[x]) ? 2.6 : 1; PL.cum.push(w); }
      reveal(lines[k].reveal || 0);
    }
    var a = lineStart(lines[k]), nb = k + 1 < lines.length ? lineStart(lines[k + 1]) : null;
    var b = nb != null ? nb - 0.3 : (isFinite(dur) && dur ? dur : a + 4) - 0.1;
    var f = Math.max(0, Math.min(1, (t - a) / Math.max(0.5, b - a)));
    var target = f * (PL.cum.length ? PL.cum[PL.cum.length - 1] : 0) * 1.04, n = 0;
    while (n < PL.cum.length && PL.cum[n] - 1 < target) n++;
    var c = 0; while (c < PL.cks.length - 1 && n > PL.cks[c][1]) c++;
    if (c !== PL.ck) {
      PL.ck = c; PL.lit = -1;
      el("sb").innerHTML = '<span class="ln">' + txt.slice(PL.cks[c][0], PL.cks[c][1]).split("").map(function (ch) { return '<span class="w">' + esc(ch) + '</span>'; }).join("") + '</span>';
      PL.ws = el("sb").querySelectorAll(".w");
    }
    var m = n - PL.cks[c][0];
    if (m !== PL.lit) { PL.lit = m; for (var q = 0; q < PL.ws.length; q++) PL.ws[q].classList.toggle("on", q < m); }
  }

  /* 把一句话按标点切成几段，每段尽量不超过 34 个字；返回 [[起, 止], …] */
  function chunks(txt) {
    var parts = txt.match(/[^，。；：！？、]+[，。；：！？、”’）》]*/g) || [txt], out = [], a = 0, len = 0;
    parts.forEach(function (p) {
      if (len && len + p.length > 34) { out.push([a, a + len]); a += len; len = 0; }
      len += p.length;
    });
    out.push([a, txt.length]);
    var n = out.length;
    if (n > 1 && out[n - 1][1] - out[n - 1][0] < 7 && out[n - 1][1] - out[n - 2][0] <= 42) { out[n - 2][1] = out[n - 1][1]; out.pop(); }
    return out;
  }

  function reveal(n) {
    var root = PL && PL.el; if (!root) return;
    var its = root.querySelectorAll(".it"), total = 0;
    its.forEach(function (x) { total = Math.max(total, +x.dataset.i + 1); });
    var lay = PL.list[PL.cur].s.layout;
    root.classList.toggle("spot", n >= 1 && total > 1 && lay !== "table" && lay !== "quote");
    its.forEach(function (e) {
      var i = +e.dataset.i, was = e.classList.contains("on");
      e.classList.toggle("on", i < n);
      e.classList.toggle("now", i === n - 1 && total > 1);
      if (!was && i < n) countUp(e);
    });
    var tr = root.querySelector(".track i"); if (tr) tr.style.width = (total ? Math.min(1, n / total) * 100 : 0) + "%";
  }
  function countUp(e) {
    var b = e.querySelector("[data-num]"); if (!b) return;
    var raw = b.dataset.num, m = raw.match(/^([^\d]*)([\d.]+)(.*)$/);
    if (!m) return;
    var end = parseFloat(m[2]), dp = (m[2].split(".")[1] || "").length, t0 = performance.now();
    (function step(now) {
      var k = Math.min(1, (now - t0) / 1100);
      b.textContent = m[1] + (end * (1 - Math.pow(1 - k, 3))).toFixed(dp) + m[3];
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  function slideDone(i) {
    if (!PL || PL.dead) return;
    var p = P(PL.c.id), n = PL.list.length, isNew = i + 1 > p.front;
    if (isNew) { p.front = i + 1; saveProg(); }
    refreshUI();
    var next = function () {
      if (i < n - 1) PL.next = setTimeout(function () { if (PL && PL.playing && PL.cur === i) show(i + 1); }, 900);
      else finishCourse();
    };
    if (isNew && PL.plan[i] && !(p.quiz && p.quiz[i])) {
      // 先记成“没答”并锁住控制条，再弹题：这样刷新、翻页都躲不掉
      p.quiz = p.quiz || {}; p.quiz[i] = { ok: false, to: true, ms: null }; saveProg();
      PL.quiz = true; document.querySelector(".playpage").classList.add("quizzing"); PL.closeMenus();
      var tk = PL;
      PL.next = setTimeout(function () { if (PL === tk) openQuiz(i, next); }, 500);
    } else next();
  }
  function finishCourse() {
    el("sb").innerHTML = '<span class="msg">本课学完了，可以去考试了。</span>';
    PL.mascot.act("dance", 2400); PL.mascot.hearts(5); PL.mascot.say("学完啦！去考试吧～", 4000);
    var d = document.createElement("div");
    d.className = "sl l-quote enter";
    d.innerHTML = '<div class="kick">学完了</div><div class="q it on">' + esc(PL.c.title) + '</div>' +
      '<div class="d it on">90 分及格，没过可以回来重看再考</div><div style="margin-top:36px"><button class="btn lg" id="gox">开始考试</button></div>';
    if (PL.el) { PL.el.classList.add("leave"); var o = PL.el; setTimeout(function () { o.remove(); }, 520); }
    el("slot").appendChild(d); PL.el = d;
    var cid = PL.c.id;
    d.querySelector("#gox").onclick = function () { go("/x/" + cid); };
    confetti(el("st"));
  }

  /* ---------- 随堂抽问（防走神） ----------
     每门课从第 2 章起，每章大约 80% 的概率抽一页（不是章节封面、要有 2 条以上内容），第一次学到那页讲完时跳出来。
     抽哪页按“姓名 + 手机后四位 + 课”定，同一个人刷新也不变，不同人不一样。
     题目由刚讲完的那一页自动生成：正确选项来自这一页，干扰项来自别的课，60 秒不答算走神。 */
  function eligible(s) {
    if (/cover|quote|video/.test(s.layout)) return false;
    if (s.layout === "table") return (s.table && s.table.rows.length >= 2);
    return items(s).filter(function (it) { return it.text; }).length >= 2;
  }
  function quizPlan(c) {
    var r = rng(hash(S.user.name + "|" + S.user.phone + "|" + c.id)), out = {}, k = 0;
    c.chapters.forEach(function (ch, ci) {
      var el_ = [];
      ch.slides.forEach(function (s, si) { if (ci > 0 && si > 0 && eligible(s)) el_.push(k); k++; });
      if (el_.length && r() < 0.8) out[el_[Math.floor(r() * el_.length)]] = 1;
    });
    return out;
  }
  function pool() {
    if (S.pool) return S.pool;
    var P_ = { items: [], titles: [], nums: [], cells: [] };
    courses().forEach(function (c) {
      flat(c).forEach(function (x) {
        var s = x.s;
        if (s.layout !== "cover") P_.titles.push({ t: s.title, c: c.id });
        items(s).forEach(function (it) {
          if (it.text && s.layout !== "quote") P_.items.push({ t: it.text, c: c.id });
          if (s.layout === "numbers" && it.num) P_.nums.push({ t: String(it.num), c: c.id });
        });
        if (s.table) s.table.rows.forEach(function (r) { if (r[0]) P_.cells.push({ t: r[0], c: c.id }); });
      });
    });
    return (S.pool = P_);
  }
  /* 数字题的错误选项：单位不变，把数换成相近的另一个数（15 元 → 10 元、20 元、30 元） */
  function numAlts(raw, taken) {
    var g = raw.match(/\d+(?:\.\d+)?/g);
    if (!g || g.length !== 1 || /\d\s*[:：\-–~至到]\s*\d/.test(raw)) return [];
    var v = parseFloat(g[0]), dp = (g[0].split(".")[1] || "").length, c;
    if (dp) c = [v + 0.5, v - 0.5, v * 2, v + 1, v / 2];
    else if (v >= 1900 && v <= 2100) c = [v - 1, v + 1, v - 2, v + 2, v - 3, v + 3];
    else { var st = v >= 1000 ? 500 : v >= 100 ? 50 : v >= 20 ? 10 : v >= 10 ? 5 : 1; c = [v + st, v - st, v * 2, Math.round(v / 2), v + 2 * st, v - 2 * st, v + 3 * st]; }
    var out = [], seen = {}; taken.forEach(function (x) { seen[x] = 1; });
    shuffle(c).forEach(function (x) {
      if (!(x > 0)) return;
      var sx = raw.replace(g[0], x.toFixed(dp));
      if (!seen[sx] && out.length < 3) { seen[sx] = 1; out.push(sx); }
    });
    return out;
  }
  function distract(list, cid, exclude, right, n, page) {
    var bad = {}; exclude.forEach(function (x) { bad[x] = 1; });
    page = page || "";
    function near(t) { for (var i = 0; i + 3 <= t.length; i++) if (page.indexOf(t.substr(i, 3)) >= 0) return true; return false; }
    var cand = list.filter(function (x) { return x.c !== cid && !bad[x.t] && x.t.length <= 18 && !near(x.t); });
    cand.sort(function (a, b) { return Math.abs(a.t.length - right.length) - Math.abs(b.t.length - right.length) + (Math.random() - .5) * 8; });
    var out = [], seen = {};
    for (var i = 0; i < cand.length && out.length < n; i++) if (!seen[cand[i].t]) { seen[cand[i].t] = 1; out.push(cand[i].t); }
    return out;
  }
  function makeQuiz(s, cid) {
    var P_ = pool(), its = items(s).filter(function (it) { return it.text; }), q;
    var mine = its.map(function (it) { return it.text; }).concat([s.title]);
    // 本页出现过的所有字：干扰项里有连续 3 个字和本页一样的不要，免得出现“也算对”的选项
    var page = [s.title, s.kicker || "", s.caption || ""].concat(items(s).map(function (it) { return (it.text || "") + " " + (it.sub || "") + " " + (it.num || ""); }))
      .concat(s.table ? [s.table.head.join(" ")].concat(s.table.rows.map(function (r) { return r.join(" "); })) : [])
      .concat((s.script || []).map(function (l) { return l.say || ""; })).join(" ");
    if (s.layout === "numbers" && its.some(function (it) { return it.num; }) && Math.random() < .7) {
      var it = pick(its.filter(function (x) { return x.num; }));
      var d = numAlts(String(it.num), its.map(function (x) { return String(x.num); }));
      if (d.length === 3) q = { q: "刚才讲到「<em>" + esc(it.text) + "</em>」，对应的数字是？", right: String(it.num), opts: d };
    }
    if (!q && s.layout === "table" && Math.random() < .7) {
      var cells = s.table.rows.map(function (r) { return r[0]; }).filter(Boolean), cell = pick(cells);
      var d2 = distract(P_.cells.concat(P_.items), cid, cells.concat(mine), cell, 3, page);
      if (d2.length === 3) q = { q: "刚才那张表里，出现了下面哪一项？", right: cell, opts: d2 };
    }
    if (!q && its.length && Math.random() < .65) {
      var one = pick(its).text, d3 = distract(P_.items, cid, mine, one, 3, page);
      if (d3.length === 3) q = { q: "刚才这一页，讲到了下面哪一条？", right: one, opts: d3 };
    }
    if (!q) q = { q: "刚才这一页讲的是什么？", right: s.title, opts: distract(P_.titles, cid, mine, s.title, 3, page) };
    q.opts = shuffle(q.opts.concat([q.right]));
    return q;
  }
  function openQuiz(i, then) {
    var s = PL.list[i].s, cid = PL.c.id, p = P(cid), t0 = Date.now(), LIMIT = 60, tk = PL;
    var q = makeQuiz(s, cid);
    p.quiz = p.quiz || {}; p.quiz[i] = { ok: false, to: true, ms: null }; saveProg(); // 先记成“没答”，答了再改，防止刷新逃过
    PL.quiz = true; el("st").classList.add("quizon"); document.querySelector(".playpage").classList.add("quizzing");
    PL.mascot.act("jump", 950); PL.mascot.say("突击提问！", 2500);
    var box = document.createElement("div"); box.className = "qz";
    box.innerHTML = '<div class="card"><div class="hd"><span class="badge">嘟嘟突击提问</span><small>刚讲完的内容，' + LIMIT + ' 秒内作答</small></div>' +
      '<div class="qt">' + q.q + '</div><div class="ops">' + q.opts.map(function (o, j) {
        return '<button class="op" data-j="' + j + '"><b>' + String.fromCharCode(65 + j) + '</b><span>' + esc(o) + '</span></button>';
      }).join("") + '</div><div class="fb" id="qfb"></div><div class="timer" id="qtm"></div></div>';
    el("st").appendChild(box);
    var tm = el("qtm");
    requestAnimationFrame(function () { tm.style.transition = "transform " + LIMIT + "s linear"; tm.style.transform = "scaleX(0)"; });
    var over = false;
    function close(fn) {
      box.style.transition = "opacity .35s"; box.style.opacity = 0;
      setTimeout(function () {
        box.remove(); if (PL !== tk) return;
        PL.quiz = false; el("st").classList.remove("quizon"); document.querySelector(".playpage").classList.remove("quizzing"); fn();
      }, 350);
    }
    function after(ok) {
      var fb = el("qfb");
      if (ok) {
        fb.className = "fb ok"; fb.innerHTML = "答对了！继续学习 →";
        confetti(el("st")); PL.mascot.act("dance", 2400); PL.mascot.hearts(4); PL.mascot.say(pick(["厉害！", "听得很认真！", "满分专注力！"]));
        setTimeout(function () { if (PL === tk) close(then); }, 1700);
      } else {
        fb.className = "fb no";
        fb.innerHTML = '正确答案是「' + esc(q.right) + '」 <button class="btn ghost" id="qre">↺ 重听这一页</button><button class="btn" id="qgo">继续</button>';
        PL.mascot.act("shake", 1000); PL.mascot.say("下次要专心哦～");
        el("qre").onclick = function () { close(function () { show(i); }); };
        el("qgo").onclick = function () { close(then); };
      }
    }
    box.querySelectorAll(".op").forEach(function (b) {
      b.onclick = function () {
        if (over || PL !== tk) return; over = true; clearTimeout(PL.qtimer);
        tm.style.transition = "none"; tm.style.transform = getComputedStyle(tm).transform;
        var ok = q.opts[+b.dataset.j] === q.right;
        box.querySelectorAll(".op").forEach(function (x) { x.disabled = true; if (q.opts[+x.dataset.j] === q.right) x.classList.add("right"); });
        if (!ok) b.classList.add("wrong");
        p.quiz[i] = { ok: ok, to: false, ms: Date.now() - t0 }; saveProg();
        after(ok);
      };
    });
    PL.qtimer = setTimeout(function () {
      if (over || PL !== tk) return; over = true;
      box.querySelectorAll(".op").forEach(function (x) { x.disabled = true; });
      var fb = el("qfb"); fb.className = "fb no";
      fb.innerHTML = '嘟嘟发现你好像走神了，这次记为“没答”。 <button class="btn" id="qbk">我回来了，重听这一页</button>';
      PL.mascot.quiet(true, "喂～醒醒！");
      el("qbk").onclick = function () { PL.mascot.quiet(false); close(function () { show(i); }); };
    }, LIMIT * 1000);
  }
  function confetti(host) {
    var c = document.createElement("div"); c.className = "confetti";
    var cols = ["#ff9a2e", "#ffb866", "#f4f1ea", "#3ccb7f"];
    for (var i = 0; i < 70; i++) {
      var b = document.createElement("i");
      b.style.left = rnd(0, 100) + "%"; b.style.background = pick(cols);
      b.style.setProperty("--dx", rnd(-160, 160).toFixed(0) + "px"); b.style.setProperty("--r", rnd(-720, 720).toFixed(0) + "deg");
      b.style.animationDuration = rnd(1.6, 3).toFixed(2) + "s"; b.style.animationDelay = rnd(0, .4).toFixed(2) + "s";
      c.appendChild(b);
    }
    host.appendChild(c); setTimeout(function () { c.remove(); }, 3600);
  }
  function quizStat(cid) {
    var z = (P(cid).quiz) || {}, n = 0, ok = 0, to = 0;
    Object.keys(z).forEach(function (k) { n++; if (z[k].ok) ok++; if (z[k].to) to++; });
    return { n: n, ok: ok, to: to };
  }

  /* ---------- 考试 ---------- */
  function renderExam(cid) {
    var c = S.data.courses.filter(function (x) { return x.id === cid; })[0];
    if (!c || !c.exam) return go("/");
    var p = P(cid);
    if (c.chapters.length && p.front < flat(c).length) { toast("先把课件看完，才能考试"); return go("/c/" + cid); }
    if (!c.chapters.length && !allCoursesPassed()) { toast("前面的课都通过后才能考结业考试"); return go("/"); }
    var raw = c.exam.questions, TY = { single: "单选", multi: "多选", judge: "判断" };
    /* 12-16 新人反馈题目固定好背：每次考试题目顺序、选项顺序都重新打乱。
       输入框的 name / value 仍用原题号、原选项号，判分和成绩记录不受影响。
       “以上都是”“上述三项全失去”这类选项固定放最后；题目写 "fixed": true 不打乱选项。
       答到一半刷新：打乱结果和已选答案一起存在本机，回来还是同一张卷。 */
    var dk = pkey() + "_draft_" + cid, draft = ls(dk);
    var plan = draft && draft.v === 2 && draft.n === raw.length ? draft : null;
    if (!plan) {
      plan = { v: 2, n: raw.length, ans: [], order: shuffle(raw.map(function (_, k) { return k; })), perm: raw.map(function (q) {
        var o = q.type === "judge" ? [0, 1] : q.options.map(function (_, j) { return j; });
        if (q.type === "judge" || q.fixed) return o;
        var tail = o.filter(function (j) { return /以上|上述/.test(q.options[j]) && /都|全|均|三项/.test(q.options[j]); });
        return shuffle(o.filter(function (j) { return tail.indexOf(j) < 0; })).concat(tail);
      }) };
      ls(dk, plan);
    }
    var qs = plan.order.map(function (k) { return raw[k]; });
    var h = topbar() + '<div class="exam"><h2>' + esc(c.title) + ' · 考试</h2>' +
      '<div class="rule">共 ' + qs.length + ' 题，满分 100，' + (c.exam.pass || 90) + ' 分及格。多选题全部选对才得分。' +
      (p.tries ? '这是第 ' + (p.tries + 1) + ' 次考。' : '') + '</div><div id="res"></div><div id="qs">';
    qs.forEach(function (q, i) {
      var multi = q.type === "multi", k = plan.order[i];
      var opts = q.type === "judge" ? ["正确", "错误"] : q.options;
      h += '<div class="q" id="q' + i + '"><div class="qt"><b>' + (i + 1) + '.</b>' + esc(q.q) +
        '<span class="ty">' + TY[q.type] + ' · ' + q.score + ' 分</span></div>';
      plan.perm[k].forEach(function (j, d) {
        h += '<label data-o="' + j + '"><input type="' + (multi ? "checkbox" : "radio") + '" name="a' + k + '" value="' + j + '"><span>' +
          String.fromCharCode(65 + d) + '. ' + esc(opts[j]) + '</span></label>';
      });
      h += '</div>';
    });
    h += '</div><div class="submitbar"><button class="btn" id="sub">交卷</button><span id="left"></span></div></div>';
    $app.innerHTML = h; bindTop();
    function answers() {
      return qs.map(function (q, i) {
        return Array.prototype.map.call(document.querySelectorAll('input[name="a' + plan.order[i] + '"]:checked'), function (x) { return +x.value; });
      });
    }
    function upd() {
      var n = answers().filter(function (a) { return !a.length; }).length;
      el("left").textContent = n ? "还有 " + n + " 题没答" : "都答完了，可以交卷";
    }
    /* 答到一半刷新或误关页面：已选的答案留在本机，回来接着答 */
    (plan.ans || []).forEach(function (a, i) {
      (a || []).forEach(function (v) { var x = document.querySelector('input[name="a' + plan.order[i] + '"][value="' + v + '"]'); if (x) x.checked = true; });
    });
    $app.querySelector("#qs").addEventListener("change", function () { plan.ans = answers(); ls(dk, plan); upd(); }); upd();
    el("sub").onclick = function () {
      var A = answers(), miss = A.filter(function (a) { return !a.length; }).length;
      if (miss && !confirm("还有 " + miss + " 题没答，确定交卷？")) return;
      var score = 0, wrong = [], wrongRaw = [];
      qs.forEach(function (q, i) {
        var ok = A[i].slice().sort().join(",") === q.answer.slice().sort().join(",");
        if (ok) score += q.score; else { wrong.push(i + 1); wrongRaw.push(plan.order[i] + 1); }
      });
      var pass = score >= (c.exam.pass || 90);
      p.tries += 1; p.best = Math.max(p.best || 0, score); if (pass) p.passed = true; saveProg();
      try { localStorage.removeItem(dk); } catch (e) {}
      qs.forEach(function (q, i) {
        var e = el("q" + i), ok = wrong.indexOf(i + 1) < 0;
        e.classList.add(ok ? "right" : "wrong");
        e.querySelectorAll("input").forEach(function (x) { x.disabled = true; });
        if (pass) e.querySelectorAll("label").forEach(function (lb) {
          var j = +lb.getAttribute("data-o");
          if (q.answer.indexOf(j) >= 0) lb.classList.add("ans");
          else if (A[i].indexOf(j) >= 0) lb.classList.add("mis");
        });
      });
      document.querySelector(".submitbar").style.display = "none";
      var r = el("res");
      r.innerHTML = '<div class="result ' + (pass ? "ok" : "no") + '"><div class="sc">' + score + ' 分</div>' +
        '<p>' + (pass ? "通过了！下面标出了每题的正确答案。" : "没到 " + (c.exam.pass || 90) + " 分。标红的是答错的题：第 " + wrong.join("、") + " 题。回去重看相关内容，再考一次（下次题目顺序和选项会重新打乱）。") + '</p>' +
        '<div class="acts" id="acts"></div><p id="sent" style="font-size:13px"></p></div>';
      var acts = el("acts");
      acts.innerHTML = (pass ? '<button class="btn" id="bh">回课程首页</button>' :
        (c.chapters.length ? '<button class="btn ghost" id="bc">回去看课件</button>' : "") + '<button class="btn" id="br">再考一次</button>');
      if (el("bh")) el("bh").onclick = function () { go("/"); };
      if (el("bc")) el("bc").onclick = function () { go("/c/" + cid); };
      if (el("br")) el("br").onclick = function () { renderExam(cid); };
      window.scrollTo(0, 0);
      if (pass) confetti(document.body);
      report(c, score, pass, p.tries, wrongRaw);   // 记原卷题号，以后好统计哪道题错得多
    };
  }

  /* ---------- 成绩记录与上报 ---------- */
  function report(c, score, pass, tries, wrong) {
    var p = P(c.id);
    (p.hist = p.hist || []).push({ score: score, t: Date.now(), wrong: wrong });
    saveProg();
    var e = el("sent");
    if (allCoursesPassed()) sendSummary(e);
    else e.textContent = "成绩已自动记录。全部课程通过后，会自动汇总发给人事。";
  }
  function botPost(text) {
    var cfg = S.data.submit;
    if (!cfg || cfg.type !== "bot" || !cfg.url) return Promise.reject(new Error("no bot"));
    return fetch(cfg.url, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ msg_type: "text", content: { text: text } }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!(j && (j.code === 0 || j.StatusCode === 0))) throw new Error(JSON.stringify(j)); });
  }
  function fmt(t) {
    var d = new Date(t), z = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + ":" + z(d.getMinutes());
  }
  function sendSummary(e) {
    var cfg = S.data.submit, done = ls(pkey() + "_sent");
    if (done) { if (e) e.textContent = "全部通过，成绩已经发给人事。"; return; }
    if (S.sending) return;
    var cs = courses(), first = null, last = 0, cells = [], QN = 0, QO = 0, QT = 0;
    var lines = cs.map(function (c, i) {
      var p = P(c.id), h = p.hist || [], qs = quizStat(c.id);
      QN += qs.n; QO += qs.ok; QT += qs.to;
      h.forEach(function (x) { if (!first || x.t < first) first = x.t; if (x.t > last) last = x.t; });
      var passAt = h.filter(function (x) { return x.score >= ((c.exam && c.exam.pass) || 90); })[0];
      var sc = passAt ? passAt.score : p.best, n = p.tries || h.length;
      cells.push(sc + "分(" + n + "次)");
      return (i + 1) + ". " + c.title + "：" + sc + " 分（考了 " + n + " 次）" + (qs.n ? "，抽问答对 " + qs.ok + "/" + qs.n : "");
    });
    var text = "【新人培训完成】" + S.user.name + "（手机后四位 " + S.user.phone + "）\n" +
      "开始考试：" + (first ? fmt(first) : "—") + "，全部通过：" + fmt(last || Date.now()) + "\n" + lines.join("\n") +
      "\n随堂抽问（防走神）：共 " + QN + " 次，答对 " + QO + " 次，超时没答 " + QT + " 次" +
      "\n（分数为通过那次的成绩，90 分及格）" +
      // 最后一行给多维表格拆列用：#汇总|姓名|手机后四位|开始考试|全部通过|第1课…第8课|随堂抽问
      "\n#汇总|" + [S.user.name, S.user.phone, first ? fmt(first) : "", fmt(last || Date.now())].concat(cells).concat(["答对" + QO + "/" + QN + "超时" + QT]).join("|");
    if (!cfg || cfg.type !== "bot" || !cfg.url) { if (e) e.textContent = "全部通过！（测试版：还没接上人事的飞书，成绩只存在这台电脑上）"; return; }
    S.sending = true;
    function say(t, fail) {
      [e, el("fin")].forEach(function (x) { if (x) x.textContent = t; });
      var rs = el("resend"); if (rs) rs.style.display = fail ? "" : "none";
    }
    botPost(text)
      .then(function () { S.sending = false; ls(pkey() + "_sent", Date.now()); say("全部课程通过！成绩已经自动发给人事。"); })
      .catch(function () { S.sending = false; say("全部通过！成绩暂时没发出去，下次打开网页会自动重发；也可以截图这个页面发给人事。", true); });
  }

  /* 自动测试用：网址带 ?t=1 时才有 */
  if (/[?&]t=1/.test(location.search)) window.__dzt = {
    quiz: function () { if (PL) openQuiz(PL.cur, function () {}); },
    plan: function () { return PL && PL.plan; },
    show: function (i) { if (PL) show(i); },
    pl: function () { return PL; },
    ck: chunks,
    mk: function (i) { return eligible(PL.list[i].s) ? makeQuiz(PL.list[i].s, PL.c.id) : null; }
  };

  /* ---------- 启动 ---------- */
  if (!(window.crypto && crypto.subtle && window.fetch && window.TextDecoder && window.Promise)) {
    $app.innerHTML = '<div class="boot">这个浏览器打不开培训内容。请换 Chrome、Edge，或把 360 浏览器切到“极速模式”后再打开。</div>';
    return;
  }
  fetch("d/meta.json?t=" + Date.now()).then(function (r) { return r.json(); }).then(function (m) {
    S.meta = m;
    var u = ls("dz_user"), pass = ls("dz_pass");
    if (u && pass) {
      return tryLogin(pass).then(function () { S.user = u; loadProg(); route(); if (allCoursesPassed() && !ls(pkey() + "_sent")) sendSummary(null); }).catch(function () { renderLogin(); });
    }
    renderLogin();
  }).catch(function () {
    $app.innerHTML = '<div class="boot">打不开培训内容，请检查网络后刷新。</div>';
  });
})();
