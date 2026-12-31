'use strict';

/**
 * 星匣工具箱 · 下载中心 + 本地工具
 */
(function () {
  const SB = window.SB;
  const { $, $$, esc } = SB;
  const api = SB.api;
  const core = SB.core;

  let downloadsBound = false;
  let toolsBound = false;

  function state() { return SB.state; }

  // ---------------------------------------------------------------- 下载中心

  function statusLabel(t) {
    return SB.statusBadge(t.status);
  }

  function renderDownloads() {
    const section = $('.view[data-view="downloads"]');
    if (!section) return;
    bindDownloads();
    const st = state();
    const tasks = (st.downloads || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const active = tasks.filter((t) => t.status === 'downloading' || t.status === 'pending' || t.status === 'paused');
    const done = tasks.filter((t) => t.status === 'completed');
    const dir = st.settings.effectiveDownloadDir || (st.info && st.info.downloadDir) || '';
    const totalReceived = tasks.reduce((sum, t) => sum + (Number(t.received) || 0), 0);
    section.innerHTML = `
      <div class="dl-head-card">
        <div>
          <div class="dl-head-title">统一下载管理</div>
          <div class="dl-head-desc">插件通过 ctx.download() 与账号页面发起的下载都会保存到下载目录；支持暂停、继续、重试、取消、定位文件与清空记录。</div>
          <div class="dl-dir-row"><span class="dl-dir-label">保存目录</span><code class="dl-dir-path">${esc(dir || '默认下载目录')}</code></div>
        </div>
        <div class="dl-head-actions">
          <button class="btn ghost sm" data-dl-act="choose-dir">更改目录</button>
          <button class="btn ghost sm" data-dl-act="open-dir">打开目录</button>
          <button class="btn ghost sm" data-dl-act="refresh">刷新</button>
        </div>
      </div>
      <div class="stat-grid component-stats">
        <div class="stat-card"><div class="stat-label">全部任务</div><div class="stat-value">${tasks.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">进行中 / 暂停</div><div class="stat-value">${active.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">已完成</div><div class="stat-value">${done.length}<small>个</small></div></div>
        <div class="stat-card"><div class="stat-label">累计下载</div><div class="stat-value">${esc(SB.fmtBytes(totalReceived))}</div></div>
      </div>
      <div class="download-actions">
        <button class="btn ghost sm" data-dl-act="clear-finished">清空已结束任务</button>
        <button class="btn danger sm" data-dl-act="clear-all">清空全部任务</button>
      </div>
      ${tasks.length ? `<div class="list">${tasks.map(downloadRowHtml).join('')}</div>` : SB.emptyHtml('↓', '暂无下载任务', '插件或账号页面开始下载后，任务会实时显示在这里')}`;
  }

  function downloadRowHtml(t) {
    const total = Number(t.total) || 0;
    const received = Number(t.received) || 0;
    const pct = total > 0 ? Math.min(100, Math.round((received / total) * 1000) / 10) : (t.status === 'completed' ? 100 : 0);
    const isActive = t.status === 'downloading' || t.status === 'pending';
    const barCls = t.status === 'error' ? 'error' : (t.status === 'cancelled' || t.status === 'paused' ? 'cancelled' : '');
    const sizeText = total > 0 ? `${SB.fmtBytes(received)} / ${SB.fmtBytes(total)}` : (received ? SB.fmtBytes(received) : '—');
    return `
      <div class="list-row dl-row" data-dl-id="${esc(t.id)}">
        <div class="dl-top">
          <div class="list-info">
            <div class="list-title" title="${esc(t.name)}">${esc(t.name)}</div>
            <div class="list-sub">${esc(t.pluginName || '插件 / 页面下载')} · 创建于 ${esc(SB.fmtTime(t.createdAt))}${t.savePath ? ` · ${esc(t.savePath)}` : ''}</div>
          </div>
          <div class="list-actions">
            ${statusLabel(t)}
            ${isActive ? `<button class="btn ghost sm" data-dl-act="pause" data-id="${esc(t.id)}">暂停</button><button class="btn ghost sm" data-dl-act="cancel" data-id="${esc(t.id)}">取消</button>` : ''}
            ${t.status === 'paused' ? `<button class="btn primary sm" data-dl-act="resume" data-id="${esc(t.id)}">继续</button><button class="btn ghost sm" data-dl-act="remove" data-id="${esc(t.id)}">移除</button>` : ''}
            ${t.status === 'error' || t.status === 'cancelled' ? `<button class="btn primary sm" data-dl-act="retry" data-id="${esc(t.id)}">重试</button><button class="btn ghost sm" data-dl-act="remove" data-id="${esc(t.id)}">移除</button>` : ''}
            ${t.status === 'completed' ? `<button class="btn primary sm" data-dl-act="open" data-id="${esc(t.id)}">打开文件</button><button class="btn ghost sm" data-dl-act="reveal" data-id="${esc(t.id)}">定位文件</button><button class="btn ghost sm" data-dl-act="remove" data-id="${esc(t.id)}">移除</button>` : ''}
            ${(isActive || t.status === 'paused') ? '' : ''}
          </div>
        </div>
        <div class="dl-progress"><div class="dl-bar ${barCls}" style="width:${pct}%"></div></div>
        <div class="dl-meta">
          <span>${esc(sizeText)}</span>
          ${pct ? `<span>${pct}%</span>` : ''}
          ${t.speed ? `<span>${esc(SB.fmtSpeed(t.speed))}</span>` : ''}
          ${t.status === 'paused' ? '<span>已暂停，点击「继续」将重新开始下载</span>' : ''}
          ${t.status === 'completed' && t.finishedAt ? `<span>完成于 ${esc(SB.fmtTime(t.finishedAt))}</span>` : ''}
          ${t.error ? `<span class="err">${esc(t.error)}</span>` : ''}
        </div>
      </div>`;
  }

  function bindDownloads() {
    if (downloadsBound) return;
    downloadsBound = true;
    const section = $('.view[data-view="downloads"]');
    section.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-dl-act]');
      if (!btn) return;
      const act = btn.dataset.dlAct;
      const id = btn.dataset.id;
      try {
        if (act === 'choose-dir') {
          const res = await api.chooseDownloadDir();
          if (res) {
            state().settings = Object.assign({}, state().settings, res);
            SB.toast('默认下载目录已更新', 'success');
            renderDownloads();
          }
          return;
        }
        if (act === 'open-dir') { await api.openDownloadDir(); return; }
        if (act === 'refresh') { await SB.refreshDownloads(); renderDownloads(); return; }
        if (act === 'clear-finished') { await api.clearDownloads(); await SB.refreshDownloads(); renderDownloads(); return; }
        if (act === 'clear-all') {
          if (!(await SB.confirm('确定清空全部下载任务吗？进行中的下载会被取消，已下载的文件不会被删除。', { danger: true, okText: '清空' }))) return;
          await api.clearAllDownloads();
          await SB.refreshDownloads();
          renderDownloads();
          return;
        }
        if (act === 'pause') { await api.pauseDownload(id); }
        if (act === 'resume') { await api.resumeDownload(id); }
        if (act === 'retry') { await api.retryDownload(id); }
        if (act === 'cancel') { await api.cancelDownload(id); }
        if (act === 'remove') { await api.removeDownload(id); }
        if (act === 'open') { await api.openDownload(id); }
        if (act === 'reveal') { await api.revealDownload(id); }
        await SB.refreshDownloads();
        renderDownloads();
      } catch (err) {
        SB.toast((err && err.message) || String(err), 'error');
      }
    });
  }

  SB.views.downloads = { render: renderDownloads };

  // ---------------------------------------------------------------- 本地工具

  function renderTools() {
    const section = $('.view[data-view="tools"]');
    if (!section) return;
    bindTools();
    const st = state();
    if (!core.TOOLS.some((t) => t.id === st.tool)) st.tool = 'json';
    section.innerHTML = `
      <div class="tool-tabs">
        ${core.TOOLS.map((t) => `<button class="tool-tab ${t.id === st.tool ? 'active' : ''}" data-tool-id="${esc(t.id)}"><span class="tool-tab-ico">${esc(t.icon)}</span><span>${esc(t.name)}</span></button>`).join('')}
      </div>
      <div class="tool-panels" id="toolPanel">${toolPanelHtml(st.tool)}</div>`;
  }

  function toolPanelHtml(id) {
    if (id === 'json') {
      return `<div class="tool-panel">
        <h3>JSON 格式化 / 压缩 / 校验</h3>
        <p class="tool-tip">在本地校验 JSON 语法，输出标准格式化或紧凑文本，不会上传任何内容。</p>
        <textarea id="toolInput" spellcheck="false" placeholder='{"name":"星匣工具箱","tools":["json","base64"]}'></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-tool-run="json" data-mode="format">格式化</button>
          <button class="btn ghost sm" data-tool-run="json" data-mode="minify">压缩</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待输入…</pre>
      </div>`;
    }
    if (id === 'base64') {
      return `<div class="tool-panel">
        <h3>Base64 编解码</h3>
        <p class="tool-tip">支持中文、Emoji 等 UTF-8 字符的编码与解码。</p>
        <textarea id="toolInput" spellcheck="false" placeholder="输入需要编码的文本，或粘贴 Base64 字符串进行解码"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-tool-run="base64" data-mode="encode">编码</button>
          <button class="btn ghost sm" data-tool-run="base64" data-mode="decode">解码</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待输入…</pre>
      </div>`;
    }
    if (id === 'url') {
      return `<div class="tool-panel">
        <h3>URL 编解码</h3>
        <p class="tool-tip">对 URL 组件或整段链接进行 encodeURIComponent / decodeURIComponent 处理。</p>
        <textarea id="toolInput" spellcheck="false" placeholder="https://example.com/?q=星匣工具箱&page=1"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-tool-run="url" data-mode="encode">编码</button>
          <button class="btn ghost sm" data-tool-run="url" data-mode="decode">解码</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待输入…</pre>
      </div>`;
    }
    if (id === 'time') {
      const nowSec = Math.floor(Date.now() / 1000);
      return `<div class="tool-panel">
        <h3>时间戳转换</h3>
        <p class="tool-tip">秒级与毫秒级时间戳自动识别，支持与本地日期时间互转。</p>
        <div class="tool-split">
          <div>
            <div class="form-label-row"><span>时间戳 → 日期时间</span><span class="muted">当前秒级：<b>${nowSec}</b></span></div>
            <div class="tool-row"><input id="timeTs" class="sm-input" type="text" placeholder="例如 1767225600 或 1767225600000" /><button class="btn primary sm" data-tool-run="time-ts">转换</button><button class="btn ghost sm" data-tool-fill="timeTs" data-fill="${nowSec}">填入当前</button></div>
            <pre class="tool-output" id="timeOut1">等待输入…</pre>
          </div>
          <div>
            <div class="form-label-row"><span>日期时间 → 时间戳</span></div>
            <div class="tool-row"><input id="timeDate" class="sm-input" type="datetime-local" /><button class="btn primary sm" data-tool-run="time-date">转换</button></div>
            <pre class="tool-output" id="timeOut2">等待输入…</pre>
          </div>
        </div>
      </div>`;
    }
    if (id === 'hash') {
      return `<div class="tool-panel">
        <h3>哈希计算</h3>
        <p class="tool-tip">本地计算文本的哈希摘要，支持 SHA-256 / SHA-1 / SHA-512。</p>
        <textarea id="hashInput" spellcheck="false" placeholder="输入需要计算哈希的文本"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <select id="hashAlgo" style="max-width:180px"><option value="SHA-256">SHA-256</option><option value="SHA-1">SHA-1</option><option value="SHA-512">SHA-512</option></select>
          <button class="btn primary sm" data-tool-run="hash">计算哈希</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待输入…</pre>
      </div>`;
    }
    if (id === 'text') {
      return `<div class="tool-panel">
        <h3>文本统计</h3>
        <p class="tool-tip">实时统计字符、字数、行数、字节数与预计阅读时长。</p>
        <textarea id="textInput" spellcheck="false" placeholder="在这里输入或粘贴文本，统计结果实时更新"></textarea>
        <div class="tool-stats" id="textStats">
          <div class="tool-stat"><b>0</b><span>字符数</span></div>
          <div class="tool-stat"><b>0</b><span>非空白字符</span></div>
          <div class="tool-stat"><b>0</b><span>中文字数</span></div>
          <div class="tool-stat"><b>0 B</b><span>UTF-8 字节</span></div>
          <div class="tool-stat"><b>0</b><span>行数</span></div>
          <div class="tool-stat"><b>0</b><span>词数（估算）</span></div>
          <div class="tool-stat"><b>0 分钟</b><span>预计阅读</span></div>
          <div class="tool-stat"><b>0</b><span>段落数</span></div>
        </div>
      </div>`;
    }
    if (id === 'regex') {
      return `<div class="tool-panel">
        <h3>正则表达式测试</h3>
        <p class="tool-tip">实时匹配并列出匹配位置与内容（最多显示前 200 处）。</p>
        <div class="tool-row">
          <input id="regexPattern" class="sm-input" type="text" placeholder="正则表达式，例如 \\d{3,}" />
          <input id="regexFlags" class="sm-input" style="max-width:120px" type="text" value="g" placeholder="标志 g/i/m" />
        </div>
        <textarea id="regexText" spellcheck="false" placeholder="输入需要匹配的文本"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-tool-run="regex">测试匹配</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待测试…</pre>
      </div>`;
    }
    if (id === 'cookie') {
      return `<div class="tool-panel">
        <h3>Cookie 解析与格式转换</h3>
        <p class="tool-tip">支持 Cookie 请求头（a=1; b=2）、JSON 数组 / 对象、Netscape 制表符格式。</p>
        <textarea id="cookieInput" spellcheck="false" placeholder="sessionid=abcdef; passport_csrf_token=123456; uid_tt=xyz"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-tool-run="cookie" data-mode="list">解析为键值列表</button>
          <button class="btn ghost sm" data-tool-run="cookie" data-mode="to-json">转为 JSON</button>
          <button class="btn ghost sm" data-tool-run="cookie" data-mode="header">标准化为 Header</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待输入…</pre>
      </div>`;
    }
    if (id === 'uuid') {
      return `<div class="tool-panel">
        <h3>UUID / 随机密码生成</h3>
        <p class="tool-tip">使用系统安全随机源生成 UUID v4 与高强度随机密码。</p>
        <div class="tool-row">
          <label>密码长度 <input id="pwdLength" type="number" value="16" min="4" max="128" style="width:90px" /></label>
          <label><input id="pwdUpper" type="checkbox" checked /> 大写字母</label>
          <label><input id="pwdLower" type="checkbox" checked /> 小写字母</label>
          <label><input id="pwdDigits" type="checkbox" checked /> 数字</label>
          <label><input id="pwdSymbols" type="checkbox" /> 符号</label>
        </div>
        <div class="tool-row">
          <button class="btn primary sm" data-tool-run="uuid">生成 UUID</button>
          <button class="btn ghost sm" data-tool-run="password">生成随机密码</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待生成…</pre>
      </div>`;
    }
    if (id === 'encoding') {
      return `<div class="tool-panel">
        <h3>编码转换（Hex / Unicode）</h3>
        <p class="tool-tip">UTF-8 文本与十六进制、\\uXXXX Unicode 转义之间互相转换。</p>
        <textarea id="toolInput" spellcheck="false" placeholder="输入需要转换的文本或编码"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <select id="encMode" style="max-width:220px">
            <option value="hex-encode">文本 → Hex</option>
            <option value="hex-decode">Hex → 文本</option>
            <option value="unicode-encode">文本 → Unicode 转义</option>
            <option value="unicode-decode">Unicode 转义 → 文本</option>
          </select>
          <button class="btn primary sm" data-tool-run="encoding">转换</button>
          <button class="btn ghost sm" data-tool-copy="#toolOutput">复制结果</button>
        </div>
        <pre class="tool-output" id="toolOutput">等待输入…</pre>
      </div>`;
    }
    return '';
  }

  function setOutput(text, isError) {
    const out = $('#toolOutput');
    if (!out) return;
    out.textContent = text;
    out.classList.toggle('error', !!isError);
  }

  async function runTool(act, mode, btn) {
    const val = (sel) => { const el = $(sel); return el ? el.value : ''; };
    try {
      if (act === 'json') {
        const r = core.toolJson(val('#toolInput'), mode);
        setOutput(r.ok ? r.text : r.error, !r.ok);
      } else if (act === 'base64') {
        const r = core.toolBase64(val('#toolInput'), mode);
        setOutput(r.ok ? r.text : r.error, !r.ok);
      } else if (act === 'url') {
        const r = core.toolUrl(val('#toolInput'), mode);
        setOutput(r.ok ? r.text : r.error, !r.ok);
      } else if (act === 'time-ts') {
        const r = core.toolTimestamp(val('#timeTs'));
        const out = $('#timeOut1');
        out.textContent = r.ok ? r.text : r.error;
        out.classList.toggle('error', !r.ok);
      } else if (act === 'time-date') {
        const r = core.toolDatetimeToTs(val('#timeDate'));
        const out = $('#timeOut2');
        out.textContent = r.ok ? r.text : r.error;
        out.classList.toggle('error', !r.ok);
      } else if (act === 'hash') {
        const text = val('#hashInput');
        if (!text) { setOutput('请输入文本', true); return; }
        setOutput('计算中…', false);
        const hex = await core.hashText(val('#hashAlgo') || 'SHA-256', text);
        setOutput(`${val('#hashAlgo') || 'SHA-256'}(UTF-8 "${text.length > 30 ? text.slice(0, 30) + '…' : text}")\n${hex}`, false);
      } else if (act === 'regex') {
        const r = core.toolRegex(val('#regexPattern'), val('#regexFlags'), val('#regexText'));
        setOutput(r.ok ? r.text : r.error, !r.ok);
      } else if (act === 'cookie') {
        const r = core.toolCookie(val('#cookieInput'), mode);
        setOutput(r.ok ? r.text : r.error, !r.ok);
      } else if (act === 'uuid') {
        setOutput(core.toolUuid(), false);
      } else if (act === 'password') {
        const pwd = core.generatePassword(val('#pwdLength'), {
          upper: $('#pwdUpper') ? $('#pwdUpper').checked : true,
          lower: $('#pwdLower') ? $('#pwdLower').checked : true,
          digits: $('#pwdDigits') ? $('#pwdDigits').checked : true,
          symbols: $('#pwdSymbols') ? $('#pwdSymbols').checked : false
        });
        setOutput(pwd, false);
      } else if (act === 'encoding') {
        const r = core.toolEncoding(val('#toolInput'), val('#encMode'));
        setOutput(r.ok ? r.text : r.error, !r.ok);
      }
    } catch (err) {
      const out = $('#toolOutput');
      if (out) { out.textContent = (err && err.message) || String(err); out.classList.add('error'); } else SB.toast((err && err.message) || String(err), 'error');
    }
  }

  function updateTextStats() {
    const ta = $('#textInput');
    const box = $('#textStats');
    if (!ta || !box) return;
    const s = core.textStats(ta.value);
    const values = [s.chars, s.noSpace, s.cjk, SB.fmtBytes(s.bytes), s.lines, s.words, `${s.minutes} 分钟`, (ta.value.trim() ? ta.value.trim().split(/\n\s*\n/).length : 0)];
    [...box.querySelectorAll('.tool-stat b')].forEach((b, i) => { b.textContent = String(values[i]); });
  }

  function bindTools() {
    if (toolsBound) return;
    toolsBound = true;
    const section = $('.view[data-view="tools"]');
    section.addEventListener('click', async (ev) => {
      const tab = ev.target.closest('[data-tool-id]');
      if (tab) {
        state().tool = tab.dataset.toolId;
        renderTools();
        return;
      }
      const fill = ev.target.closest('[data-tool-fill]');
      if (fill) {
        const input = $(`#${fill.dataset.toolFill}`);
        if (input) input.value = fill.dataset.fill;
        return;
      }
      const copy = ev.target.closest('[data-tool-copy]');
      if (copy) {
        const el = $(copy.dataset.toolCopy);
        if (el && el.textContent && el.textContent !== '等待输入…' && !el.classList.contains('error')) SB.copyText(el.textContent, '已复制结果');
        else SB.toast('暂无可复制的结果', 'info');
        return;
      }
      const run = ev.target.closest('[data-tool-run]');
      if (run) {
        try { await runTool(run.dataset.toolRun, run.dataset.mode, run); } catch (err) { SB.toast((err && err.message) || String(err), 'error'); }
      }
    });
    section.addEventListener('input', (ev) => {
      if (ev.target && ev.target.id === 'textInput') updateTextStats();
    });
  }

  SB.views.tools = { render: renderTools };
})();
