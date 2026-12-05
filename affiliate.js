/* Affiliate Deals - Live Google Sheets Auto-Sync Engine */
(function () {
  var DEF = {
    sheet: '',
    sheetName: '',
    refreshSec: 30,
    cache: true,
    siteTitle: 'Săn Deal & Mã Giảm Giá',
    siteSubtitle: 'Tổng hợp sản phẩm chọn lọc từ Shopee, TikTok Shop, Lazada, Tiki.',
    credit: '',
    reportText: '',
    reportUrl: ''
  };
  var CFG = Object.assign({}, DEF, window.AFF_CFG || {});

  var $ = function (id) { return document.getElementById(id); };
  if (!$('aff-app')) { return; }

  var items = [], cat = '', plat = '', q = '', sortBy = 'default';
  var timer, sig = '', inflight = false, lastFetch = 0, cbSeq = 0;

  var PLATFORMS = [
    { key: 'shopee', label: 'Shopee', cls: 'aff-buy-shopee' },
    { key: 'tiktok', label: 'TikTok Shop', cls: 'aff-buy-tiktok' },
    { key: 'lazada', label: 'Lazada', cls: 'aff-buy-lazada' },
    { key: 'tiki',   label: 'Tiki', cls: 'aff-buy-tiki' },
    { key: 'other',  label: 'Mua ngay', cls: 'aff-buy-other' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clean(v) {
    v = String(v == null ? '' : v).replace(/^\s+|\s+$/g, '');
    return (v === '-' || v === '—') ? '' : v;
  }
  function safeUrl(u) {
    u = clean(u);
    return /^https?:\/\//i.test(u) ? u : '';
  }
  function normKey(s) {
    return String(s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }
  function parsePrice(v) {
    var s = clean(v);
    if (!s) { return { num: 0, text: '' }; }
    var digits = s.replace(/[^\d]/g, '');
    var n = digits ? parseInt(digits, 10) : 0;
    if (!n) { return { num: 0, text: s }; }
    return { num: n, text: n.toLocaleString('vi-VN') + '₫' };
  }

  /* Tách ID và GID từ mọi định dạng URL của Google Sheets */
  function parseSheetUrl(u) {
    var mId = String(u || '').match(/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
    if (!mId) { return null; }
    var mGid = String(u || '').match(/[?#&]gid=(\d+)/i);
    return { id: mId[1], gid: mGid ? mGid[1] : '0' };
  }

  function cellVal(cell) {
    if (!cell) { return ''; }
    var v = (cell.f != null && cell.f !== '') ? cell.f : (cell.v != null ? cell.v : '');
    if (v instanceof Array) { v = v.join(''); }
    return (typeof v === 'object') ? '' : String(v).replace(/^\s+|\s+$/g, '');
  }

  function pick(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (obj[keys[i]] != null && obj[keys[i]] !== '') { return obj[keys[i]]; }
    }
    return '';
  }

  function gvizToRaw(res) {
    if (!res || res.status === 'error' || !res.table || !res.table.cols) {
      var msg = (res && res.errors && res.errors[0] && res.errors[0].detailed_message) || 'Phản hồi Google Sheets không hợp lệ';
      throw new Error(msg);
    }
    var cols = res.table.cols;
    var rawRows = res.table.rows || [];
    var hasLabels = cols.some(function (c) { return c && c.label && String(c.label).trim() !== ''; });
    var headers = [], startIdx = 0;

    if (hasLabels) {
      headers = cols.map(function (c, i) { return normKey(c.label || c.id || ('col' + i)); });
    } else if (rawRows.length) {
      headers = (rawRows[0].c || []).map(function (c, i) { return normKey(cellVal(c) || ('col' + i)); });
      startIdx = 1;
    }

    var out = [];
    for (var i = startIdx; i < rawRows.length; i++) {
      var cells = (rawRows[i] && rawRows[i].c) || [];
      var obj = {};
      for (var j = 0; j < headers.length; j++) {
        if (headers[j]) { obj[headers[j]] = cellVal(cells[j]); }
      }
      var title = pick(obj, ['ten', 'tensanpham', 'sanpham', 'name', 'title', 'product']);
      if (title && normKey(title) !== 'ten' && normKey(title) !== 'name') {
        out.push(obj);
      }
    }
    return out;
  }

  function normalize(rawList) {
    return rawList.map(function (c, idx) {
      var name = clean(pick(c, ['ten', 'tensanpham', 'sanpham', 'name', 'title', 'product']));
      var img = safeUrl(pick(c, ['anh', 'hinhanh', 'hinh', 'image', 'img', 'thumbnail']));
      var pNow = parsePrice(pick(c, ['gia', 'giaban', 'price', 'saleprice']));
      var pOld = parsePrice(pick(c, ['giagoc', 'oldprice', 'originalprice', 'giacu']));
      var discount = (pOld.num > pNow.num && pNow.num > 0) ? Math.round((1 - pNow.num / pOld.num) * 100) : 0;
      var category = clean(pick(c, ['danhmuc', 'nhom', 'category', 'tags', 'tag']));
      var badge = clean(pick(c, ['noibat', 'nhan', 'badge', 'hot']));
      var voucher = clean(pick(c, ['voucher', 'magiamgia', 'code', 'ma']));
      var desc = clean(pick(c, ['mota', 'ghichu', 'desc', 'description', 'note']));
      var updated = clean(pick(c, ['capnhat', 'ngay', 'updated', 'date']));

      var links = {
        shopee: safeUrl(pick(c, ['shopee', 'linkshopee'])),
        tiktok: safeUrl(pick(c, ['tiktok', 'tiktokshop', 'linktiktok'])),
        lazada: safeUrl(pick(c, ['lazada', 'linklazada'])),
        tiki:   safeUrl(pick(c, ['tiki', 'linktiki'])),
        other:  safeUrl(pick(c, ['khac', 'linkkhac', 'url', 'link', 'other']))
      };
      var availPlats = PLATFORMS.filter(function (p) { return !!links[p.key]; }).map(function (p) { return p.key; });

      return {
        idx: idx,
        name: name,
        img: img,
        priceNum: pNow.num,
        priceText: pNow.text,
        oldText: pOld.num > pNow.num ? pOld.text : '',
        discount: discount,
        cat: category,
        catKey: category.toLowerCase(),
        badge: badge,
        voucher: voucher,
        desc: desc,
        updated: updated,
        links: links,
        plats: availPlats,
        hay: normKey([name, category, badge, voucher, desc, availPlats.join(' ')].join(' '))
      };
    });
  }

  function sigOf(list) {
    return list.map(function (r) {
      return [r.name, r.img, r.priceText, r.oldText, r.cat, r.badge, r.voucher, r.desc, r.updated,
        r.links.shopee, r.links.tiktok, r.links.lazada, r.links.tiki, r.links.other].join('|');
    }).join('\n');
  }

  function cardHtml(r) {
    var thumb = '';
    if (r.img) {
      thumb = '<div class="aff-thumb">' +
        '<img alt="' + esc(r.name) + '" decoding="async" loading="lazy" src="' + esc(r.img) + '"/>' +
        '<div class="aff-badges">' +
          (r.badge ? '<span class="aff-badge">' + esc(r.badge) + '</span>' : '') +
          (r.discount > 0 ? '<span class="aff-badge aff-badge-off">-' + r.discount + '%</span>' : '') +
        '</div></div>';
    }

    var meta = '';
    if (r.cat || r.updated || (!r.img && r.badge)) {
      meta = '<div class="aff-meta">' +
        (r.cat ? '<span class="aff-cat">' + esc(r.cat) + '</span>' : '<span></span>') +
        (!r.img && r.badge ? '<span class="aff-badge">' + esc(r.badge) + '</span>' :
          (r.updated ? '<span>' + esc(r.updated) + '</span>' : '')) +
        '</div>';
    }

    var priceHtml = '';
    if (r.priceText || r.oldText) {
      priceHtml = '<div class="aff-price-row">' +
        (r.priceText ? '<span class="aff-price">' + esc(r.priceText) + '</span>' : '') +
        (r.oldText ? '<span class="aff-old">' + esc(r.oldText) + '</span>' : '') +
        (!r.img && r.discount > 0 ? '<span class="aff-off-inline">-' + r.discount + '%</span>' : '') +
        '</div>';
    }

    var voucherHtml = r.voucher
      ? '<div class="aff-voucher"><span>Mã: <code>' + esc(r.voucher) + '</code></span>' +
        '<button class="aff-copy" data-code="' + esc(r.voucher) + '" type="button">Sao chép</button></div>'
      : '';

    var descHtml = '';
    if (r.desc) {
      if (r.desc.length > 90) {
        descHtml = '<p class="aff-desc" data-full="' + esc(r.desc) + '" data-short="' + esc(r.desc.slice(0, 90) + '…') + '">' +
          esc(r.desc.slice(0, 90) + '…') + '</p>' +
          '<button class="aff-more-btn" type="button">Xem thêm ▾</button>';
      } else {
        descHtml = '<p class="aff-desc">' + esc(r.desc) + '</p>';
      }
    }

    var btns = PLATFORMS.filter(function (p) { return !!r.links[p.key]; }).map(function (p) {
      return '<a class="aff-buy ' + p.cls + '" href="' + esc(r.links[p.key]) + '" rel="nofollow sponsored noopener" target="_blank">' +
        esc(p.label) + ' ↗</a>';
    }).join('');

    return '<article class="aff-card">' + thumb + '<div class="aff-body">' +
      meta +
      '<h3 class="aff-title">' + esc(r.name) + '</h3>' +
      priceHtml + voucherHtml + descHtml +
      (btns ? '<div class="aff-links">' + btns + '</div>' : '') +
      '</div></article>';
  }

  function show(list, fromLive) {
    items = list;
    sig = sigOf(list);
    $('aff-load').hidden = true;
    $('aff-err').hidden = true;

    /* Xây dựng danh sách sàn có link */
    var pSeen = {};
    items.forEach(function (r) { r.plats.forEach(function (k) { pSeen[k] = 1; }); });
    if (plat && !pSeen[plat]) { plat = ''; }
    var pBtns = '<button class="aff-chip' + (!plat ? ' on' : '') + '" data-p="" type="button">Tất cả sàn</button>' +
      PLATFORMS.filter(function (p) { return pSeen[p.key]; }).map(function (p) {
        return '<button class="aff-chip' + (plat === p.key ? ' on' : '') + '" data-p="' + p.key + '" type="button">' + esc(p.label) + '</button>';
      }).join('');
    $('aff-plats').innerHTML = pBtns;

    /* Xây dựng danh sách danh mục */
    var cSeen = {}, cats = [];
    items.forEach(function (r) {
      if (r.catKey && !cSeen[r.catKey]) { cSeen[r.catKey] = r.cat; cats.push({ k: r.catKey, label: r.cat }); }
    });
    if (cat && !cSeen[cat]) { cat = ''; }
    var cWrap = $('aff-cat-wrap');
    if (cats.length) {
      cWrap.hidden = false;
      $('aff-cats').innerHTML = '<button class="aff-chip' + (!cat ? ' on' : '') + '" data-c="" type="button">Tất cả</button>' +
        cats.map(function (c) {
          return '<button class="aff-chip' + (cat === c.k ? ' on' : '') + '" data-c="' + esc(c.k) + '" type="button">' + esc(c.label) + '</button>';
        }).join('');
    } else {
      cWrap.hidden = true;
    }

    $('aff-count').textContent = items.length;
    render();
    if (fromLive) { updateSyncTime(); }
  }

  function render() {
    var kq = normKey(q);
    var filtered = items.filter(function (r) {
      if (plat && r.plats.indexOf(plat) < 0) { return false; }
      if (cat && r.catKey !== cat) { return false; }
      if (kq && r.hay.indexOf(kq) < 0) { return false; }
      return true;
    });

    if (sortBy === 'price-asc') {
      filtered.sort(function (a, b) { return (a.priceNum || 9e15) - (b.priceNum || 9e15); });
    } else if (sortBy === 'price-desc') {
      filtered.sort(function (a, b) { return (b.priceNum || 0) - (a.priceNum || 0); });
    } else if (sortBy === 'discount') {
      filtered.sort(function (a, b) { return b.discount - a.discount; });
    }

    $('aff-grid').innerHTML = filtered.map(cardHtml).join('');
    $('aff-empty').hidden = filtered.length > 0 || !items.length;

    /* Cập nhật trạng thái active cho nút lọc */
    var pBtns = $('aff-plats').getElementsByTagName('button');
    for (var i = 0; i < pBtns.length; i++) {
      pBtns[i].className = 'aff-chip' + (pBtns[i].getAttribute('data-p') === plat ? ' on' : '');
    }
    var cBtns = $('aff-cats').getElementsByTagName('button');
    for (var j = 0; j < cBtns.length; j++) {
      cBtns[j].className = 'aff-chip' + (cBtns[j].getAttribute('data-c') === cat ? ' on' : '');
    }
  }

  function updateSyncTime() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    $('aff-sync').textContent = 'Đồng bộ trực tiếp Google Sheets · Cập nhật lúc ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function fail(why) {
    if (items.length) { return; }
    $('aff-load').hidden = true;
    $('aff-err').hidden = false;
    $('aff-err').textContent = 'Không thể tải dữ liệu từ Google Sheets. Hãy kiểm tra link và quyền chia sẻ "Bất kỳ ai có đường liên kết đều có thể xem".' +
      (why ? ' (' + why + ')' : '');
  }

  var info = parseSheetUrl(CFG.sheet);
  var cacheKey = info ? ('aff_gs_' + info.id + '_' + (CFG.sheetName || info.gid)) : '';

  /* Tải trực tiếp từ Google Sheets bằng JSONP (không dính CORS, chống cache) */
  function fetchSheet(force) {
    if (!info) { fail('Link Google Sheets chưa hợp lệ'); return; }
    if (inflight) { return; }
    var now = Date.now();
    if (!force && (now - lastFetch) < 5000) { return; }

    inflight = true;
    lastFetch = now;
    var cbName = '_affGsCb_' + (++cbSeq);
    var head = document.getElementsByTagName('head')[0] || document.documentElement;
    var script = document.createElement('script');
    var done = false;

    function cleanup() {
      if (done) { return; }
      done = true;
      inflight = false;
      clearTimeout(reqTimer);
      if (script.parentNode) { script.parentNode.removeChild(script); }
      try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
    }

    var reqTimer = setTimeout(function () {
      cleanup();
      fail('Quá thời gian kết nối');
    }, 15000);

    window[cbName] = function (res) {
      cleanup();
      try {
        var raw = gvizToRaw(res);
        var next = normalize(raw);
        if (!next.length) { fail('Sheet chưa có dữ liệu sản phẩm hợp lệ'); return; }
        if (CFG.cache && cacheKey) {
          try { localStorage.setItem(cacheKey, JSON.stringify(raw)); } catch (e) {}
        }
        if (sigOf(next) !== sig) {
          show(next, true);
        } else {
          $('aff-load').hidden = true;
          updateSyncTime();
        }
      } catch (e) {
        fail(e && e.message);
      }
    };

    script.onerror = function () {
      cleanup();
      fail('Lỗi mạng hoặc chưa mở quyền xem công khai');
    };

    var params = [
      CFG.sheetName ? ('sheet=' + encodeURIComponent(CFG.sheetName)) : ('gid=' + encodeURIComponent(info.gid)),
      'tq=' + encodeURIComponent('select *'),
      'tqx=' + encodeURIComponent('out:json;responseHandler:' + cbName),
      '_=' + now
    ];
    script.src = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(info.id) + '/gviz/tq?' + params.join('&');
    head.appendChild(script);
  }

  /* ----- Khởi tạo giao diện & sự kiện ----- */
  if (CFG.siteTitle) { $('aff-title-text').textContent = CFG.siteTitle; }
  if (CFG.siteSubtitle) { $('aff-sub').textContent = CFG.siteSubtitle; }
  if (CFG.credit) { $('aff-credit').textContent = CFG.credit; }
  if (CFG.reportUrl && (safeUrl(CFG.reportUrl) || /^mailto:/i.test(CFG.reportUrl))) {
    $('aff-report').innerHTML = '<a href="' + esc(CFG.reportUrl) + '">' + esc(CFG.reportText || 'Liên hệ / Báo lỗi link') + '</a>';
  }

  $('aff-q').addEventListener('input', function (e) {
    var v = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(function () { q = v; render(); }, 60);
  });
  $('aff-sort').addEventListener('change', function (e) {
    sortBy = e.target.value;
    render();
  });
  $('aff-clear').addEventListener('click', function () {
    q = ''; cat = ''; plat = ''; sortBy = 'default';
    $('aff-q').value = '';
    $('aff-sort').value = 'default';
    render();
    $('aff-q').focus();
  });
  $('aff-plats').addEventListener('click', function (e) {
    if (e.target && e.target.hasAttribute('data-p')) {
      var p = e.target.getAttribute('data-p');
      plat = (plat === p && p !== '') ? '' : p;
      render();
    }
  });
  $('aff-cats').addEventListener('click', function (e) {
    if (e.target && e.target.hasAttribute('data-c')) {
      var c = e.target.getAttribute('data-c');
      cat = (cat === c && c !== '') ? '' : c;
      render();
    }
  });

  /* Sao chép mã giảm giá & Mở rộng mô tả */
  $('aff-grid').addEventListener('click', function (e) {
    var t = e.target;
    if (!t) { return; }
    if (t.className === 'aff-copy') {
      var code = t.getAttribute('data-code') || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(function () {});
      } else {
        var ta = document.createElement('textarea');
        ta.value = code;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (err) {}
        document.body.removeChild(ta);
      }
      t.textContent = 'Đã chép ✓';
      setTimeout(function () { t.textContent = 'Sao chép'; }, 1600);
    } else if (t.className === 'aff-more-btn') {
      var p = t.previousSibling;
      if (p && p.className === 'aff-desc') {
        var expanded = t.getAttribute('data-open') === '1';
        p.textContent = expanded ? p.getAttribute('data-short') : p.getAttribute('data-full');
        t.textContent = expanded ? 'Xem thêm ▾' : 'Thu gọn ▴';
        t.setAttribute('data-open', expanded ? '0' : '1');
      }
    }
  });

  /* Hiện nhanh từ cache rồi đồng bộ bản mới từ Google Sheets */
  if (CFG.cache && cacheKey) {
    try {
      var cached = localStorage.getItem(cacheKey);
      if (cached) {
        var parsedCache = normalize(JSON.parse(cached));
        if (parsedCache.length) { show(parsedCache, false); }
      }
    } catch (e) {}
  }

  fetchSheet(true);

  if (CFG.refreshSec > 0) {
    setInterval(function () {
      if (!document.hidden) { fetchSheet(false); }
    }, Math.max(10, CFG.refreshSec) * 1000);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { fetchSheet(false); }
  });
})();
