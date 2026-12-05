/* Danh sách sản phẩm Tiếp thị liên kết - Tự động đồng bộ Google Sheets (v3) */
(function () {
  var DEF = {
    sheet: '',
    sheetName: '',
    refreshSec: 30,
    cache: true,
    siteTitle: 'Danh Sách Sản Phẩm',
    siteSubtitle: 'Bấm vào tên sản phẩm hoặc biểu tượng nơi mua để chuyển đến trang đặt hàng.',
    credit: '',
    reportText: '',
    reportUrl: ''
  };
  var CFG = Object.assign({}, DEF, window.SHOP_CFG || {});

  var $ = function (id) { return document.getElementById(id); };
  if (!$('shop-app')) { return; }

  var items = [], q = '', fCat = '', fOrigin = '', fBrand = '', fDate = '', fHot = false;
  var timer, sig = '', inflight = false, lastFetch = 0, cbSeq = 0;

  /* Icon SVG nhẹ (có sẵn width/height để hiển thị chuẩn kể cả khi CSS chưa tải kịp) */
  var ICONS = {
    tiktok: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z"/></svg>',
    shopee: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M14.2 12.2c-.4-.4-1.1-.7-2.1-.7-1.2 0-2 .6-2 1.4 0 .9.8 1.2 2.1 1.5 1.3.3 2.1.7 2.1 1.7 0 1-.9 1.7-2.3 1.7-1.1 0-1.9-.4-2.4-.9"/></svg>',
    lazada: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-4.4-9-9.2C1.6 8.3 3.8 5 7.2 5c1.9 0 3.6 1 4.8 2.5C13.2 6 14.9 5 16.8 5c3.4 0 5.6 3.3 4.2 6.8C19 16.6 12 21 12 21Z"/></svg>',
    tiki:   '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14"/><path d="M12 7v11"/></svg>',
    other:  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>'
  };

  var PLATFORMS = [
    { key: 'tiktok', label: 'Mua trên TikTok Shop', cls: 'shop-ico-tiktok' },
    { key: 'shopee', label: 'Mua trên Shopee', cls: 'shop-ico-shopee' },
    { key: 'lazada', label: 'Mua trên Lazada', cls: 'shop-ico-lazada' },
    { key: 'tiki',   label: 'Mua trên Tiki', cls: 'shop-ico-tiki' },
    { key: 'other',  label: 'Mở liên kết khác', cls: 'shop-ico-other' }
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
  /* Chấp nhận cả link có http(s):// lẫn link dán thiếu https:// (vd: shopee.vn/..., vt.tiktok.com/...) */
  function safeUrl(u) {
    u = clean(u);
    if (!u) { return ''; }
    if (/^https?:\/\//i.test(u)) { return u; }
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(u)) { return 'https://' + u; }
    return '';
  }
  /* Trích xuất tất cả URL có trong 1 ô (hỗ trợ trường hợp gộp nhiều link vào 1 cột "Nơi mua") */
  function extractUrls(v) {
    var s = clean(v);
    if (!s) { return []; }
    var direct = safeUrl(s);
    if (direct && !/\s/.test(s)) { return [direct]; }
    var parts = s.split(/[\s,;|\n]+/);
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var u = safeUrl(parts[i]);
      if (u) { out.push(u); }
    }
    return out;
  }
  function detectPlatform(url) {
    var l = url.toLowerCase();
    if (/tiktok\.com|vt\.tiktok|vm\.tiktok/.test(l)) { return 'tiktok'; }
    if (/shopee\.|shp\.ee|s\.shopee/.test(l)) { return 'shopee'; }
    if (/lazada\.|lzd\.co|s\.lazada/.test(l)) { return 'lazada'; }
    if (/tiki\.vn|ti\.ki/.test(l)) { return 'tiki'; }
    return 'other';
  }
  function normKey(s) {
    return String(s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }
  function isHot(v) {
    var s = normKey(v);
    if (!s || s === '0' || s === 'no' || s === 'false' || s === 'khong') { return false; }
    return true;
  }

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

  /* Tìm giá trị theo danh sách tên cột chính xác trước, rồi tìm theo từ khóa chứa trong tên cột */
  function pick(obj, exactKeys, partialKeys) {
    var i, k, keys = Object.keys(obj);
    for (i = 0; i < exactKeys.length; i++) {
      k = exactKeys[i];
      if (obj[k] != null && obj[k] !== '') { return obj[k]; }
    }
    if (partialKeys && partialKeys.length) {
      for (i = 0; i < partialKeys.length; i++) {
        var sub = partialKeys[i];
        for (var j = 0; j < keys.length; j++) {
          if (keys[j].indexOf(sub) >= 0 && obj[keys[j]] != null && obj[keys[j]] !== '') {
            return obj[keys[j]];
          }
        }
      }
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
    var nonEmptyLabels = cols.filter(function (c) { return c && c.label && String(c.label).trim() !== ''; }).length;
    var headers = [], startIdx = 0;

    if (nonEmptyLabels > 0) {
      headers = cols.map(function (c, i) { return normKey(c.label || c.id || ('col' + i)); });
    } else if (rawRows.length) {
      headers = (rawRows[0].c || []).map(function (c, i) { return normKey(cellVal(c) || ('col' + i)); });
      startIdx = 1;
    }

    if (window.console && console.info) {
      console.info('[SHOP] Các cột đọc được từ Google Sheet:', headers);
    }

    var out = [];
    for (var i = startIdx; i < rawRows.length; i++) {
      var cells = (rawRows[i] && rawRows[i].c) || [];
      var obj = {};
      for (var j = 0; j < headers.length; j++) {
        if (headers[j]) { obj[headers[j]] = cellVal(cells[j]); }
      }
      var title = pick(obj, ['tensanpham', 'ten', 'tenhang', 'sanpham', 'name', 'title', 'product'], ['tensanpham', 'tenhang', 'sanpham']);
      if (title && normKey(title) !== 'tensanpham' && normKey(title) !== 'ten' && normKey(title) !== 'tenhang' && normKey(title) !== 'name') {
        out.push(obj);
      }
    }
    return out;
  }

  function normalize(rawList) {
    return rawList.map(function (c) {
      var name = clean(pick(c, ['tensanpham', 'ten', 'tenhang', 'sanpham', 'name', 'title', 'product'], ['tensanpham', 'tenhang', 'sanpham']));
      var img = safeUrl(pick(c, ['hinhanh', 'anh', 'hinh', 'urlhinhanh', 'image', 'img', 'thumbnail'], ['hinhanh', 'hinh', 'image', 'thumb']));
      var brand = clean(pick(c, ['thuonghieu', 'nhanhieu', 'hang', 'hangsx', 'hangsanxuat', 'brand'], ['thuonghieu', 'nhanhieu', 'brand', 'hangsx']));
      var origin = clean(pick(c, ['xuatxu', 'xuatsu', 'noisanxuat', 'nuocsanxuat', 'quocgia', 'origin', 'country'], ['xuatxu', 'xuatsu', 'origin', 'quocgia', 'noisanxuat']));
      var category = clean(pick(c, ['danhmuc', 'nhom', 'loai', 'category', 'tags', 'tag'], ['danhmuc', 'category', 'nhomhang', 'loaihang']));
      var hotRaw = clean(pick(c, ['hottrend', 'hot', 'trend', 'noibat'], ['hottrend', 'trend', 'noibat']));
      var hot = isHot(hotRaw);
      var hotLabel = (hot && ['1', 'x', 'yes', 'true', 'co'].indexOf(normKey(hotRaw)) < 0) ? hotRaw : 'Hot trend';
      var updated = clean(pick(c, ['ngaycapnhat', 'capnhat', 'ngay', 'updated', 'date'], ['ngaycapnhat', 'capnhat', 'updated']));

      var links = {
        tiktok: safeUrl(pick(c, ['tiktok', 'tiktokshop', 'linktiktok', 'urltiktok'], ['tiktok'])),
        shopee: safeUrl(pick(c, ['shopee', 'linkshopee', 'urlshopee'], ['shopee'])),
        lazada: safeUrl(pick(c, ['lazada', 'linklazada', 'urllazada'], ['lazada'])),
        tiki:   safeUrl(pick(c, ['tiki', 'linktiki', 'urltiki'], ['tiki'])),
        other:  safeUrl(pick(c, ['khac', 'urlkhac', 'linkkhac', 'noimuakhac', 'trangkhac', 'website', 'other'], ['khac', 'other', 'website']))
      };

      /* Hỗ trợ thêm trường hợp người dùng dán 1 hoặc nhiều link vào cột chung "Nơi mua" / "Link mua" / "URL" */
      var genericLinks = [];
      Object.keys(c).forEach(function (k) {
        if (k === 'hinhanh' || k === 'anh' || k === 'hinh' || k.indexOf('image') >= 0 || k.indexOf('img') >= 0 || k.indexOf('hinh') >= 0) {
          return;
        }
        if (k === 'noimua' || k === 'linkmua' || k === 'muahang' || k === 'link' || k === 'url' || k.indexOf('noimua') >= 0 || k.indexOf('linkmua') >= 0) {
          genericLinks = genericLinks.concat(extractUrls(c[k]));
        }
      });
      genericLinks.forEach(function (u) {
        var p = detectPlatform(u);
        if (!links[p]) { links[p] = u; }
      });

      /* Mặc định click vào tên sản phẩm sẽ mở URL Khác; nếu trống thì dùng link sàn đầu tiên */
      var primaryUrl = links.other || links.tiktok || links.shopee || links.lazada || links.tiki || '';

      return {
        name: name,
        img: img,
        brand: brand,
        brandKey: brand.toLowerCase(),
        origin: origin,
        originKey: origin.toLowerCase(),
        cat: category,
        catKey: category.toLowerCase(),
        hot: hot,
        hotLabel: hotLabel,
        updated: updated,
        links: links,
        primaryUrl: primaryUrl,
        hay: normKey([name, brand, origin, category, updated, hot ? 'hot trend' : ''].join(' '))
      };
    });
  }

  function sigOf(list) {
    return list.map(function (r) {
      return [r.name, r.img, r.brand, r.origin, r.cat, r.hot ? r.hotLabel : '', r.updated,
        r.links.tiktok, r.links.shopee, r.links.lazada, r.links.tiki, r.links.other].join('|');
    }).join('\n');
  }

  function fillSelect(el, labelAll, entries, currentVal) {
    var html = '<option value="">' + esc(labelAll) + '</option>';
    entries.forEach(function (e) {
      html += '<option value="' + esc(e.k) + '"' + (e.k === currentVal ? ' selected="selected"' : '') + '>' + esc(e.label) + '</option>';
    });
    el.innerHTML = html;
  }

  function uniqueList(list, keyProp, labelProp) {
    var seen = {}, out = [];
    list.forEach(function (r) {
      var k = r[keyProp];
      if (k && !seen[k]) { seen[k] = 1; out.push({ k: k, label: r[labelProp] }); }
    });
    return out;
  }

  function rowHtml(r) {
    var thumbHtml = '';
    if (r.img) {
      var imgTag = '<img alt="' + esc(r.name) + '" decoding="async" loading="lazy" src="' + esc(r.img) + '"/>';
      thumbHtml = r.primaryUrl
        ? '<a class="shop-thumb" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + imgTag + '</a>'
        : '<span class="shop-thumb">' + imgTag + '</span>';
    }

    var nameHtml = r.primaryUrl
      ? '<a class="shop-name" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + esc(r.name) + '</a>'
      : '<span class="shop-name">' + esc(r.name) + '</span>';

    var hotHtml = r.hot ? '<span class="shop-hot">' + esc(r.hotLabel) + '</span>' : '';
    var dateHtml = r.updated ? '<div class="shop-date-sub">Cập nhật: ' + esc(r.updated) + '</div>' : '';

    var iconsHtml = PLATFORMS.filter(function (p) { return !!r.links[p.key]; }).map(function (p) {
      return '<a aria-label="' + esc(p.label) + '" class="shop-ico ' + p.cls + '" href="' + esc(r.links[p.key]) +
        '" rel="nofollow sponsored noopener" target="_blank" title="' + esc(p.label) + '">' + ICONS[p.key] + '</a>';
    }).join('');

    return '<tr class="shop-row">' +
      '<td><div class="c-prod">' + thumbHtml + '<div class="shop-name-wrap">' + nameHtml + hotHtml + dateHtml + '</div></div></td>' +
      '<td class="c-brand' + (r.brand ? '' : ' is-empty') + '">' + (r.brand ? esc(r.brand) : '<span class="c-dash">–</span>') + '</td>' +
      '<td class="c-origin' + (r.origin ? '' : ' is-empty') + '">' + (r.origin ? esc(r.origin) : '<span class="c-dash">–</span>') + '</td>' +
      '<td class="c-cat' + (r.cat ? '' : ' is-empty') + '">' + (r.cat ? '<span>' + esc(r.cat) + '</span>' : '<span class="c-dash">–</span>') + '</td>' +
      '<td class="c-buy">' + (iconsHtml ? '<div class="shop-icons">' + iconsHtml + '</div>' : '<span class="c-dash">–</span>') + '</td>' +
      '</tr>';
  }

  function show(list, fromLive) {
    items = list;
    sig = sigOf(list);
    $('shop-load').hidden = true;
    $('shop-err').hidden = true;

    var cats = uniqueList(items, 'catKey', 'cat').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var origins = uniqueList(items, 'originKey', 'origin').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var brands = uniqueList(items, 'brandKey', 'brand').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var dates = uniqueList(items, 'updated', 'updated');

    if (fCat && !cats.some(function (x) { return x.k === fCat; })) { fCat = ''; }
    if (fOrigin && !origins.some(function (x) { return x.k === fOrigin; })) { fOrigin = ''; }
    if (fBrand && !brands.some(function (x) { return x.k === fBrand; })) { fBrand = ''; }
    if (fDate && !dates.some(function (x) { return x.k === fDate; })) { fDate = ''; }

    fillSelect($('f-cat'), 'Tất cả danh mục', cats, fCat);
    fillSelect($('f-origin'), 'Tất cả xuất xứ', origins, fOrigin);
    fillSelect($('f-brand'), 'Tất cả thương hiệu', brands, fBrand);
    fillSelect($('f-date'), 'Tất cả ngày cập nhật', dates, fDate);

    var hasHot = items.some(function (r) { return r.hot; });
    $('shop-hot-btn').hidden = !hasHot;
    if (!hasHot) { fHot = false; $('shop-hot-btn').className = 'shop-btn shop-btn-hot'; }

    $('shop-count').textContent = items.length;
    render();
    if (fromLive) { updateSyncTime(); }
  }

  function render() {
    var kq = normKey(q);
    var filtered = items.filter(function (r) {
      if (fHot && !r.hot) { return false; }
      if (fCat && r.catKey !== fCat) { return false; }
      if (fOrigin && r.originKey !== fOrigin) { return false; }
      if (fBrand && r.brandKey !== fBrand) { return false; }
      if (fDate && r.updated !== fDate) { return false; }
      if (kq && r.hay.indexOf(kq) < 0) { return false; }
      return true;
    });

    $('shop-body').innerHTML = filtered.map(rowHtml).join('');
    $('shop-empty').hidden = filtered.length > 0 || !items.length;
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
  var cacheKey = info ? ('shop_v3_' + info.id + '_' + (CFG.sheetName || info.gid)) : '';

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
        if (!next.length) { fail('Sheet chưa có dữ liệu sản phẩm hợp lệ'); return; }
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

    /* Thêm headers=1 để Google Sheets luôn lấy đúng hàng 1 làm tiêu đề cột, không gộp nhầm hàng 1 & 2 */
    var params = [
      CFG.sheetName ? ('sheet=' + encodeURIComponent(CFG.sheetName)) : ('gid=' + encodeURIComponent(info.gid)),
      'headers=1',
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
  $('f-cat').addEventListener('change', function (e) { fCat = e.target.value; render(); });
  $('f-origin').addEventListener('change', function (e) { fOrigin = e.target.value; render(); });
  $('f-brand').addEventListener('change', function (e) { fBrand = e.target.value; render(); });
  $('f-date').addEventListener('change', function (e) { fDate = e.target.value; render(); });
  $('shop-hot-btn').addEventListener('click', function () {
    fHot = !fHot;
    this.className = 'shop-btn shop-btn-hot' + (fHot ? ' on' : '');
    render();
  });
  $('shop-clear').addEventListener('click', function () {
    q = ''; fCat = ''; fOrigin = ''; fBrand = ''; fDate = ''; fHot = false;
    $('shop-q').value = '';
    $('f-cat').value = '';
    $('f-origin').value = '';
    $('f-brand').value = '';
    $('f-date').value = '';
    $('shop-hot-btn').className = 'shop-btn shop-btn-hot';
    render();
    $('shop-q').focus();
  });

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
