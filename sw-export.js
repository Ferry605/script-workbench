/* 成稿导出：PDF 生成 + 下载到手机文件 / 电脑另存为 / 分享到其它 APP
 * 纯前端零依赖。中文 PDF 用本机字体渲染成分页图（JPEG），再封装成标准 PDF，
 * 无需联网、无需嵌入字体文件；手机上可直接存「文件」，电脑上可另存为，
 * 支持 Web Share 把文件分享到微信 / QQ / 邮件等其它 APP。
 * Node 下可 require 测试纯字节逻辑（buildPdf / wrapLines）。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWExport = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {

  var A4W = 595, A4H = 842, SCALE = 2;      // A4 pt，2 倍清晰度
  var PW = A4W * SCALE, PH = A4H * SCALE;
  var PAD_X = 100 * SCALE / 2, PAD_TOP = 150 * SCALE / 2, PAD_BOTTOM = 120 * SCALE / 2;
  var FONT_SIZE = 24, LINE_H = 40;   // 2 倍清晰度下约 12pt 字 / 20pt 行距
  var MAX_PAGES = 1000;              // 约可容纳 100 万字，避免长篇被截断
  var FONT = '"Noto Serif SC","Songti SC","SimSun","Yu Mincho",serif';

  function charW(ch, fs) {
    var c = ch.charCodeAt(0);
    if (c < 0x2e80) return c === 9 ? fs * 2 : fs * 0.53;   // ASCII / 制表
    return fs;                                              // CJK 全角
  }
  /** 按像素宽度折行，保留原段落换行 */
  function wrapLines(text, maxW, fs) {
    fs = fs || FONT_SIZE;
    var out = [], paras = String(text || '').replace(/\r/g, '').split('\n');
    paras.forEach(function (p) {
      if (!p) { out.push(''); return; }
      var line = '', w = 0;
      for (var i = 0; i < p.length; i++) {
        var ch = p[i], cw = charW(ch, fs);
        if (w + cw > maxW && line) { out.push(line); line = ''; w = 0; }
        line += ch; w += cw;
      }
      out.push(line);
    });
    return out;
  }

  /** 排版预处理：合并段落间的空行，长段落首行缩进两格，更接近成书版面 */
  function typeset(text) {
    return String(text || '').replace(/\r/g, '').split(/\n+/).map(function (p) {
      p = p.trim();
      if (!p) return '';
      return (p.length > 20 ? '\u3000\u3000' : '') + p;
    }).join('\n');
  }

  /** 把每页画到 canvas，返回 JPEG 字节数组 */
  function renderPages(opts) {
    var title = opts.title || '未命名作品';
    var lines = wrapLines(typeset(opts.text || ''), PW - PAD_X * 2, FONT_SIZE);
    var perPage = Math.max(1, Math.floor((PH - PAD_TOP - PAD_BOTTOM) / LINE_H));
    var bodyPages = Math.ceil(lines.length / perPage);
    var cover = opts.cover !== false;
    var total = Math.min(MAX_PAGES, bodyPages + (cover ? 1 : 0));
    var canvas = document.createElement('canvas');
    canvas.width = PW; canvas.height = PH;
    var ctx = canvas.getContext('2d');
    var jpegs = [];

    function base(ctx2) {
      ctx2.fillStyle = '#fffdf8'; ctx2.fillRect(0, 0, PW, PH);
      ctx2.fillStyle = '#2b2117'; ctx2.textBaseline = 'top';
    }
    function header(ctx2, pageNo) {
      ctx2.fillStyle = '#9a8b76'; ctx2.font = '18px ' + FONT;
      ctx2.textAlign = 'left'; ctx2.fillText(title, PAD_X, 56);
      ctx2.textAlign = 'right'; ctx2.fillText(String(pageNo), PW - PAD_X, 56);
      ctx2.fillStyle = '#d8cbb2'; ctx2.fillRect(PAD_X, 88, PW - PAD_X * 2, 1);
    }
    function footer(ctx2, pageNo, all) {
      ctx2.fillStyle = '#9a8b76'; ctx2.font = '18px ' + FONT;
      ctx2.textAlign = 'center'; ctx2.fillText('— ' + pageNo + ' / ' + all + ' —', PW / 2, PH - 70);
      ctx2.textAlign = 'left';
    }
    function toJpeg() {
      var url = canvas.toDataURL('image/jpeg', 0.82);
      var b64 = url.slice(url.indexOf(',') + 1);
      var bin = atob(b64), a = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i) & 0xff;
      return a;
    }
    function drawCover() {
      base(ctx);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a82a2a'; ctx.font = '26px ' + FONT;
      ctx.fillText('鸿 篇 工 坊 · 成 稿', PW / 2, 330);
      ctx.fillStyle = '#2b2117'; ctx.font = 'bold 68px ' + FONT;
      var t = title.length > 18 ? title.slice(0, 18) + '…' : title;
      ctx.fillText(t, PW / 2, 470);
      ctx.fillStyle = '#5c4a36'; ctx.font = '26px ' + FONT;
      var sub = [opts.author ? '著者 · ' + opts.author : '', opts.subtitle || ''].filter(Boolean).join('　|　');
      if (sub) ctx.fillText(sub, PW / 2, 590);
      ctx.fillStyle = '#d8cbb2'; ctx.fillRect(PW / 2 - 120, 660, 240, 1);
      ctx.fillStyle = '#8a7a64'; ctx.font = '22px ' + FONT;
      var meta = [opts.words ? '约 ' + opts.words + ' 字' : '', new Date().toLocaleDateString()].filter(Boolean).join('　·　');
      ctx.fillText(meta, PW / 2, 700);
      ctx.fillStyle = '#a89a86'; ctx.font = '19px ' + FONT;
      ctx.fillText('本机生成 · 不联网 · 无 AI 接口', PW / 2, PH - 150);
      ctx.textAlign = 'left';
      jpegs.push(toJpeg());
    }
    function drawBody(pageIdx, pageNo) {
      base(ctx); header(ctx, pageNo); footer(ctx, pageNo, total);
      ctx.fillStyle = '#2b2117'; ctx.font = FONT_SIZE + 'px ' + FONT;
      ctx.textAlign = 'left';
      var start = pageIdx * perPage, end = Math.min(lines.length, start + perPage);
      for (var i = start; i < end; i++) {
        ctx.fillText(lines[i], PAD_X, PAD_TOP + (i - start) * LINE_H);
      }
      jpegs.push(toJpeg());
    }

    return new Promise(function (resolve, reject) {
      var i = 0;
      function step() {
        try {
          var batch = 0;
          while (i < total && batch < 6) {
            if (cover && i === 0) drawCover();
            else drawBody(cover ? i - 1 : i, i + 1);
            i++; batch++;
          }
          if (opts.onProgress) opts.onProgress(i, total);
          if (i < total) setTimeout(step, 0);
          else resolve({ jpegs: jpegs, w: PW, h: PH, pages: total, truncated: bodyPages + (cover ? 1 : 0) > MAX_PAGES });
        } catch (e) { reject(e); }
      }
      step();
    });
  }

  /** 把 JPEG 页封装成标准 PDF 1.4 文件，返回 Uint8Array */
  function buildPdf(pages, meta) {
    meta = meta || {};
    var chunks = [], len = 0, offsets = {};
    function bytes(s) {
      var a = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff;
      return a;
    }
    function put(s) { var a = bytes(s); chunks.push(a); len += a.length; }
    function putRaw(a) { chunks.push(a); len += a.length; }
    function obj(n, body) { offsets[n] = len; put(n + ' 0 obj\n' + body + '\nendobj\n'); }

    var W = pages.w || PW, H = pages.h || PH, list = pages.jpegs || [];
    var n = list.length;
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    var kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');

    for (var j = 0; j < n; j++) {
      var pageObj = 3 + j * 3, contentObj = pageObj + 1, imageObj = pageObj + 2;
      var jpg = list[j];
      obj(pageObj, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + A4W + ' ' + A4H + ']'
        + ' /Resources << /XObject << /Im0 ' + imageObj + ' 0 R >> >>'
        + ' /Contents ' + contentObj + ' 0 R >>');
      var content = 'q\n' + A4W + ' 0 0 ' + A4H + ' 0 0 cm\n/Im0 Do\nQ\n';
      obj(contentObj, '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream');
      offsets[imageObj] = len;
      put(imageObj + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + W + ' /Height ' + H
        + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n');
      putRaw(jpg);
      put('\nendstream\nendobj\n');
    }
    var totalObj = 2 + n * 3;
    var infoObj = totalObj + 1;
    var producer = 'SW Workbench';
    obj(infoObj, '<< /Producer (' + producer + ') /Creator (' + producer + ') >>');

    var xrefAt = len;
    var size = infoObj + 1;
    put('xref\n0 ' + size + '\n0000000000 65535 f \n');
    for (var k = 1; k < size; k++) {
      var off = String(offsets[k] || 0);
      while (off.length < 10) off = '0' + off;
      put(off + ' 00000 n \n');
    }
    put('trailer\n<< /Size ' + size + ' /Root 1 0 R /Info ' + infoObj + ' 0 R >>\nstartxref\n' + xrefAt + '\n%%EOF\n');

    var out = new Uint8Array(len), p = 0;
    chunks.forEach(function (c) { out.set(c, p); p += c.length; });
    return out;
  }

  function pdfBlob(opts) {
    return renderPages(opts || {}).then(function (r) {
      var u8 = buildPdf(r, opts);
      return { blob: new Blob([u8], { type: 'application/pdf' }), pages: r.pages, truncated: r.truncated };
    });
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) { }
      URL.revokeObjectURL(url);
    }, 5000);
  }

  /** 电脑「另存为」：优先系统保存对话框，失败/不支持则普通下载 */
  function saveAs(blob, filename, mime) {
    mime = mime || 'application/pdf';
    if (typeof window !== 'undefined' && window.showSaveFilePicker) {
      var ext = (String(filename).match(/\.[^.]+$/) || ['.pdf'])[0];
      var types = [{ description: '文件', accept: {} }];
      types[0].accept[mime] = [ext];
      return window.showSaveFilePicker({ suggestedName: filename, types: types }).then(function (handle) {
        return handle.createWritable().then(function (w) {
          return w.write(blob).then(function () { return w.close(); });
        }).then(function () { return 'saved'; });
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        download(blob, filename); return 'downloaded';
      });
    }
    download(blob, filename);
    return Promise.resolve('downloaded');
  }

  function makeFile(blob, filename) {
    try { return new File([blob], filename, { type: blob.type || 'application/pdf' }); }
    catch (e) {
      var f = new Blob([blob], { type: blob.type || 'application/pdf' });
      try { f.name = filename; } catch (e2) { }
      return f;
    }
  }
  function canShareFiles() {
    return typeof navigator !== 'undefined' && navigator.share && navigator.canShare;
  }
  /** 分享到其它 APP：文件优先 → 文本 → 回退下载 */
  function share(blob, filename, title, text) {
    var file = makeFile(blob, filename);
    if (canShareFiles()) {
      var ok = false;
      try { ok = navigator.canShare({ files: [file] }); } catch (e) { }
      if (ok) {
        return navigator.share({ files: [file], title: title || filename, text: text || '' })
          .then(function () { return 'file'; })
          .catch(function (e) { return e && e.name === 'AbortError' ? 'cancelled' : 'failed'; });
      }
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      return navigator.share({ title: title || filename, text: (text || '').slice(0, 4000) || title || filename })
        .then(function () { return 'text'; })
        .catch(function (e) {
          if (e && e.name === 'AbortError') return 'cancelled';
          download(blob, filename); return 'downloaded';
        });
    }
    download(blob, filename);
    return Promise.resolve('downloaded');
  }

  /** 统一入口：mode = download | saveAs | share */
  function exportPdf(opts) {
    opts = opts || {};
    var name = opts.filename || ((opts.title || '作品').replace(/[\\/:*?"<>|]/g, '_') + '.pdf');
    var ready = opts.blob ? Promise.resolve({ blob: opts.blob, pages: opts.pages || 0, truncated: false }) : pdfBlob(opts);
    return ready.then(function (r) {
      var mode = opts.mode || 'download';
      var title = opts.title || name;
      var text = opts.text || '';
      var action = mode === 'saveAs' ? saveAs(r.blob, name)
        : mode === 'share' ? share(r.blob, name, title, text)
          : (download(r.blob, name), Promise.resolve('downloaded'));
      return Promise.resolve(action).then(function (status) {
        return { status: status, blob: r.blob, pages: r.pages, truncated: r.truncated, filename: name };
      });
    });
  }

  /* ============ 三页共用：下载 / 另存为 / 分享 选择面板 ============ */
  var UI = {
    zh: {
      title: '📕 PDF · 下载 / 另存为 / 分享',
      mobile: '⬇ 下载 PDF（手机存到「文件」）',
      desktop: '💾 另存为 PDF（电脑选位置）',
      share: '🔗 分享 PDF 到其它 APP',
      ready: '选一个去向 · 生成后即可保存或分享',
      preparing: '正在排版…',
      done: '✓ 已完成',
      cancelled: '已取消',
      failed: '未完成，已改为下载',
      pages: '页',
      truncated: '（篇幅较长，已截取前 {n} 页）',
      hint: 'PDF 为排版好的图文页，可直接下载到手机「文件」、电脑另存为，或分享到其它 APP；文字如需复制请用 TXT / Markdown。生成较大作品时会显示进度。'
    },
    en: {
      title: '📕 PDF · Download / Save As / Share',
      mobile: '⬇ Download PDF (to Files on mobile)',
      desktop: '💾 Save As PDF (choose location on PC)',
      share: '🔗 Share PDF to other apps',
      ready: 'Pick a destination · save or share once ready',
      preparing: 'Laying out pages…',
      done: '✓ Done',
      cancelled: 'Cancelled',
      failed: 'Failed, switched to download',
      pages: 'pages',
      truncated: '(long book, capped at {n} pages)',
      hint: 'PDF pages are laid-out images: save to Files on mobile, Save As on desktop, or share to other apps. Use TXT / Markdown for selectable text. Progress is shown for large books.'
    },
    ja: {
      title: '📕 PDF · 保存 / 名前保存 / 共有',
      mobile: '⬇ PDF を保存（スマホの「ファイル」へ）',
      desktop: '💾 名前を付けて PDF 保存（PC で場所を選択）',
      share: '🔗 PDF を他アプリへ共有',
      ready: '保存先を選択 · 生成後に保存・共有できます',
      preparing: 'レイアウト中…',
      done: '✓ 完了',
      cancelled: 'キャンセル',
      failed: '失敗したため保存に切替',
      pages: 'ページ',
      truncated: '（長編のため先頭 {n} ページまで）',
      hint: 'PDF はレイアウト済み画像ページです。スマホの「ファイル」へ保存、PC で名前を付けて保存、他アプリへ共有できます。文字をコピーする場合は TXT / Markdown をどうぞ。長編では進捗を表示します。'
    }
  };
  function uiLang() { return (root.SWLang && root.SWLang.get) ? root.SWLang.get() : 'zh'; }
  function L(k) { var d = UI[uiLang()] || UI.zh; return d[k] || UI.zh[k] || k; }

  var PANEL_CSS = [
    '.sw-pdf-panel{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;padding:18px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}',
    '.sw-pdf-panel.show{display:flex}',
    '.sw-pdf-mask{position:absolute;inset:0;background:rgba(20,16,12,.55)}',
    '.sw-pdf-box{position:relative;width:min(420px,100%);max-height:88vh;overflow:auto;background:#fffdf8;border:1px solid #d8cbb2;border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.35);padding:20px;color:#2b2117}',
    '.sw-pdf-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:15px;letter-spacing:.5px}',
    '.sw-pdf-x{border:0;background:transparent;font-size:17px;cursor:pointer;color:#8a7a64;padding:2px 6px}',
    '.sw-pdf-name{margin-top:12px;font-size:13px;font-weight:600;color:#a82a2a;word-break:break-all}',
    '.sw-pdf-hint{margin-top:10px;font-size:12px;line-height:1.8;color:#6b5c48}',
    '.sw-pdf-btns{display:grid;gap:9px;margin-top:16px}',
    '.sw-pdf-btns button{border:1px solid #d8cbb2;background:#f5eee0;color:#2b2117;padding:11px 12px;border-radius:6px;font-size:13px;cursor:pointer;text-align:left;letter-spacing:.3px}',
    '.sw-pdf-btns button:hover{background:#a82a2a;color:#fff;border-color:#a82a2a}',
    '.sw-pdf-btns button[data-mode="download"]{background:#a82a2a;color:#fff;border-color:#a82a2a}',
    '.sw-pdf-prog{height:5px;background:#eee3d0;border-radius:3px;overflow:hidden;margin-top:14px}',
    '.sw-pdf-prog i{display:block;height:100%;width:0;background:#a82a2a;transition:width .18s}',
    '.sw-pdf-msg{margin-top:9px;font-size:12px;color:#5c4a36;min-height:18px;line-height:1.5;word-break:break-all}'
  ].join('\n');

  function ensurePanel() {
    if (typeof document === 'undefined') return null;
    var p = document.getElementById('swPdfPanel');
    if (p) return p;
    var st = document.createElement('style');
    st.id = 'swPdfCss'; st.textContent = PANEL_CSS;
    document.head.appendChild(st);
    p = document.createElement('div');
    p.id = 'swPdfPanel'; p.className = 'sw-pdf-panel';
    p.innerHTML =
      '<div class="sw-pdf-mask" data-act="close"></div>' +
      '<div class="sw-pdf-box" role="dialog" aria-modal="true">' +
        '<div class="sw-pdf-hd"><b data-role="title"></b>' +
        '<button type="button" class="sw-pdf-x" data-act="close" aria-label="Close">✕</button></div>' +
        '<div class="sw-pdf-name" data-role="name"></div>' +
        '<div class="sw-pdf-hint" data-role="hint"></div>' +
        '<div class="sw-pdf-btns">' +
          '<button type="button" data-mode="download"></button>' +
          '<button type="button" data-mode="saveAs"></button>' +
          '<button type="button" data-mode="share"></button>' +
        '</div>' +
        '<div class="sw-pdf-prog"><i data-role="bar"></i></div>' +
        '<div class="sw-pdf-msg" data-role="msg"></div>' +
      '</div>';
    document.body.appendChild(p);
    p.addEventListener('click', function (e) {
      var t = e.target; if (!t) return;
      var act = t.getAttribute && t.getAttribute('data-act');
      if (act === 'close') { p.classList.remove('show'); return; }
      var b = t.closest ? t.closest('button[data-mode]') : null;
      if (b) run(p, b.getAttribute('data-mode'));
    });
    return p;
  }

  function setMsg(p, msg, ratio) {
    var m = p.querySelector('[data-role="msg"]');
    var bar = p.querySelector('[data-role="bar"]');
    if (m) m.textContent = msg;
    if (bar) bar.style.width = Math.round((ratio || 0) * 100) + '%';
  }
  function run(p, mode) {
    var box = p.querySelector('.sw-pdf-box');
    var o = box._opts;
    if (!o || o.busy) return;
    o.busy = true;
    setMsg(p, L('preparing'), 0.02);
    exportPdf({
      title: o.title, text: o.text, author: o.author, subtitle: o.subtitle,
      words: o.words, filename: o.filename, mode: mode,
      onProgress: function (i, total) { setMsg(p, L('preparing') + ' ' + i + ' / ' + total, i / total); }
    }).then(function (r) {
      o.busy = false;
      var s = r.status;
      var msg = s === 'cancelled' ? L('cancelled')
        : s === 'failed' ? L('failed')
          : L('done') + ' · ' + r.pages + ' ' + L('pages') + ' · ' + r.filename;
      if (r.truncated) msg += ' ' + L('truncated').replace('{n}', String(MAX_PAGES));
      setMsg(p, msg, 1);
    }).catch(function (e) {
      o.busy = false;
      setMsg(p, '✕ ' + ((e && e.message) || e), 0);
    });
  }
  /** 打开共用面板；opts: {title,text,author,subtitle,words,filename,hint} */
  function choose(opts) {
    var p = ensurePanel(); if (!p) return null;
    var o = opts || {};
    p.querySelector('.sw-pdf-box')._opts = o;
    p.querySelector('[data-role="title"]').textContent = L('title');
    p.querySelector('[data-role="name"]').textContent = o.title || '未命名作品';
    p.querySelector('[data-role="hint"]').textContent = o.hint != null ? o.hint : L('hint');
    p.querySelector('[data-mode="download"]').textContent = L('mobile');
    p.querySelector('[data-mode="saveAs"]').textContent = L('desktop');
    p.querySelector('[data-mode="share"]').textContent = L('share');
    setMsg(p, L('ready'), 0);
    p.classList.add('show');
    return p;
  }
  function close() {
    if (typeof document === 'undefined') return;
    var p = document.getElementById('swPdfPanel');
    if (p) p.classList.remove('show');
  }
  if (root.SWLang && root.SWLang.onChange) {
    root.SWLang.onChange(function () {
      if (typeof document === 'undefined') return;
      var p = document.getElementById('swPdfPanel');
      if (!p || !p.classList.contains('show')) return;
      var o = p.querySelector('.sw-pdf-box')._opts || {};
      // 浅拷贝，避免把生成中的 busy 标志带进新面板
      choose({
        title: o.title, text: o.text, author: o.author, subtitle: o.subtitle,
        words: o.words, filename: o.filename, hint: o.hint
      });
    });
  }

  return {
    wrapLines: wrapLines, buildPdf: buildPdf, pdfBlob: pdfBlob,
    download: download, saveAs: saveAs, share: share, canShareFiles: canShareFiles,
    exportPdf: exportPdf, choose: choose, close: close, typeset: typeset,
    A4W: A4W, A4H: A4H, FONT_SIZE: FONT_SIZE, LINE_H: LINE_H,
    MAX_PAGES: MAX_PAGES, PAD_X: PAD_X, PAD_TOP: PAD_TOP, PAD_BOTTOM: PAD_BOTTOM, PW: PW, PH: PH
  };
});
