(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var STATE_TEXT = { '待处理': '待处理', '已确认': '备货中', '已发货': '已发货', '已取消': '已取消' };

  $('phone').addEventListener('input', function (e) {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11);
  });

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function row(label, value) {
    if (!value) return '';
    return '<div class="r-row"><span class="r-label">' + label + '</span><span class="r-value">' + esc(value) + '</span></div>';
  }

  $('query-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var no = $('order-no').value.trim();
    var phone = $('phone').value.trim();
    var err = $('err');
    var res = $('result');
    err.textContent = '';
    if (!no) { err.textContent = '请输入订单号'; return; }
    if (!/^1[3-9]\d{9}$/.test(phone)) { err.textContent = '请输入正确的 11 位手机号'; return; }

    var btn = $('query-btn');
    btn.disabled = true;
    btn.textContent = '查询中…';
    res.classList.add('hidden');

    fetch('/api/public/order-status?no=' + encodeURIComponent(no) + '&phone=' + encodeURIComponent(phone))
      .then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, data: d }; });
      })
      .then(function (out) {
        btn.disabled = false;
        btn.textContent = '查询';
        if (!out.ok) {
          err.textContent = out.data.error || '查询失败';
          return;
        }
        var d = out.data;
        var st = d['状态'] || '';
        var cls = st === '待处理' ? 'st-pending' : (st === '已确认' ? 'st-ok' : (st === '已发货' ? 'st-done' : 'st-cancel'));
        var html = '<div class="r-head"><span>订单 ' + esc(d['订单号']) + '</span>' +
          '<span class="status ' + cls + '">' + esc(STATE_TEXT[st] || st) + '</span></div>';
        html += row('订单类型', d['订单类型']);
        html += row('产品 / 需求', d['产品名称']);
        html += row('数量', d['数量'] ? String(d['数量']) + (d['单位'] || '') : '');
        html += row('提交时间', d['提交时间'] ? String(d['提交时间']).slice(0, 16).replace('T', ' ') : '');
        if (d['承运公司'] || d['运单号']) {
          html += '<div class="r-sep"></div>';
          html += row('承运公司', d['承运公司']);
          html += row('运单号', d['运单号']);
          html += row('发出地点', d['发出地点']);
          html += row('发货时间', d['发货时间'] ? String(d['发货时间']).slice(0, 16).replace('T', ' ') : '');
        } else if (st === '已确认') {
          html += '<p class="r-tip">已备货，等待发货。</p>';
        } else if (st === '待处理') {
          html += '<p class="r-tip">订单已收到，工作人员将尽快与您联系。</p>';
        } else if (st === '已取消') {
          html += '<p class="r-tip">该订单已取消，如有疑问请联系销售人员。</p>';
        }
        res.innerHTML = html;
        res.classList.remove('hidden');
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = '查询';
        err.textContent = '网络异常，请稍后重试';
      });
  });
})();
