/* Danh sách sản phẩm Tiếp thị liên kết - Tự động đồng bộ từ Google Sheets */
(function () {
  var DEF = {
    sheet: '',
    sheetName: '',
    refreshSec: 30,
    cache: true,
    siteTitle: 'Danh Sách Sản Phẩm',
    siteSubtitle: 'Chọn sản phẩm và bấm vào sàn tương ứng để xem chi tiết hoặc đặt mua.',
    credit: '',
    reportText: '',
    reportUrl: ''
  };
  var CFG = Object.assign({}, DEF, window.SHOP_CFG || {});

  var $ = function (id) { return document.getElementById(id); };
  if (!$('shop-app')) { return; }

  var items = [], cat = '', plat = '', q = '';
  var timer, sig = '', inflight = false, lastFetch = 0, cbSeq = 0;

  var PLATFORMS = [
    { key: 'shopee', label: 'Shopee', cls: 'shop-buy-shopee' },
    { key: 'tiktok', label: 'TikTok Shop', cls: 'shop-buy-tiktok' },
    { key: 'lazada', label: 'Lazada', cls: 'shop-buy-lazada' },
    { key: 'tiki',   label: 'Tiki', cls: 'shop-buy-tiki' },
    { key: 'other',  label: 'Mua ngay', cls: 'shop-buy-other' }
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
  function formatPrice(v) {
    var s = clean(v);
    if (!s) { return ''; }
    if (/^\d[\d.,\s]*$/.test(s)) {
      var n = parseInt(s.replace(/[^\d]/g, ''), 10);
      if (!isNaN(n) && n > 0) { return n.toLocaleString('vi-VN') + '₫'; }
    }
    return s;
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
      var title = pick(obj, ['ten', 'tenhang', 'tensanpham', 'sanpham', 'name', 'title', 'product']);
      if (title && normKey(title) !== 'ten' && normKey(title) !== 'tenhang' && normKey(title) !== 'name') {
        out.push(obj);
      }
    }
    return out;
  }

  function normalize(rawList) {
    return rawList.map(function (c) {
      var name = clean(pick(c, ['ten', 'tenhang', 'tensanpham', 'sanpham', 'name', 'title', 'product']));
      var info = clean(pick(c, ['thongtin', 'mota', 'quycach', 'ghichu', 'info', 'desc', 'note']));
      var category = clean(pick(c, ['danhmuc', 'nhom', 'loai', 'category', 'tags', 'tag']));
      var price = formatPrice(pick(c, ['gia', 'giathamkhao', 'price']));

      var links = {
        shopee: safeUrl(pick(c, ['shopee', 'linkshopee'])),
        tiktok: safeUrl(pick(c, ['tiktok', 'tiktokshop', 'linktiktok'])),
        lazada: safeUrl(pick(c, ['lazada', 'linklazada'])),
        tiki:   safeUrl(pick(c, ['tiki', 'linktiki'])),
        other:  safeUrl(pick(c, ['khac', 'linkkhac', 'url', 'link', 'other']))
      };
      var availPlats = PLATFORMS.filter(function (p) { return !!links[p.key]; }).map(function (p) { return p.key; });
      var primaryUrl = availPlats.length ? links[availPlats[0]] : '';

      return {
        name: name,
        info: info,
        cat: category,
        catKey: category.toLowerCase(),
        price: price,
        links: links,
        plats: availPlats,
        primaryUrl: primaryUrl,
        hay: normKey([name, info, category, availPlats.join(' ')].join(' '))
      };
    });
  }

  function sigOf(list) {
    return list.map(function (r) {
      return [r.name, r.info, r.cat, r.price,
        r.links.shopee, r.links.tiktok, r.links.lazada, r.links.tiki, r.links.other].join('|');
    }).join('\n');
  }

  function rowHtml(r, hasCat, hasPrice) {
    var nameEl = r.primaryUrl
      ? '<a href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + esc(r.name) + '</a>'
      : esc(r.name);

    var btns = PLATFORMS.filter(function (p) { return !!r.links[p.key]; }).map(function (p) {
      return '<a class="shop-buy ' + p.cls + '" href="' + esc(r.links[p.key]) + '" rel="nofollow sponsored noopener" target="_blank">' +
        esc(p.label) + ' ↗</a>';
    }).join('');

    return '<tr class="shop-row">' +
      '<td class="c-name">' + nameEl + (r.info ? '<div class="c-info">' + esc(r.info) + '</div>' : '') + '</td>' +
      (hasCat ? '<td class="c-cat">' + (r.cat ? '<span>' + esc(r.cat) + '</span>' : '') + '</td>' : '') +
      (hasPrice ? '<td class="c-price">' + esc(r.price) + '</td>' : '') +
      '<td class="c-buy"><div class="shop-links">' + btns + '</div></td>' +
      '</tr>';
  }

  function show(list, fromLive) {
    items = list;
    sig = sigOf(list);
    $('shop-load').hidden = true;
    $('shop-err').hidden = true;

    /* Xây dựng nút lọc Sàn */
    var pSeen = {};
    items.forEach(function (r) { r.plats.forEach(function (k) { pSeen[k] = 1; }); });
    if (plat && !pSeen[plat]) { plat = ''; }
    var pKeys = PLATFORMS.filter(function (p) { return pSeen[p.key]; });
    var pWrap = $('shop-plat-wrap');
    if (pKeys.length > 1) {
      pWrap.hidden = false;
      $('shop-plats').innerHTML = '<button class="shop-chip' + (!plat ? ' on' : '') + '" data-p="" type="button">Tất cả</button>' +
        pKeys.map(function (p) {
          return '<button class="shop-chip' + (plat === p.key ? ' on' : '') + '" data-p="' + p.key + '" type="button">' + esc(p.label) + '</button>';
        }).join('');
    } else {
      pWrap.hidden = true;
    }

    /* Xây dựng nút lọc Danh mục */
    var cSeen = {}, cats = [];
    items.forEach(function (r) {
      if (r.catKey && !cSeen[r.catKey]) { cSeen[r.catKey] = r.cat; cats.push({ k: r.catKey, label: r.cat }); }
    });
    if (cat && !cSeen[cat]) { cat = ''; }
    var cWrap = $('shop-cat-wrap');
    if (cats.length) {
      cWrap.hidden = false;
      $('shop-cats').innerHTML = '<button class="shop-chip' + (!cat ? ' on' : '') + '" data-c="" type="button">Tất cả</button>' +
        cats.map(function (c) {
          return '<button class="shop-chip' + (cat === c.k ? ' on' : '') + '" data-c="' + esc(c.k) + '" type="button">' + esc(c.label) + '</button>';
        }).join('');
    } else {
      cWrap.hidden = true;
    }

    $('shop-count').textContent = items.length;
    render();
    if (fromLive) { updateSyncTime(); }
  }

  function render() {
    var hasCat = items.some(function (r) { return !!r.cat; });
    var hasPrice = items.some(function (r) { return !!r.price; });
    $('th-cat').hidden = !hasCat;
    $('th-price').hidden = !hasPrice;

    var kq = normKey(q);
    var filtered = items.filter(function (r) {
      if (plat && r.plats.indexOf(plat) < 0) { return false; }
      if (cat && r.catKey !== cat) { return false; }
      if (kq && r.hay.indexOf(kq) < 0) { return false; }
      return true;
    });

    $('shop-body').innerHTML = filtered.map(function (r) { return rowHtml(r, hasCat, hasPrice); }).join('');
    $('shop-empty').hidden = filtered.length > 0 || !items.length;

    var pBtns = $('shop-plats').getElementsByTagName('button');
    for (var i = 0; i < pBtns.length; i++) {
      pBtns[i].className = 'shop-chip' + (pBtns[i].getAttribute('data-p') === plat ? ' on' : '');
    }
    var cBtns = $('shop-cats').getElementsByTagName('button');
    for (var j = 0; j < cBtns.length; j++) {
      cBtns[j].className = 'shop-chip' + (cBtns[j].getAttribute('data-c') === cat ? ' on' : '');
    }
  }

  function updateSyncTime() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    $('shop-sync').textContent = 'Đồng bộ tự động từ Google Sheets · Cập nhật lúc ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function fail(why) {
    if (items.length) { return; }
    $('shop-load').hidden = true;
    $('shop-err').hidden = false;
    $('shop-err').textContent = 'Không thể tải dữ liệu từ Google Sheets. Hãy kiểm tra link và bật quyền "Bất kỳ ai có đường liên kết đều có thể xem".' +
      (why ? ' (' + why + ')' : '');
  }

  var info = parseSheetUrl(CFG.sheet);
  var cacheKey = info ? ('shop_gs_' + info.id + '_' + (CFG.sheetName || info.gid)) : '';

  /* Tải dữ liệu trực tiếp từ Google Sheets (JSONP, chống cache) */
  function fetchSheet(force) {
    if (!info) { fail('Link Google Sheets chưa hợp lệ'); return; }
    if (inflight) { return; }
    var now = Date.now();
    if (!force && (now - lastFetch) < 5000) { return; }

    inflight = true;
    lastFetch = now;
    var cbName = '_shopGsCb_' + (++cbSeq);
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
        if (!next.length) { fail('Sheet chưa có dữ liệu tên hàng hợp lệ'); return; }
        if (CFG.cache && cacheKey) {
          try { localStorage.setItem(cacheKey, JSON.stringify(raw)); } catch (e) {}
        }
        if (sigOf(next) !== sig) {
          show(next, true);
        } else {
          $('shop-load').hidden = true;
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

  /* ----- Khởi tạo ----- */
  if (CFG.siteTitle) { $('shop-title-text').textContent = CFG.siteTitle; }
  if (CFG.siteSubtitle) { $('shop-sub').textContent = CFG.siteSubtitle; }
  if (CFG.credit) { $('shop-credit').textContent = CFG.credit; }
  if (CFG.reportUrl && (safeUrl(CFG.reportUrl) || /^mailto:/i.test(CFG.reportUrl))) {
    $('shop-report').innerHTML = '<a href="' + esc(CFG.reportUrl) + '">' + esc(CFG.reportText || 'Liên hệ / Báo lỗi link') + '</a>';
  }

  $('shop-q').addEventListener('input', function (e) {
    var v = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(function () { q = v; render(); }, 50);
  });
  $('shop-clear').addEventListener('click', function () {
    q = ''; cat = ''; plat = '';
    $('shop-q').value = '';
    render();
    $('shop-q').focus();
  });
  $('shop-plats').addEventListener('click', function (e) {
    if (e.target && e.target.hasAttribute('data-p')) {
      var p = e.target.getAttribute('data-p');
      plat = (plat === p && p !== '') ? '' : p;
      render();
    }
  });
  $('shop-cats').addEventListener('click', function (e) {
    if (e.target && e.target.hasAttribute('data-c')) {
      var c = e.target.getAttribute('data-c');
      cat = (cat === c && c !== '') ? '' : c;
      render();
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
