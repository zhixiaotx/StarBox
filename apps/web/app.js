'use strict';

(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const state = {
    plugins: [],
    categories: [],
    query: '',
    category: 'all',
    page: 1,
    pageSize: 24,
    selectedId: '',
    tool: 'json',
    deferredPrompt: null
  };

  const TOOLS = [
    { id: 'json', name: 'JSON 格式化', icon: '{ }' },
    { id: 'base64', name: 'Base64 编解码', icon: 'B64' },
    { id: 'url', name: 'URL 编解码', icon: '%' },
    { id: 'time', name: '时间戳转换', icon: '⏱' },
    { id: 'hash', name: '哈希计算', icon: '#' },
    { id: 'text', name: '文本统计', icon: '文' },
    { id: 'regex', name: '正则测试', icon: '.*' }
  ];

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtBytes(n) {
    const num = Number(n) || 0;
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
    return `${(num / 1024 / 1024).toFixed(2)} MB`;
  }

  function toast(message, type = 'info') {
    const box = $('#toasts');
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    node.textContent = message;
    box.appendChild(node);
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transition = 'opacity .25s';
      setTimeout(() => node.remove(), 260);
    }, 2800);
  }

  function iconHtml(p, cls = '') {
    const initial = (String(p.name || '?').trim()[0] || '★').toUpperCase();
    const img = p.icon ? `<img src="market/${esc(p.icon)}" alt="" loading="lazy">` : '';
    return `<div class="plugin-icon ${cls}" data-initial="${esc(initial)}">${img || esc(initial)}</div>`;
  }

  function attachImgFallback(root) {
    $$('img', root).forEach((img) => {
      img.addEventListener('error', () => {
        const holder = img.closest('.plugin-icon');
        if (holder) { img.remove(); holder.textContent = holder.dataset.initial || '★'; }
      });
    });
  }

  function downloadUrl(p) {
    return `market/${p.package}`;
  }

  // ---------------------------------------------------------------- 市场

  function filtered() {
    const q = state.query.trim().toLowerCase();
    return state.plugins.filter((p) => {
      if (state.category !== 'all' && p.category !== state.category) return false;
      if (!q) return true;
      const hay = `${p.name || ''} ${p.id || ''} ${p.description || ''} ${p.author || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }

  function cardHtml(p) {
    return `
      <article class="plugin-card" data-id="${esc(p.id)}">
        <div class="plugin-top">
          ${iconHtml(p)}
          <div style="min-width:0;flex:1">
            <div class="plugin-name">${esc(p.name)}</div>
            <div class="plugin-author">v${esc(p.version)} · ${esc(p.author || '星匣工作室')}</div>
          </div>
        </div>
        <div class="plugin-desc">${esc(p.description || '暂无描述')}</div>
        <div class="plugin-foot">
          <span style="display:flex;gap:6px;align-items:center">
            <span class="badge">${esc(p.categoryName || '工具')}</span>
            ${p.featured ? '<span class="badge warn">精选</span>' : ''}
          </span>
          <a class="btn sm primary" href="${esc(downloadUrl(p))}" download data-download="${esc(p.id)}">下载</a>
        </div>
      </article>
    `;
  }

  function renderChips() {
    const items = [{ id: 'all', name: '全部', count: state.plugins.length }, ...state.categories];
    $('#categoryChips').innerHTML = items.map((c) => `
      <button class="chip ${state.category === c.id ? 'active' : ''}" data-cat="${esc(c.id)}">${esc(c.name)}${c.count ? ` <span style="opacity:.55">${c.count}</span>` : ''}</button>
    `).join('');
    $$('#categoryChips .chip').forEach((chip) => chip.addEventListener('click', () => {
      state.category = chip.dataset.cat;
      state.page = 1;
      renderMarket();
    }));
  }

  function renderMarket() {
    renderChips();
    const list = filtered();
    const totalPages = Math.max(1, Math.ceil(list.length / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const start = (state.page - 1) * state.pageSize;
    const pageList = list.slice(start, start + state.pageSize);

    $('#marketMeta').textContent = `共 ${list.length} 个插件（市场收录 ${state.plugins.length} 个）${state.query ? ` · 关键词「${state.query}」` : ''}`;
    const grid = $('#marketGrid');
    grid.innerHTML = pageList.map(cardHtml).join('');
    attachImgFallback(grid);
    $('#marketEmpty').hidden = list.length > 0;
    $('#marketPager').hidden = totalPages <= 1;
    $('#pageInfo').textContent = `第 ${state.page} / ${totalPages} 页`;
    $('#prevPage').disabled = state.page <= 1;
    $('#nextPage').disabled = state.page >= totalPages;

    $$('.plugin-card', grid).forEach((card) => {
      card.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-download]')) return;
        openModal(card.dataset.id);
      });
    });
    $$('[data-download]', grid).forEach((link) => {
      link.addEventListener('click', () => toast('开始下载插件包，可在电脑端「从文件安装」使用', 'success'));
    });
  }

  // ---------------------------------------------------------------- 插件详情

  function openModal(id) {
    const p = state.plugins.find((x) => x.id === id);
    if (!p) return;
    state.selectedId = id;
    const holder = $('#modalIcon');
    const initial = (String(p.name || '?').trim()[0] || '★').toUpperCase();
    holder.dataset.initial = initial;
    holder.innerHTML = p.icon ? `<img src="market/${esc(p.icon)}" alt="">` : esc(initial);
    attachImgFallback(holder);
    $('#modalName').textContent = p.name;
    $('#modalSub').textContent = `v${p.version} · ${p.author || '星匣工作室'} · ${p.id}`;
    $('#modalBadges').innerHTML = `
      <span class="badge">${esc(p.categoryName || '工具')}</span>
      ${p.featured ? '<span class="badge warn">精选</span>' : ''}
      <span class="badge accent">${p.standalone ? '独立窗口插件' : '网页增强插件'}</span>
    `;
    $('#modalDesc').textContent = p.description || '暂无描述';
    const rows = [
      ['插件 ID', p.id],
      ['版本', p.version],
      ['作者', p.author || '星匣工作室'],
      ['分类', p.categoryName || '工具'],
      ['插件包', p.package || '—'],
      ['大小', p.size ? fmtBytes(p.size) : '—'],
      ['SHA-256', p.sha256 ? p.sha256.slice(0, 20) + '…' : '—'],
      ['平台', (p.platforms || ['windows']).join('、')],
      ['权限', (p.permissions || []).length ? p.permissions.join('、') : '无特殊权限']
    ];
    $('#modalInfo').innerHTML = rows.map(([k, v]) => `<div class="kv-row"><div class="kv-key">${esc(k)}</div><div class="kv-val">${esc(v)}</div></div>`).join('');
    const link = $('#modalDownload');
    link.href = downloadUrl(p);
    link.setAttribute('download', `${p.id}-${p.version}.zpk`);
    $('#modalBackdrop').hidden = false;
  }

  function closeModal() {
    state.selectedId = '';
    $('#modalBackdrop').hidden = true;
  }

  // ---------------------------------------------------------------- 本地工具

  function renderToolTabs() {
    $('#toolTabs').innerHTML = TOOLS.map((t) => `<button class="chip ${state.tool === t.id ? 'active' : ''}" data-tool="${esc(t.id)}">${esc(t.icon)} ${esc(t.name)}</button>`).join('');
    $$('#toolTabs .chip').forEach((btn) => btn.addEventListener('click', () => {
      state.tool = btn.dataset.tool;
      renderTools();
    }));
  }

  const TOOL_PANELS = {
    json: `
      <div data-panel="json">
        <h3>JSON 格式化</h3>
        <p class="tool-tip">粘贴 JSON 文本，格式化、压缩或校验语法；数据只在本机浏览器处理。</p>
        <div class="tool-row">
          <button class="btn primary sm" data-act="json-format">格式化</button>
          <button class="btn ghost sm" data-act="json-minify">压缩</button>
          <button class="btn ghost sm" data-act="json-copy">复制结果</button>
          <button class="btn ghost sm" data-act="json-clear">清空</button>
        </div>
        <textarea id="jsonInput" spellcheck="false" placeholder='{"brand":"星匣工具箱","plugins":282}'></textarea>
        <pre class="tool-output" id="jsonOutput">结果会显示在这里</pre>
      </div>`,
    base64: `
      <div data-panel="base64" hidden>
        <h3>Base64 编解码</h3>
        <p class="tool-tip">完整支持中文与 Emoji（UTF-8）。</p>
        <textarea id="b64Input" spellcheck="false" placeholder="输入要编码或解码的文本…"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-act="b64-encode">编码为 Base64</button>
          <button class="btn ghost sm" data-act="b64-decode">解码 Base64</button>
          <button class="btn ghost sm" data-act="b64-copy">复制结果</button>
        </div>
        <pre class="tool-output" id="b64Output">结果会显示在这里</pre>
      </div>`,
    url: `
      <div data-panel="url" hidden>
        <h3>URL 编解码</h3>
        <p class="tool-tip">对 URL 参数做 encodeURIComponent / decodeURIComponent。</p>
        <textarea id="urlInput" spellcheck="false" placeholder="https://example.com/?q=星匣 工具箱"></textarea>
        <div class="tool-row" style="margin-top:12px">
          <button class="btn primary sm" data-act="url-encode">编码</button>
          <button class="btn ghost sm" data-act="url-decode">解码</button>
          <button class="btn ghost sm" data-act="url-copy">复制结果</button>
        </div>
        <pre class="tool-output" id="urlOutput">结果会显示在这里</pre>
      </div>`,
    time: `
      <div data-panel="time" hidden>
        <h3>时间戳转换</h3>
        <p class="tool-tip">自动识别 10 位（秒）与 13 位（毫秒）时间戳。</p>
        <div class="tool-row">
          <input class="sm-input" id="tsInput" type="number" placeholder="例如 1767225600" />
          <button class="btn primary sm" data-act="ts-convert">转换</button>
          <button class="btn ghost sm" data-act="ts-now">填入当前时间</button>
        </div>
        <pre class="tool-output" id="tsOutput">输入时间戳后点击转换，或选择日期时间反查时间戳</pre>
        <div class="tool-row" style="margin-top:16px">
          <input class="sm-input" id="dtInput" type="datetime-local" />
          <button class="btn ghost sm" data-act="dt-convert">日期时间 → 时间戳</button>
        </div>
      </div>`,
    hash: `
      <div data-panel="hash" hidden>
        <h3>哈希计算</h3>
        <p class="tool-tip">通过浏览器内置 WebCrypto 计算；HTTP 环境下若不可用会提示。</p>
        <div class="tool-row">
          <select id="hashAlgo" style="width:auto">
            <option value="SHA-256">SHA-256</option>
            <option value="SHA-1">SHA-1</option>
            <option value="SHA-512">SHA-512</option>
          </select>
          <button class="btn primary sm" data-act="hash-calc">计算哈希</button>
          <button class="btn ghost sm" data-act="hash-copy">复制结果</button>
        </div>
        <textarea id="hashInput" spellcheck="false" placeholder="输入要计算哈希的文本…"></textarea>
        <pre class="tool-output" id="hashOutput">结果会显示在这里</pre>
      </div>`,
    text: `
      <div data-panel="text" hidden>
        <h3>文本统计</h3>
        <p class="tool-tip">实时统计字数、词数、行数与 UTF-8 字节数。</p>
        <textarea id="textInput" spellcheck="false" placeholder="在这里输入或粘贴文本…"></textarea>
        <div class="tool-stats" id="textStats"></div>
      </div>`,
    regex: `
      <div data-panel="regex" hidden>
        <h3>正则测试</h3>
        <p class="tool-tip">输入正则表达式和测试文本，实时查看匹配结果与位置。</p>
        <div class="tool-row">
          <input class="sm-input" id="regexPattern" type="text" value="\\d+" placeholder="正则表达式" />
          <input class="sm-input" id="regexFlags" type="text" value="g" placeholder="g i m s u" style="max-width:110px" />
        </div>
        <textarea id="regexInput" spellcheck="false">星匣工具箱 1.0.0 发布于 2026-12-31，共 282 个插件。</textarea>
        <pre class="tool-output" id="regexOutput">匹配结果会显示在这里</pre>
      </div>`
  };

  function renderTools() {
    renderToolTabs();
    const box = $('#toolPanels');
    if (!box.dataset.built) {
      box.dataset.built = '1';
      box.innerHTML = TOOLS.map((t) => TOOL_PANELS[t.id]).join('');
      $('#textInput').addEventListener('input', updateTextStats);
      ['#regexPattern', '#regexFlags', '#regexInput'].forEach((sel) => $(sel).addEventListener('input', runRegex));
    }
    $$('[data-panel]', box).forEach((panel) => { panel.hidden = panel.dataset.panel !== state.tool; });
    if (state.tool === 'text') updateTextStats();
    if (state.tool === 'regex') runRegex();
  }

  function setOutput(sel, text, isError = false) {
    const el = $(sel);
    el.textContent = text;
    el.classList.toggle('error', !!isError);
  }

  function copyText(text) {
    if (!text) { toast('没有可复制的内容', 'error'); return; }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => toast('已复制到剪贴板', 'success')).catch(() => toast('复制失败', 'error'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('已复制到剪贴板', 'success'); } catch (e) { toast('复制失败', 'error'); }
      ta.remove();
    }
  }

  function handleAct(act) {
    try {
      if (act === 'json-format' || act === 'json-minify') {
        const raw = $('#jsonInput').value.trim();
        if (!raw) { setOutput('#jsonOutput', '请先输入 JSON 文本', true); return; }
        const parsed = JSON.parse(raw);
        setOutput('#jsonOutput', act === 'json-format' ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed));
      }
      if (act === 'json-copy') copyText($('#jsonOutput').textContent);
      if (act === 'json-clear') { $('#jsonInput').value = ''; setOutput('#jsonOutput', '结果会显示在这里'); }

      if (act === 'b64-encode') {
        const bytes = new TextEncoder().encode($('#b64Input').value);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        setOutput('#b64Output', btoa(bin));
      }
      if (act === 'b64-decode') {
        const bin = atob($('#b64Input').value.trim());
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        setOutput('#b64Output', new TextDecoder('utf-8').decode(bytes));
      }
      if (act === 'b64-copy') copyText($('#b64Output').textContent);

      if (act === 'url-encode') setOutput('#urlOutput', encodeURIComponent($('#urlInput').value));
      if (act === 'url-decode') setOutput('#urlOutput', decodeURIComponent($('#urlInput').value.trim()));
      if (act === 'url-copy') copyText($('#urlOutput').textContent);

      if (act === 'ts-convert') {
        const raw = String($('#tsInput').value || '').trim();
        if (!raw) { setOutput('#tsOutput', '请输入时间戳', true); return; }
        const num = Number(raw);
        if (!Number.isFinite(num)) { setOutput('#tsOutput', '请输入数字时间戳', true); return; }
        const ms = Math.abs(num) < 1e12 ? num * 1000 : num;
        const d = new Date(ms);
        if (Number.isNaN(d.getTime())) { setOutput('#tsOutput', '时间戳超出范围', true); return; }
        setOutput('#tsOutput', `本地时间：${d.toLocaleString('zh-CN', { hour12: false })}\nISO 8601：${d.toISOString()}\nUTC 时间：${d.toUTCString()}\n秒级时间戳：${Math.floor(ms / 1000)}\n毫秒时间戳：${ms}`);
      }
      if (act === 'ts-now') { $('#tsInput').value = String(Math.floor(Date.now() / 1000)); handleAct('ts-convert'); }
      if (act === 'dt-convert') {
        const val = $('#dtInput').value;
        if (!val) { setOutput('#tsOutput', '请先选择日期时间', true); return; }
        const ms = new Date(val).getTime();
        setOutput('#tsOutput', `日期时间：${val.replace('T', ' ')}\n秒级时间戳：${Math.floor(ms / 1000)}\n毫秒时间戳：${ms}`);
      }

      if (act === 'hash-calc') {
        const algo = $('#hashAlgo').value;
        const data = new TextEncoder().encode($('#hashInput').value);
        if (!window.crypto || !crypto.subtle) { setOutput('#hashOutput', '当前环境不支持 WebCrypto（请使用 HTTPS 或 localhost 访问）', true); return; }
        crypto.subtle.digest(algo, data).then((buf) => {
          const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
          setOutput('#hashOutput', hex);
        }).catch((err) => setOutput('#hashOutput', '计算失败：' + err.message, true));
      }
      if (act === 'hash-copy') copyText($('#hashOutput').textContent);
    } catch (err) {
      const map = { 'json-format': '#jsonOutput', 'json-minify': '#jsonOutput', 'b64-decode': '#b64Output', 'url-decode': '#urlOutput' };
      if (map[act]) setOutput(map[act], '处理失败：' + (err.message || err), true);
      else toast('处理失败：' + (err.message || err), 'error');
    }
  }

  function updateTextStats() {
    const text = $('#textInput').value;
    const chars = [...text].length;
    const noSpace = [...text.replace(/\s+/g, '')].length;
    const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    const words = (text.match(/[A-Za-z0-9_'-]+/g) || []).length + cjk;
    const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
    const bytes = new TextEncoder().encode(text).length;
    const minutes = Math.max(0, Math.ceil((cjk + words * 0.5) / 300));
    $('#textStats').innerHTML = [
      ['字符数', chars], ['不含空白', noSpace], ['词数', words], ['行数', lines],
      ['UTF-8 字节', bytes], ['中文字符', cjk], ['预计阅读', minutes ? minutes + ' 分钟' : '<1 分钟']
    ].map(([label, value]) => `<div class="tool-stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');
  }

  function runRegex() {
    const pattern = $('#regexPattern').value;
    const flags = $('#regexFlags').value;
    const text = $('#regexInput').value;
    const out = $('#regexOutput');
    if (!pattern) { out.textContent = '请输入正则表达式'; out.classList.remove('error'); return; }
    try {
      const re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g');
      const matches = [...text.matchAll(re)].slice(0, 200);
      out.classList.remove('error');
      if (!matches.length) { out.textContent = '没有匹配到内容'; return; }
      out.textContent = `共匹配到 ${matches.length} 处：\n` + matches.map((m, i) => `${i + 1}. [${m.index}] ${JSON.stringify(m[0])}`).join('\n');
    } catch (err) {
      out.textContent = '正则表达式错误：' + err.message;
      out.classList.add('error');
    }
  }

  // ---------------------------------------------------------------- 导航与 PWA

  function setupNav() {
    const links = $$('.nav a');
    const sections = ['home', 'market', 'tools', 'download'].map((id) => document.getElementById(id));
    const setActive = (id) => links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActive(visible.target.id);
      }, { rootMargin: '-30% 0px -60% 0px', threshold: [0, 0.2, 0.6] });
      sections.forEach((s) => s && io.observe(s));
    }
    links.forEach((a) => a.addEventListener('click', () => setActive(a.getAttribute('href').slice(1))));
  }

  function setupPwa() {
    window.addEventListener('beforeinstallprompt', (ev) => {
      ev.preventDefault();
      state.deferredPrompt = ev;
      $('#installPwa').hidden = false;
    });
    $('#installPwa').addEventListener('click', async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice.catch(() => null);
      state.deferredPrompt = null;
      $('#installPwa').hidden = true;
    });
    window.addEventListener('appinstalled', () => { $('#installPwa').hidden = true; toast('已安装到桌面', 'success'); });
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  // ---------------------------------------------------------------- 启动

  async function loadCatalog() {
    const res = await fetch('market/catalog.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    state.plugins = data.plugins || [];
    state.categories = data.categories || [];
    $('#heroStats').innerHTML = `
      <div class="hero-stat"><b>${state.plugins.length}</b><span>市场收录插件</span></div>
      <div class="hero-stat"><b>${state.categories.length}</b><span>工具分类</span></div>
      <div class="hero-stat"><b>7</b><span>离线本地工具</span></div>
      <div class="hero-stat"><b>3</b><span>端统一（电脑 / 网页 / 安卓）</span></div>
    `;
    renderMarket();
  }

  function bind() {
    let timer = null;
    $('#marketSearch').addEventListener('input', (ev) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.query = ev.target.value;
        state.page = 1;
        renderMarket();
      }, 120);
    });
    $('#prevPage').addEventListener('click', () => { if (state.page > 1) { state.page -= 1; renderMarket(); window.scrollTo({ top: $('#market').offsetTop - 70, behavior: 'smooth' }); } });
    $('#nextPage').addEventListener('click', () => { state.page += 1; renderMarket(); window.scrollTo({ top: $('#market').offsetTop - 70, behavior: 'smooth' }); });

    $('#modalClose').addEventListener('click', closeModal);
    $('#modalBackdrop').addEventListener('click', (ev) => { if (ev.target.id === 'modalBackdrop') closeModal(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeModal(); });
    $('#modalCopyLink').addEventListener('click', () => {
      const p = state.plugins.find((x) => x.id === state.selectedId);
      if (p) copyText(new URL(downloadUrl(p), location.href).href);
    });

    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-act]');
      if (btn) handleAct(btn.dataset.act);
    });
    setupNav();
    setupPwa();
  }

  async function start() {
    bind();
    renderTools();
    try {
      await loadCatalog();
    } catch (err) {
      $('#marketMeta').textContent = '插件目录加载失败：请通过本地服务器（node apps/web/server.mjs）或已配置的静态站点访问。';
      $('#marketEmpty').hidden = false;
      $('#marketEmpty').querySelector('.empty-desc').textContent = String(err.message || err);
    }
    if (location.hash) {
      const target = document.querySelector(location.hash);
      if (target) setTimeout(() => target.scrollIntoView(), 60);
    }
  }

  start();
})();
