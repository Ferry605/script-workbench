/* 文稿检查编辑器专用：返回上一页、文笔体检、开场/收束卡
 * 依赖：sw-lang.js（三语）、sentence-bank.js（SENT）、editor.html 内的 $ / editor / toast
 * 零依赖、不联网，纯本机运行。
 */
(function () {
  'use strict';

  /* ===== 返回上一页：按钮 + Alt+← 快捷键 ===== */
  function goBack() {
    var sameOrigin = document.referrer && document.referrer.indexOf(location.origin + '/') === 0;
    if (sameOrigin && history.length > 1) { history.back(); return; }
    location.href = './index.html';
  }
  window.goBack = goBack;
  document.addEventListener('keydown', function (e) {
    if (e.altKey && (e.key === 'ArrowLeft' || e.keyCode === 37)) {
      e.preventDefault();
      goBack();
    }
  });

  /* ===== 文笔体检 / 开场收束卡 ===== */
  var styleReportText = '';

  function escHtml(s) {
    var d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }
  function styleRow(label, value, level) {
    var color = level === 'ok' ? '#4ade80' : level === 'warn' ? '#fbbf24' : '#f87171';
    return '<div style="display:flex;gap:10px;padding:8px 10px;margin-bottom:6px;background:#0f3460;border-radius:6px;font-size:12px;line-height:1.7">'
      + '<span style="color:' + color + ';font-weight:700;min-width:104px;flex-shrink:0">' + escHtml(label) + '</span>'
      + '<span style="word-break:break-all">' + escHtml(value) + '</span></div>';
  }

  function nextPlanCard() { showStyleReport('plan'); }

  function showStyleReport(kind) {
    if (typeof SENT === 'undefined') { toast('体检模块未载入'); return; }
    var L = window.SWLang, rows = [], lines = [], html = '';
    if (kind === 'plan') {
      $('styleModalTitle').textContent = L ? L.t('planCard') : '🎴 开场 / 收束卡';
      var card = SENT.plan({});
      rows = [
        ['开场卡', card.opening_type + '：' + card.opening, 'ok'],
        ['收束卡', card.ending_type + '：' + card.ending, 'ok'],
        ['呼应条款', card.echo, 'ok'],
        ['句式配额', '同一句式连用 ≤2 次；短句 ≥30%，长句 ≤15%，最长 ≤40 字；连续两句不许同以「他/她/我」开头。', 'warn'],
        ['禁止', '开场不写天气与抒情；结尾不总结、不升华、不解释反转。', 'warn']
      ];
      lines = rows.map(function (r) { return '【' + r[0] + '】' + r[1]; });
      lines.push('', '按卡片写：第一句用开场卡给的句子，最后一句用收束卡给的句子，中间所有段落为呼应条款服务。');
      html = rows.map(function (r) { return styleRow(r[0], r[1], r[2]); }).join('')
        + '<div style="margin-top:12px;text-align:right"><button class="fix-btn" onclick="nextPlanCard()">🎲 换一组</button></div>';
    } else {
      if (!editor.value.trim()) { toast('请先输入或加载内容'); return; }
      $('styleModalTitle').textContent = L ? L.t('styleCheck') : '📝 文笔体检';
      var text = editor.value, st = SENT.stiffness(text), rp = SENT.repeats(text, 9);
      lines.push('文笔体检 · 共 ' + st.sentences + ' 句，得分 ' + st.score + ' / 100');
      lines.push('合格线：9 字重复短语 ≤1；最长句 ≤40 字；长句 ≤15%；短句 ≥30%；「的」密度 ≤4.5%；书面连接词 0。');
      html = styleRow('总评', '得分 ' + st.score + ' / 100 · ' + st.sentences + ' 句', st.score >= 70 ? 'ok' : 'warn');
      if (!st.issues.length) html += styleRow('生硬指标', '未发现书面词、长句过多或「的」密度超标', 'ok');
      st.issues.forEach(function (it) {
        html += styleRow(it.type, (it.count ? it.count + ' 处 ' : '') + (it.value || '') + (it.samples ? '：' + it.samples.join('、') : ''), 'warn');
        lines.push(it.type + '：' + (it.count || it.value || '') + (it.samples ? '（' + it.samples.join('、') + '）' : ''));
      });
      var rep = rp.length ? rp.slice(0, 6).map(function (x) { return x.phrase + '×' + x.count; }).join('、') : '0 处';
      html += styleRow('9 字重复短语', rep + (rp.length > 6 ? ' …' : ''), rp.length > 1 ? 'warn' : 'ok');
      lines.push('9 字重复短语：' + rep);
      lines.push('', '【七条整改】一句只给一个新信息；名词化还原成动词；删掉「因此/然而/此外/从而」；台词口语化；一个名词前最多一个修饰语；每 3 句至少一个身体或空间参照；需回读才懂的句子重写。');
      html += '<div style="margin-top:10px;padding:10px;background:#0f3460;border-radius:6px;font-size:11px;line-height:1.9;color:#aaa">'
        + escHtml(lines[lines.length - 1]) + '</div>';
    }
    styleReportText = lines.join('\n');
    $('styleResults').innerHTML = html;
    $('styleModal').classList.add('show');
  }

  function copyStyleReport() {
    if (!styleReportText) { toast('没有报告'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(styleReportText).then(
        function () { toast('已复制报告'); },
        function () { toast('复制失败'); }
      );
    } else { toast('浏览器不支持复制'); }
  }

  window.showStyleReport = showStyleReport;
  window.nextPlanCard = nextPlanCard;
  window.copyStyleReport = copyStyleReport;
})();
