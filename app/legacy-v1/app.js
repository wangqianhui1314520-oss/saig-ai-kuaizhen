/* AI 快诊 · 页面逻辑（问诊台：左边对话，右边报告实时成形） */
(function () {
  'use strict';
  var K = window.KZ, SAMPLES = window.KZ_SAMPLES || [];
  var $ = function (id) { return document.getElementById(id); };
  var esc = K.esc;
  var S = {session: null, mode: 'self', phase: 'idle', cur: -1, askedAt: 0, msgs: [], tick: null, replay: null, report: null,
    server: false, llm: false, model: '', fast: '', pdf: false, just: 0, draft: null, blobUrls: []};
  var IMP = {files: [], busy: false, t0: 0};
  var IMPORT_SAMPLES = [
    {label: '青澜物业 · Word 情况介绍', files: ['青澜物业（虚构）_公司情况介绍.docx']},
    {label: '巷口早点 · Excel + 聊天截图', files: ['巷口早点（虚构）_门店经营数据.xlsx', '巷口早点（虚构）_老板聊天截图.png']},
    {label: '恒固五金 · PDF 宣传册', files: ['恒固五金建材（虚构）_企业宣传册.pdf']}
  ];
  var CLIP_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l9.2-9.2a3.7 3.7 0 015.2 5.2l-9.2 9.2a1.8 1.8 0 01-2.6-2.6l8.5-8.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------- 工具 ---------- */
  function toast(t) { var x = $('toast'); x.textContent = t; x.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(function () { x.classList.remove('on'); }, 2800); }
  function fetchJSON(url, body, timeout) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, timeout || 90000) : null;
    return fetch(url, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body), signal: ctl && ctl.signal} : {signal: ctl && ctl.signal})
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); })
      .finally(function () { if (t) clearTimeout(t); });
  }
  function elapsed() { var s = S.session; if (!s || !s.startedAt) return 0; return ((s.endedAt || Date.now()) - s.startedAt) / 1000; }
  function ring(sec) {
    var r = 15, c = 2 * Math.PI * r, p = Math.min(1, sec / 1200);
    var arc = p > 0 ? '<circle cx="20" cy="20" r="' + r + '" fill="none" stroke="' + (p > 0.75 ? '#bf3b2b' : '#d97a14') + '" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 20 20)"/>' : '';
    return '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="' + r + '" fill="none" stroke="#ece8df" stroke-width="5"/>' + arc + '</svg>';
  }
  function sectionFor(qi) { return [1, 1, 3, 4, 2, 2, 2, 2, 4, 3][qi] || 0; }

  /* ---------- 状态栏 ---------- */
  function renderBar() {
    var s = S.session, sec = elapsed();
    $('whoName').textContent = s ? (s.name || '贵公司（未填名称）') : '新的问诊';
    $('whoSub').textContent = s ? (s.contact || (S.mode === 'phone' ? '顾问代问' : '企业自助')) + (s.startedAt ? '' : ' · 还没开始计时') : '还没开始计时';
    var h = '';
    for (var i = 0; i < 10; i++) {
      var t = s && K.turnOf(s, i), cls = '';
      if (t) cls = t.unknown ? 'u' : (t.src === 'import' ? 'i' : 'd'); else if (s && K.isSkipped(s, i)) cls = 's'; else if (S.phase === 'asking' && S.cur === i) cls = 'c';
      h += '<i class="' + cls + '" title="第 ' + (i + 1) + ' 问 · ' + K.QS[i].k + (cls === 's' ? '（已跳过）' : cls === 'u' ? '（不清楚）' : cls === 'i' ? '（摘自资料）' : '') + '"></i>';
    }
    $('dots').innerHTML = h;
    var asked = s ? K.asked(s) : 0, imp = s ? importedOf(s) : 0;
    $('qn').textContent = !s ? '最多 10 问' : (S.phase === 'asking' ? '第 ' + (asked + 1) + ' 问 · 最多 10 问' : (S.phase === 'done' || S.phase === 'generating' ? (imp ? '资料 ' + imp + ' 题 · 追问 ' + (asked - imp) + ' 题' : '共问 ' + asked + ' 题') : '已问 ' + asked + ' 题'));
    var tm = $('timer');
    tm.className = 'timer' + (sec > 900 ? ' warn' : '');
    tm.innerHTML = ring(sec) + '<div><b class="num">' + K.mmss(sec) + '</b><small>' + (S.phase === 'done' ? '报告已生成' : '已用 / 20:00 内出报告') + '</small></div>';
    var g = S.draft ? S.draft.guard : {hits: []};
    $('guardBadge').textContent = '红线自检 · ' + g.hits.length + ' 处收益承诺';
  }

  /* ---------- 对话 ---------- */
  function renderMsgs() {
    var h = '';
    if (S.phase === 'idle') {
      h += '<div class="welcome"><h2>20 分钟，弄清楚公司怎么用 AI</h2><p>我会问 10 个以内的问题，一次一个。问完给您一份报告：现状、3 个可以先做的智能体、工期和价格区间，可以下载 PDF 和 Word。报告不写任何收益数字。</p>' +
        '<div class="row"><input id="coName" maxlength="30" placeholder="企业名称（可不填）" aria-label="企业名称"><button class="btn amb" data-act="start">开始问诊</button></div>' +
        '<div class="improw"><button class="btn imp" data-act="importPick">' + CLIP_SVG + '一键导入企业资料</button><small>Word、PDF、Excel、PPT、图片截图、网页、文本、压缩包都行，也可以直接拖进来 · <button class="lnk" data-act="importOpen">粘贴文字或链接</button></small></div>' +
        '<div class="samples">样例资料 · 一键导入：' + IMPORT_SAMPLES.map(function (sp, i) { return '<button data-act="impSample" data-v="' + i + '">' + esc(sp.label) + '</button>'; }).join('') + '</div>' +
        '<div class="samples">评委体验 · 用虚构企业自动作答（约 1 分钟）：' + SAMPLES.map(function (sp, i) { return '<button data-act="sample" data-v="' + i + '">' + esc(sp.name.replace('（虚构）', '')) + '</button>'; }).join('') + '</div></div>';
    }
    S.msgs.forEach(function (m) {
      if (m.role === 'me' && m.imp) {
        h += '<div class="msg me imp"><div class="av">资</div><div class="bub"><span class="qtag">摘自资料 · 第 ' + (m.q + 1) + ' 问「' + K.QS[m.q].k + '」' + (m.src ? ' · ' + esc(K.clip(m.src, 26)) : '') + '</span>' + esc(m.text) + '</div></div>';
        var ti = m.turn;
        if (ti) {
          var aiChips = ti.ai && ti.ai.length;
          h += '<div class="noted"><em>' + (aiChips ? 'AI 已理解' : '已记下') + '</em>' + (aiChips ? ti.ai.map(function (x) { return '<span class="ai">' + esc(x) + '</span>'; }) : (ti.noted || []).map(function (x) { return '<span>' + esc(x) + '</span>'; })).join('') + '</div>';
        }
        return;
      }
      if (m.role === 'agent') {
        h += '<div class="msg"><div class="av">快诊</div><div class="bub">' + (m.q != null ? '<span class="qtag">第 ' + (m.n || '') + ' 问 · ' + K.QS[m.q].k + '</span>' : '') + esc(m.text) + (m.hint ? '<span class="hint">追问提示：' + esc(m.hint) + '</span>' : '') + (m.btn ? '<div style="margin-top:8px"><button class="btn sm pri" data-act="' + m.btn[0] + '">' + m.btn[1] + '</button></div>' : '') + '</div></div>';
      } else if (m.role === 'me') {
        h += '<div class="msg me"><div class="av">企</div><div class="bub">' + esc(m.text) + '</div></div>';
        var t = m.turn;
        if (t) {
          var useAI = t.ai && t.ai.length;
          var chips = useAI ? t.ai.map(function (x) { return '<span class="ai" title="大模型理解：' + esc(t.aiModel || '') + '">' + esc(x) + '</span>'; }).join('')
            : (t.noted || []).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
          h += '<div class="noted"><em>' + (useAI ? 'AI 已理解' : '已记下') + '</em>' + chips + '</div>';
        }
      } else if (m.role === 'sys') {
        h += '<div class="msg sys"><div class="av" style="background:#c9c3b4">↷</div><div class="bub">' + esc(m.text) + '</div></div>';
      }
    });
    if (S.phase === 'thinking') h += '<div class="msg"><div class="av">快诊</div><div class="bub"><span class="typing"><i></i><i></i><i></i></span> 正在整理您的回答…</div></div>';
    var box = $('msgs'), stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.innerHTML = h;
    if (stick || S.phase !== 'idle') box.scrollTop = box.scrollHeight;
  }
  function renderComposer() {
    var c = $('composer'), h = '';
    if (S.phase === 'asking' || S.phase === 'thinking') {
      var q = K.QS[S.cur] || K.QS[0], dis = S.phase === 'thinking' || !!S.replay ? ' disabled' : '';
      h += '<div class="opts">' + q.chips.map(function (x) { return '<button class="opt main" data-act="chip"' + dis + '>' + esc(x) + '</button>'; }).join('') + '<button class="opt" data-act="unknown"' + dis + '>不清楚，先跳过</button></div>';
      h += '<div class="inrow"><textarea id="ans" rows="2" placeholder="' + esc(q.ph) + '"' + dis + '></textarea><button class="btn pri" data-act="send"' + dis + '>发送</button></div>';
      h += '<div class="tools"><button class="btn sm ghost" data-act="early"' + (K.asked(S.session) < 3 ? ' disabled' : '') + '>先出报告</button><span class="small muted">回车发送，Shift + 回车换行' + (S.replay ? ' · 正在自动作答' : '') + '</span></div>';
    } else if (S.phase === 'generating') h = '<p class="small muted">正在生成报告……</p>';
    else if (S.phase === 'done') h = '<div class="row"><button class="btn pri" data-act="view">查看报告</button><button class="btn" data-act="new">开始新的问诊</button></div>';
    else h = '<p class="small muted">填好企业名称（可不填），点“开始问诊”。</p>';
    var keep = $('ans') ? $('ans').value : '';
    c.innerHTML = h;
    if ($('ans') && keep && S.phase === 'asking') $('ans').value = keep;
  }

  /* ---------- 右侧报告草稿 ---------- */
  function secBox(id, title, state, body) {
    var cls = state === 2 ? 'ok' : (state === 1 ? 'go' : 'w'), txt = state === 2 ? '已完成' : (state === 1 ? '补充中' : '待问');
    return '<div class="sec' + (S.just === id ? ' just' : '') + '"><div class="sech">' + title + '<span class="st ' + cls + '">' + txt + '</span></div>' + body + '</div>';
  }
  function renderLive() {
    var s = S.session, live = $('live');
    if (!s || !s.turns.length) {
      S.draft = s ? K.buildModel(s) : null;
      live.innerHTML = '<h3 class="t">报告草稿 · 实时成形</h3><div class="sec"><p class="small muted">开始问诊后，这里会随每个回答长出：企业画像、现状与就绪度、3 个智能体建议、工期与价格区间。</p><div class="skel" style="width:80%"></div><div class="skel" style="width:62%"></div><div class="skel" style="width:70%"></div></div>';
      return;
    }
    var m = K.buildModel(s); S.draft = m;
    var done = function (i) { return !!K.turnOf(s, i) || K.isSkipped(s, i); };
    var h = '<h3 class="t">报告草稿 · 实时成形</h3>';
    var prof = '<dl class="kv">' + m.profile.filter(function (p) { return p[2] >= 0; }).map(function (p) { return '<dt>' + p[0] + '</dt><dd' + (p[3] ? ' class="wait">' + (done(p[2]) ? '待补' : '待问第 ' + (p[2] + 1) + ' 问') : '>' + esc(K.clip(p[1], 60))) + '</dd>'; }).join('') + '</dl>';
    h += secBox(1, '① 企业画像', done(8) ? 2 : 1, prof);
    var rd = '<div class="rd">' + m.ready.map(function (r) { var k = done(r[3]); return '<span>' + r[0] + '</span><div class="bar"><i style="width:' + (k ? r[1] * 20 : 0) + '%"></i></div><span class="num">' + (k ? r[1] : '–') + '</span>'; }).join('') + '</div>';
    if (done(6)) rd += '<p class="small" style="margin-top:8px">AI 应用阶段：<b>' + m.stage[0] + '</b>　就绪度 <b>' + m.avg + '</b> / 5</p>';
    h += secBox(2, '② 现状与就绪度', done(8) ? 2 : 1, rd);
    var ag = '';
    if (!done(2) && !s.slots.pains.length) ag = '<p class="small muted">听完“最头疼的事”（第 3 问）后给出候选。</p><div class="skel" style="width:80%"></div><div class="skel" style="width:60%"></div>';
    else m.agents.forEach(function (a, i) {
      var c = K.calcA(a);
      ag += '<div class="am"><h4>' + (i + 1) + '. ' + esc(a.n) + ' <span class="tag a">' + a.tag + '</span>' + (done(4) ? '<span class="tag">' + a.lvl + '</span>' : '') + '</h4>' +
        '<p>' + (a.q ? '因为您说：“' + esc(K.clip(a.q, 40)) + '”' : '按行业常见情况补充') + '</p>' + (done(4) ? '<p>接入：' + esc(a.connect) + '</p>' : '') +
        (done(3) ? '<p class="price">实施 ' + K.wan(c.impl) + ' · 工期 ' + K.wk(c.weeks) + '</p>' : '<p class="small wait">量（第 4 问）答完后算价格</p>') + '</div>';
    });
    h += secBox(3, '③ 三个智能体建议', done(9) ? 2 : (done(2) ? 1 : 0), ag);
    var pr = '';
    if (!done(3)) pr = '<p class="small muted">需要“量”（第 4 问）和“预算”（第 9 问）。</p>';
    else {
      pr = '<p class="small">三个合计 ' + m.all.pd[0] + '–' + m.all.pd[1] + ' 人天，实施 <b>' + K.wan(m.all.impl) + '</b>；含首年运行 <b>' + K.wan(m.all.total) + '</b>。</p>';
      if (done(8)) pr += '<p class="small" style="margin-top:4px">' + esc(m.phaseNote) + '</p>';
      pr += '<p class="small muted" style="margin-top:4px">依据：武汉软件开发基准 ' + K.R.devDay + ' 元/人天 × 人天 + 服务器 + 模型调用 + 运维</p>';
    }
    h += secBox(4, '④ 工期与价格区间', done(8) ? 2 : (done(3) ? 1 : 0), pr);
    h += secBox(5, '⑤ 红线自检', 2, '<p class="small">逐句扫描草稿 ' + m.guard.n + ' 句，命中 <b>' + m.guard.hits.length + '</b> 处。同一句里同时出现“提升、节省、回本”等词和数字就拦截。</p>');
    live.innerHTML = h;
  }
  function renderAll() { renderLive(); renderBar(); renderMsgs(); renderComposer(); }

  /* ---------- 流程 ---------- */
  function importedOf(s) { return s.turns.filter(function (t) { return t.src === 'import'; }).length; }
  function start(name, contact, opt) {
    opt = opt || {};
    S.session = K.newSession({name: (name || '').trim(), contact: contact || '', mode: S.mode});
    S.session.startedAt = opt.t0 || Date.now();
    S.msgs = []; S.report = null; S.phase = 'asking'; S.just = 0;
    clearInterval(S.tick);
    S.tick = setInterval(function () {
      renderBar();
      if (S.phase === 'asking' && elapsed() >= 18 * 60) finish('已经 18 分钟，先出报告，没问到的写“待补”');
    }, 1000);
    if (!opt.noAsk) ask();
  }
  function ask() {
    var s = S.session, qi = K.nextQ(s);
    if (qi < 0 || K.asked(s) >= 10) return finish();
    S.cur = qi; S.askedAt = Date.now(); S.phase = 'asking';
    var q = K.QS[qi];
    S.msgs.push({role: 'agent', q: qi, n: K.asked(s) + 1, text: S.mode === 'phone' ? '照着问：' + q.phone : q.self, hint: S.mode === 'phone' ? q.hint : ''});
    renderAll();
    if (S.replay) S.replay.next(qi);
    else setTimeout(function () { var a = $('ans'); if (a) a.focus(); }, 30);
  }
  function submit(text, unknown) {
    if (S.phase !== 'asking') return;
    text = String(text || '').trim();
    if (!text && !unknown) { toast('先输入回答，或者点“不清楚，先跳过”'); return; }
    var qi = S.cur, r = K.applyAnswer(S.session, qi, unknown ? '' : text, {at: Date.now(), unknown: !!unknown, askedAt: S.askedAt});
    S.msgs.push({role: 'me', text: unknown ? '不清楚' : text, turn: r.turn});
    if (!unknown && K.expectClauses(text).length) {
      S.msgs.push({role: 'agent', text: '先说明一点：您提到的效果目标，我记作您的期望。报告不会承诺任何收益数字，只会写清试点期间要测量哪些指标，效果以实际记录为准。'});
    }
    pushSkips(r.skippedNow);
    S.just = sectionFor(qi); S.phase = 'thinking';
    renderAll();
    var moved = false;
    var go = function () { if (moved) return; moved = true; if (S.phase === 'thinking') ask(); };
    if (S.llm && !unknown && text.length >= 2) {
      fetchJSON('/api/understand', {q: qi, question: K.QS[qi].self, answer: text}, 14000).then(function (j) {
        if (!j || !j.ok || !j.patch) return;
        K.mergePatch(S.session, j.patch);
        r.turn.ai = (Array.isArray(j.patch.noted) ? j.patch.noted : []).map(String).filter(function (x) { return x.length <= 18 && !K.guardScan(x).hits.length && (r.turn.noted || []).indexOf(x) < 0; }).slice(0, 3);
        r.turn.aiModel = j.model;
        if (S.phase === 'thinking') pushSkips(K.autoSkip(S.session));
        renderAll();
      }).catch(function () {}).then(function () { setTimeout(go, 150); });
      setTimeout(go, 3000);
    } else setTimeout(go, 450);
  }
  function pushSkips(list) {
    (list || []).forEach(function (x) { S.msgs.push({role: 'sys', text: '第 ' + (x.q + 1) + ' 问「' + K.QS[x.q].k + '」不用再问：' + x.why + '。'}); });
  }

  /* ---------- 生成报告 ---------- */
  var STEPS = ['整理回答', '诊断现状与就绪度', '匹配 3 个智能体', '润色措辞', '计算工期与价格', '红线自检', '生成 PDF 和 Word'];
  function overlay(on, note) {
    $('ov').hidden = !on;
    if (!on) { clearInterval(overlay.t); return; }
    $('ovNote').textContent = note || '';
    var i = 0, steps = STEPS.map(function (s) { return s === '润色措辞' ? (S.llm ? '大模型润色措辞（' + S.model + '，最多约 45 秒）' : '套用模板写作') : s; });
    var draw = function () { $('ovList').innerHTML = steps.map(function (s, j) { return '<li class="' + (j < i ? 'ok' : j === i ? 'go' : '') + '"><b>' + (j < i ? '✓' : j === i ? '…' : '·') + '</b>' + esc(s) + '</li>'; }).join(''); };
    draw();
    clearInterval(overlay.t);
    overlay.t = setInterval(function () { if (i < steps.length - 1 && (i !== 3 || !S.llm || Math.random() < 0.12)) { i++; draw(); } }, 650);
    overlay.finish = function () { i = steps.length; draw(); };
  }
  function finish(reason) {
    if (S.phase === 'generating' || S.phase === 'done' || !S.session) return;
    S.phase = 'generating'; S.cur = -1; S.replay = null;
    S.msgs.push({role: 'agent', text: (reason || '问完了') + '，已用 ' + K.mmss(elapsed()) + '。现在生成报告。'});
    renderAll();
    overlay(true, '大模型只润色措辞；如果它慢或出错，会自动改用规则版本，不影响出报告。');
    var t0 = Date.now();
    var local = function (why) {
      S.session.endedAt = Date.now();
      var m = K.buildModel(S.session);
      showReport({html: m.html, guard: m.guard, asked: m.asked, secs: m.secs, llm: {used: false}, files: null, local: true, name: m.name}, why);
    };
    if (!S.server) return setTimeout(function () { local('本机模式'); }, 600);
    fetchJSON('/api/report', {session: S.session}, 120000).then(function (r) {
      S.session.endedAt = S.session.startedAt + r.secs * 1000;
      showReport(r);
    }).catch(function (e) { toast('服务端生成失败（' + e.message + '），改用本机生成'); local(); });
    void t0;
  }
  function showReport(r, note) {
    if (overlay.finish) overlay.finish();
    setTimeout(function () { overlay(false); }, 350);
    S.report = r; S.phase = 'done';
    $('paper').innerHTML = r.html;
    var pdf = $('dlPdf'), doc = $('dlDoc'), open = $('openHtml');
    S.blobUrls.forEach(function (u) { URL.revokeObjectURL(u); }); S.blobUrls = [];
    if (r.files) {
      if (r.files.pdf) { pdf.href = r.files.pdf; pdf.removeAttribute('aria-disabled'); pdf.textContent = '下载 PDF'; }
      else { pdf.href = '#'; pdf.setAttribute('aria-disabled', 'true'); pdf.textContent = 'PDF 不可用（未找到浏览器）'; }
      doc.href = r.files.doc; open.href = r.files.html + '?view=1';
    } else {
      var wordHtml = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"></head><body>' + r.html + '</body></html>';
      var u1 = URL.createObjectURL(new Blob(['﻿', wordHtml], {type: 'application/msword'}));
      var u2 = URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="' + location.origin + '/report.css"><article class="paper">' + r.html + '</article>'], {type: 'text/html'}));
      S.blobUrls.push(u1, u2);
      doc.href = u1; doc.setAttribute('download', (r.name || '企业') + '_AI快诊报告.doc'); open.href = u2;
      pdf.href = '#'; pdf.removeAttribute('aria-disabled'); pdf.textContent = '打印成 PDF'; pdf.dataset.print = '1';
    }
    var impN = S.session ? importedOf(S.session) : 0;
    $('rmeta').textContent = '问诊用时 ' + K.mmss(r.secs) + ' · ' + (impN ? '资料覆盖 ' + impN + ' 题 · 追问 ' + (r.asked - impN) + ' 题' : '共问 ' + r.asked + ' 题') + ' · ' + (r.llm && r.llm.used ? '大模型润色：' + r.llm.model : '规则引擎生成' + (r.llm && r.llm.error ? '（' + r.llm.error + '）' : '')) + ' · 红线自检 ' + r.guard.n + ' 句，命中 ' + r.guard.hits.length + ' 处' + (note ? ' · ' + note : '');
    S.msgs.push({role: 'agent', text: '报告已生成，问诊用时 ' + K.mmss(r.secs) + '。可以下载 PDF 或 Word。', btn: ['view', '查看报告']});
    clearInterval(S.tick);
    renderAll();
    view(true);
    toast('报告已生成 · 用时 ' + K.mmss(r.secs));
  }
  function view(on) { $('reportView').hidden = !on; $('stage').hidden = !!on; window.scrollTo(0, 0); }
  function reset() {
    clearInterval(S.tick); S.session = null; S.msgs = []; S.phase = 'idle'; S.cur = -1; S.replay = null; S.report = null; S.draft = null; S.just = 0;
    view(false); renderAll();
  }

  /* ---------- 一键导入企业资料 ---------- */
  function fmtSize(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function openImport() {
    if (S.phase !== 'idle' && !IMP.busy) reset();
    $('impBox').hidden = false; $('impForm').hidden = false; $('impProg').hidden = true;
    $('impSamples').innerHTML = '没有资料？试试样例：' + IMPORT_SAMPLES.map(function (sp, i) { return '<button class="lnk2" data-act="impSample" data-v="' + i + '">' + esc(sp.label) + '</button>'; }).join('、');
    renderImp();
  }
  function closeImport() {
    if ($('impBox').hidden) return;
    if (IMP.busy) { IMP.token = (IMP.token || 0) + 1; IMP.busy = false; impSteps(false); toast('已取消导入'); }   // 正在读取时取消：丢弃稍后返回的结果
    $('impBox').hidden = true; IMP.files = []; $('impText').value = ''; $('impUrl').value = ''; renderImp();
  }
  function addFiles(list) {
    var n = 0;
    Array.prototype.forEach.call(list || [], function (f) {
      if (IMP.files.length >= 20) return;
      if (f.size > 25 * 1048576) { toast('“' + f.name + '”超过 25 MB，先跳过'); return; }
      if (!f.name || /^image\.(png|jpe?g|gif)$/i.test(f.name)) f = new File([f], '粘贴的截图' + (IMP.files.length + 1) + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')), {type: f.type});
      IMP.files.push(f); n++;
    });
    renderImp();
    return n;
  }
  function renderImp() {
    $('impList').innerHTML = IMP.files.map(function (f, i) { return '<li><span>' + esc(f.name) + '</span><small>' + fmtSize(f.size) + '</small><button data-act="impDel" data-v="' + i + '" aria-label="移除" title="移除">×</button></li>'; }).join('');
    $('impGo').disabled = IMP.busy;
    $('impGo').textContent = IMP.busy ? '正在读取…' : '导入并开始诊断';
  }
  function readB64(f) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = function () { rej(new Error('读不了“' + f.name + '”')); }; r.readAsDataURL(f); }); }
  function impSteps(on) {
    var box = $('impProg');
    clearInterval(impSteps.t);
    if (!on) return;
    var imgs = IMP.files.filter(function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|gif|bmp|webp|heic)$/i.test(f.name); }).length;
    var pdfs = IMP.files.filter(function (f) { return /\.pdf$/i.test(f.name); }).length;
    var n = IMP.files.length + ($('impText').value.trim() ? 1 : 0) + ($('impUrl').value.trim() ? 1 : 0);
    var steps = ['读取 ' + n + ' 份资料' + (pdfs ? '（含 PDF）' : '')];
    if (imgs) steps.push('识别 ' + imgs + ' 张图片里的文字（本机 OCR）');
    if ($('impUrl').value.trim()) steps.push('打开网页链接');
    steps.push(S.llm ? '大模型按 10 个问诊问题整理（约 10–30 秒）' : '按关键词整理到 10 个问题');
    steps.push('开始诊断：只追问资料里没有的');
    var i = 0;
    var draw = function () { box.innerHTML = '<ul>' + steps.map(function (s, j) { return '<li class="' + (j < i ? 'ok' : j === i ? 'go' : '') + '"><b>' + (j < i ? '✓' : j === i ? '…' : '·') + '</b>' + esc(s) + '</li>'; }).join('') + '</ul><p class="small muted" id="impSec">已用 0 秒</p>'; };
    draw(); box.hidden = false; $('impForm').hidden = true;
    var t0 = Date.now();
    impSteps.t = setInterval(function () { if (i < steps.length - 2 && Date.now() - t0 > (i + 1) * 1500) { i++; draw(); } var e = $('impSec'); if (e) e.textContent = '已用 ' + Math.round((Date.now() - t0) / 1000) + ' 秒'; }, 500);
  }
  function impError(r) {
    impSteps(false);
    var docs = (r && r.docs) || [];
    $('impProg').innerHTML = '<p class="imperr">' + esc((r && r.error) || '导入失败') + '</p>' + (docs.length ? '<ul class="impres">' + docs.map(function (d) { return '<li class="' + (d.ok ? 'ok' : '') + '"><b>' + (d.ok ? '✓' : '×') + '</b>' + esc(K.clip(d.name, 36)) + ' · ' + esc(d.kind) + (d.ok ? ' · ' + d.chars + ' 字' : '') + (d.note ? '（' + esc(d.note) + '）' : '') + '</li>'; }).join('') + '</ul>' : '') + '<p class="small muted">可以换一份资料，或者把文字直接粘贴进来。</p>';
    $('impForm').hidden = false;
    IMP.busy = false; renderImp();
  }
  function doImport() {
    if (IMP.busy) return;
    var text = $('impText').value.trim(), url = $('impUrl').value.trim();
    if (!IMP.files.length && !text && !url) { toast('先放入文件、粘贴文字或填链接'); return; }
    if (S.phase !== 'idle') reset();
    IMP.busy = true; IMP.t0 = Date.now(); renderImp();
    if (!S.server) {   // 本机模式：只能整理粘贴的文字
      if (!text) { impError({error: '本机模式读不了文件，请把文字粘贴进来，或用启动器打开'}); return; }
      var rr = K.routeText(text);
      return finishImport({ok: true, name: rr.name, answers: rr.answers.map(function (t) { return t ? {text: t, src: '粘贴的文字'} : null; }), docs: [{name: '粘贴的文字', kind: '文字', chars: text.length, ok: true}], llm: {used: false}});
    }
    impSteps(true);
    var tok = IMP.token = (IMP.token || 0) + 1;
    Promise.all(IMP.files.map(function (f) { return readB64(f).then(function (d) { return {name: f.name, data: d}; }); }))
      .then(function (files) { if (tok !== IMP.token) throw 0; return fetchJSON('/api/import', {files: files, text: text, url: url}, 150000); })
      .then(function (r) { if (tok !== IMP.token) return; if (!r || !r.ok) return impError(r); finishImport(r); })
      .catch(function (e) { if (tok === IMP.token && e !== 0) impError({error: '导入失败：' + (e && e.message || e)}); });
  }
  function finishImport(r) {
    impSteps(false);
    IMP.busy = false; IMP.files = []; $('impText').value = ''; $('impUrl').value = ''; renderImp();
    $('impBox').hidden = true;
    var typed = $('coName') ? $('coName').value.trim() : '';
    start(typed || r.name || '', '', {noAsk: true, t0: IMP.t0});
    var s = S.session, ok = (r.docs || []).filter(function (d) { return d.ok; }), bad = (r.docs || []).filter(function (d) { return !d.ok; });
    var intro = '我先读了您的资料：' + ok.map(function (d) { return '「' + K.clip(d.name, 28) + '」（' + d.kind + '，' + d.chars + ' 字' + (/识别/.test(d.note || '') ? '，' + d.note.replace(/^.*图片文字识别：/, '') : '') + '）'; }).join('、') + '。';
    if (bad.length) intro += '没读出来：' + bad.map(function (d) { return '「' + K.clip(d.name, 22) + '」' + (d.note || ''); }).join('；') + '。';
    intro += (r.llm && r.llm.used ? '已由大模型（' + r.llm.model + '）按问诊问题整理' : '已按关键词整理') + '，每条都注明了出处，有不对的地方可以在后面补充。';
    S.msgs.push({role: 'agent', text: intro});
    var now = Date.now(), n = 0, expect = false;
    (r.answers || []).forEach(function (a, qi) {
      if (!a || !a.text || qi > 9 || K.turnOf(s, qi)) return;
      s.skipped = s.skipped.filter(function (x) { return x.q !== qi; });
      var rr = K.applyAnswer(s, qi, a.text, {at: now, askedAt: now, src: 'import', srcName: a.src || ''});
      S.msgs.push({role: 'me', imp: true, q: qi, src: a.src || '', text: a.text, turn: rr.turn});
      if (K.expectClauses(a.text).length) expect = true;
      n++;
    });
    s.skipped = s.skipped.filter(function (x) { return !K.turnOf(s, x.q); });
    K.autoSkip(s);
    if (expect) S.msgs.push({role: 'agent', text: '资料里提到的效果数字，我记作企业的期望。报告不承诺任何收益数字，只写试点期间要测量的指标。'});
    pushSkips(s.skipped);
    var left = 0; for (var i = 0; i < K.QS.length; i++) if (!K.turnOf(s, i) && !K.isSkipped(s, i)) left++;
    S.msgs.push({role: 'agent', text: n ? '资料里已经回答了 ' + n + ' 个问题' + (s.skipped.length ? '，另有 ' + s.skipped.length + ' 个可以跳过' : '') + (left ? '。还差 ' + left + ' 个，我快速问一下。' : '。信息已经够了，直接生成报告。') : '资料里没有找到能直接用的信息，我们按问题来，一共不超过 10 个。'});
    // 导入的回答已经是整理好的文字，规则引擎直接抽取；不再逐题调用大模型，免得和报告润色抢网关额度
    renderAll();
    if (left) ask(); else finish('资料已经覆盖全部问题');
  }
  function sampleImport(i) {
    var sp = IMPORT_SAMPLES[i]; if (!sp || IMP.busy) return;
    if (!S.server) { toast('样例资料需要用启动器打开（本机服务）'); return; }
    openImport(); IMP.files = []; renderImp();
    Promise.all(sp.files.map(function (fn) {
      return fetch('/import-samples/' + encodeURIComponent(fn)).then(function (r) { if (!r.ok) throw new Error(fn); return r.blob(); }).then(function (b) { return new File([b], fn, {type: b.type}); });
    })).then(function (files) { IMP.files = files; renderImp(); doImport(); }).catch(function (e) { toast('样例资料读取失败：' + e.message); });
  }

  /* ---------- 评委体验：虚构企业自动作答 ---------- */
  function startSample(i) {
    var sp = SAMPLES[i]; if (!sp) return;
    reset();
    S.replay = {sp: sp, next: function (qi) {
      var text = sp.answers[qi], a = $('ans'), k = 0;
      if (!a) return;
      var step = function () {
        if (!S.replay || S.phase !== 'asking' || S.cur !== qi) return;
        k = Math.min(text.length, k + 4); a.value = text.slice(0, k);
        if (k < text.length) setTimeout(step, 28); else setTimeout(function () { if (S.replay && S.cur === qi) submit(text); }, 380);
      };
      setTimeout(step, 450);
    }};
    start(sp.name, sp.contact);
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    var act = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    if (act === 'start') start($('coName') ? $('coName').value : '');
    else if (act === 'sample') startSample(+v);
    else if (act === 'send') { var a = $('ans'); submit(a ? a.value : ''); }
    else if (act === 'chip') { var a2 = $('ans'); submit((a2 && a2.value.trim() ? a2.value.trim() + '；' : '') + b.textContent); }
    else if (act === 'unknown') submit('', true);
    else if (act === 'early') finish('您选择先出报告，没问到的写“待补”');
    else if (act === 'mode') { S.mode = v; if (S.session) S.session.mode = v; document.querySelectorAll('[data-act="mode"]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-v') === v); }); renderAll(); toast(v === 'phone' ? '顾问代问：问题换成口语问法，并给出追问提示' : '企业自助：企业自己打字回答'); }
    else if (act === 'view') view(true);
    else if (act === 'back') view(false);
    else if (act === 'new') reset();
    else if (act === 'print') window.print();
    else if (act === 'help') $('helpBox').hidden = false;
    else if (act === 'closeHelp') $('helpBox').hidden = true;
    else if (act === 'importPick' || act === 'impPick') { if (IMP.busy) return; IMP.auto = act === 'importPick'; $('impFile').click(); }
    else if (act === 'importOpen') openImport();
    else if (act === 'impSample') sampleImport(+v);
    else if (act === 'impDel') { IMP.files.splice(+v, 1); renderImp(); }
    else if (act === 'closeImp') closeImport();
    else if (act === 'doImport') doImport();
  });
  $('impFile').addEventListener('change', function () {
    var n = addFiles(this.files); this.value = '';
    if (!n) return;
    if (IMP.auto) { IMP.auto = false; openImport(); doImport(); }   // 首页按钮：选完文件直接开始
    else if ($('impBox').hidden) openImport();
  });
  /* 拖进来：在首页直接开始导入；导入框打开时先放进列表 */
  function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  document.addEventListener('dragover', function (e) { if (!hasFiles(e)) return; e.preventDefault(); if (S.phase === 'idle' || !$('impBox').hidden) document.body.classList.add('dragging'); });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget || e.relatedTarget === document.documentElement) document.body.classList.remove('dragging'); });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault(); document.body.classList.remove('dragging');
    if (IMP.busy) return;
    var open = !$('impBox').hidden;
    if (!open && S.phase !== 'idle') { toast('问诊进行中。要导入资料，先点“开始新的问诊”'); return; }
    if (!addFiles(e.dataTransfer.files)) return;
    if (open) renderImp(); else { openImport(); doImport(); }
  });
  /* 粘贴：截图、文件直接导入；首页粘贴大段文字时打开导入框 */
  document.addEventListener('paste', function (e) {
    if (IMP.busy || !e.clipboardData) return;
    var open = !$('impBox').hidden, files = e.clipboardData.files;
    if (files && files.length && (open || S.phase === 'idle')) {
      e.preventDefault();
      if (addFiles(files) && !open) { openImport(); doImport(); }
      return;
    }
    var tag = ((e.target || {}).tagName || '').toUpperCase();
    if (!open && S.phase === 'idle' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      var t = e.clipboardData.getData('text');
      if (t && t.trim().length > 20) { e.preventDefault(); openImport(); $('impText').value = t.trim(); }
    }
  });
  $('dlPdf').addEventListener('click', function (e) { if (this.dataset.print === '1') { e.preventDefault(); window.print(); } });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'ans' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(e.target.value); }
    if (e.target && e.target.id === 'coName' && e.key === 'Enter') start(e.target.value);
    if (e.key === 'Escape') { $('helpBox').hidden = true; closeImport(); }
  });

  /* ---------- 启动 ---------- */
  function setChip() {
    var c = $('modelChip');
    if (!S.server) { c.textContent = '本机模式 · 规则引擎'; c.className = 'chip rule'; return; }
    if (S.llm) { c.textContent = '大模型：' + S.polish + (S.backup && S.backup !== S.polish ? ' · 备用 ' + S.backup : ''); c.className = 'chip ok'; c.title = '逐题理解：' + S.fast + '；报告润色：' + S.polish + '（失败时换 ' + S.backup + '，再失败用规则引擎）。分数、价格和结构由规则引擎决定。'; }
    else { c.textContent = '规则引擎（未配置大模型）'; c.className = 'chip rule'; }
  }
  fetchJSON('/api/status', null, 8000).then(function (j) {
    S.server = true; S.llm = !!(j.llm && j.llm.enabled); S.model = j.llm && j.llm.polish || ''; S.polish = S.model; S.backup = j.llm && j.llm.model || ''; S.fast = j.llm && j.llm.fast || ''; S.pdf = !!j.pdf; setChip();
  }).catch(function () { S.server = false; setChip(); });
  var hm = /#(sample|demo)(\d)?/.exec(location.hash);
  renderAll();
  if (hm) setTimeout(function () { startSample(+(hm[2] || 0)); }, 600);
})();
