(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  // 订单状态 → 客户能看懂的说法
  // 「已完成」是发货申请单（发样历史）里的完成状态，对客户口径与「已发货」一致
  var STATE_TEXT = { '待处理': '已提交，待处理', '已确认': '备货中', '已发货': '已发货', '已完成': '已发货', '已取消': '已取消' };
  var STATE_CLASS = { '待处理': 'st-pending', '已确认': 'st-ok', '已发货': 'st-done', '已完成': 'st-done', '已取消': 'st-cancel' };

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

  function timeText(v) {
    return v ? String(v).slice(0, 16).replace('T', ' ') : '';
  }

  // 单张订单卡片：订单号 + 状态 + 需求 +（已发货时）运单信息
  function cardHtml(d) {
    var st = d['状态'] || '';
    var cls = STATE_CLASS[st] || 'st-pending';
    var need = d['产品名称'] || d['样品说明'] || '';
    var qty = d['数量'] ? String(d['数量']) + (d['单位'] || '') : '';
    var html = '<div class="r-card">';
    html += '<div class="r-head"><span>订单 ' + esc(d['订单号'] || '') + '</span><span class="status ' + cls + '">' + esc(STATE_TEXT[st] || st) + '</span></div>';
    html += row('订单类型', d['订单类型']);
    html += row('样品需求', need);
    html += row('数量', qty);
    html += row('收货人', d['收货人']);
    html += row('提交时间', timeText(d['提交时间']));
    if (d['运单号'] || d['承运公司']) {
      html += '<div class="r-sep"></div>';
      html += row('承运公司', d['承运公司']);
      html += row('运单号', d['运单号']);
      html += row('发出地点', d['发出地点']);
      html += row('发货时间', timeText(d['发货时间']));
    } else if (st === '已确认') {
      html += '<p class="r-tip">已备货，等待发出；填写运单号后这里会显示运单信息。</p>';
    } else if (st === '待处理') {
      html += '<p class="r-tip">订单已收到，工作人员将尽快与您确认样品与运费。</p>';
    } else if (st === '已取消') {
      html += '<p class="r-tip">该订单已取消，如有疑问请联系销售人员。</p>';
    }
    html += '</div>';
    return html;
  }

  function query(phone, orderNo) {
    var err = $('err');
    var res = $('result');
    var btn = $('query-btn');
    err.textContent = '';
    if (!phone && !orderNo) { err.textContent = '请输入系统编码或下单手机号'; return; }
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) { err.textContent = '请输入正确的 11 位手机号'; return; }
    btn.disabled = true;
    btn.textContent = '查询中…';
    res.classList.add('hidden');

    var qs = [];
    if (phone) qs.push('phone=' + encodeURIComponent(phone));
    if (orderNo) qs.push('no=' + encodeURIComponent(orderNo));
    fetch('/api/public/my-orders?' + qs.join('&'))
      .then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, data: d }; });
      })
      .then(function (out) {
        btn.disabled = false;
        btn.textContent = '查询';
        if (!out.ok) { err.textContent = out.data.error || '查询失败'; return; }
        var list = (out.data && out.data.orders) || [];
        if (!list.length) {
          res.innerHTML = '<p class="r-tip">' + (orderNo ? '没有查到这个编码，请核对后重试。完整订单号/发样单号可直接查；只记得尾号时请同时填写下单手机号。' : '没有查到该手机号提交的订单，请确认手机号与提交时填写的一致。') + '</p>';
          res.classList.remove('hidden');
          return;
        }
        var html = '<p class="r-count">共 ' + list.length + ' 个订单' + (out.data.count > list.length ? '（仅显示最近 ' + list.length + ' 个）' : '') + '</p>';
        html += list.map(cardHtml).join('');
        res.innerHTML = html;
        res.classList.remove('hidden');
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = '查询';
        err.textContent = '网络异常，请稍后重试';
      });
  }

  $('query-form').addEventListener('submit', function (e) {
    e.preventDefault();
    query($('phone').value.trim(), $('order-no').value.trim());
  });

  // 从主页 / 提交成功页带 ?phone= 或 ?no= 进来时自动查询
  (function autoQuery() {
    var params = new URLSearchParams(location.search);
    var phone = (params.get('phone') || '').replace(/\D/g, '').slice(0, 11);
    var no = (params.get('no') || params.get('orderNo') || '').trim();
    if (!phone && !no) return;
    if (phone) $('phone').value = phone;
    if (no) $('order-no').value = no;
    query(phone, no);
  })();
})();
