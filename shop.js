/* Danh sách sản phẩm & Trang bán hàng theo thương hiệu - Đồng bộ Google Sheets (v5) */
(function () {
  var DEF = {
    /* Sheet 1: Danh sách sản phẩm */
    sheet: '',
    sheetName: '',
    /* Sheet 2: Trang bán hàng theo thương hiệu */
    brandSheet: '',
    brandSheetName: '',
    brandTitle: 'Trang Bán Hàng Theo Thương Hiệu',
    brandSubtitle: 'Tổng hợp gian hàng chính hãng và trang bán theo từng thương hiệu.',
    /* Cấu hình chung */
    refreshSec: 30,
    cache: true,
    siteTitle: 'Danh Sách Sản Phẩm',
    siteSubtitle: 'Bấm vào tên sản phẩm hoặc biểu tượng nơi mua để chuyển đến trang đặt hàng.',
    credit: '',
    reportText: '',
    reportUrl: ''
  };
  var CFG = Object.assign({}, DEF, window.SHOP_CFG || {});
  var BRAND_URL = CFG.brandSheet || CFG.brandsSheet || CFG.sheet2 || '';
  var BRAND_TAB = CFG.brandSheetName || CFG.sheet2Name || '';

  var $ = function (id) { return document.getElementById(id); };
  if (!$('shop-app')) { return; }

  var cbSeq = 0;

  /* Icon SVG nhẹ cho từng nơi mua */
  var ICONS = {
    tiktok: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z"/></svg>',
    shopee: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M14.2 12.2c-.4-.4-1.1-.7-2.1-.7-1.2 0-2 .6-2 1.4 0 .9.8 1.2 2.1 1.5 1.3.3 2.1.7 2.1 1.7 0 1-.9 1.7-2.3 1.7-1.1 0-1.9-.4-2.4-.9"/></svg>',
    lazada: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-4.4-9-9.2C1.6 8.3 3.8 5 7.2 5c1.9 0 3.6 1 4.8 2.5C13.2 6 14.9 5 16.8 5c3.4 0 5.6 3.3 4.2 6.8C19 16.6 12 21 12 21Z"/></svg>',
    tiki:   '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14"/><path d="M12 7v11"/></svg>',
    other:  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>'
  };

  /* Đã bỏ chữ "Shop" ở TikTok */
  var PLATFORMS = [
    { key: 'tiktok', shortLabel: 'TikTok', label: 'Mua trên TikTok', cls: 'shop-ico-tiktok' },
    { key: 'shopee', shortLabel: 'Shopee', label: 'Mua trên Shopee', cls: 'shop-ico-shopee' },
    { key: 'lazada', shortLabel: 'Lazada', label: 'Mua trên Lazada', cls: 'shop-ico-lazada' },
    { key: 'tiki',   shortLabel: 'Tiki',   label: 'Mua trên Tiki', cls: 'shop-ico-tiki' },
    { key: 'other',  shortLabel: 'Trang web', label: 'Mở liên kết khác', cls: 'shop-ico-other' }
  ];

  /* ===== HÀM TIỆN ÍCH DÙNG CHUNG ===== */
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
    if (!u) { return ''; }
    if (/^https?:\/\//i.test(u)) { return u; }
    if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(u)) { return 'https://' + u; }
    return '';
  }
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
    return !!(s && s !== '0' && s !== 'no' && s !== 'false' && s !== 'khong');
  }
  function parseSheetUrl(u) {
    var str = clean(u);
    if (!str) { return { err: 'Chưa điền link Google Sheet' }; }
    if (/YOUR_.*SHEET_ID/i.test(str)) { return { err: 'Chưa thay link Google Sheet thật trong cấu hình window.SHOP_CFG' }; }
    if (/spreadsheets\/d\/e\//i.test(str)) {
      return { err: 'Bạn đang dùng link Xuất bản lên web (/d/e/...). Hãy dùng link Chia sẻ thường dạng /spreadsheets/d/ID/edit' };
    }
    var mId = str.match(/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
    if (!mId) { return { err: 'Link Google Sheet chưa đúng định dạng' }; }
    var mGid = str.match(/[?#&]gid=(\d+)/i);
    return { id: mId[1], gid: mGid ? mGid[1] : '0' };
  }
  function cellVal(cell) {
    if (!cell) { return ''; }
    var v = (cell.f != null && cell.f !== '') ? cell.f : (cell.v != null ? cell.v : '');
    if (v instanceof Array) { v = v.join(''); }
    return (typeof v === 'object') ? '' : String(v).replace(/^\s+|\s+$/g, '');
  }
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
  function extractRowLinks(c) {
    var links = {
      tiktok: safeUrl(pick(c, ['tiktok', 'tiktokshop', 'linktiktok', 'urltiktok'], ['tiktok'])),
      shopee: safeUrl(pick(c, ['shopee', 'linkshopee', 'urlshopee'], ['shopee'])),
      lazada: safeUrl(pick(c, ['lazada', 'linklazada', 'urllazada'], ['lazada'])),
      tiki:   safeUrl(pick(c, ['tiki', 'linktiki', 'urltiki'], ['tiki'])),
      other:  safeUrl(pick(c, ['khac', 'urlkhac', 'linkkhac', 'noimuakhac', 'trangkhac', 'website', 'web', 'other'], ['khac', 'other', 'website']))
    };
    var genericLinks = [];
    Object.keys(c).forEach(function (k) {
      if (k === 'hinhanh' || k === 'anh' || k === 'hinh' || k === 'logo' || k.indexOf('image') >= 0 || k.indexOf('img') >= 0 || k.indexOf('hinh') >= 0 || k.indexOf('logo') >= 0) {
        return;
      }
      if (k === 'noimua' || k === 'linkmua' || k === 'muahang' || k === 'link' || k === 'url' || k === 'trangban' || k === 'lienket' || k.indexOf('noimua') >= 0 || k.indexOf('linkmua') >= 0 || k.indexOf('trangban') >= 0) {
        genericLinks = genericLinks.concat(extractUrls(c[k]));
      }
    });
    genericLinks.forEach(function (u) {
      var p = detectPlatform(u);
      if (!links[p]) { links[p] = u; }
    });
    return links;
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
  function parseGvizTable(res, logTag) {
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
      console.info('[' + logTag + '] Các cột đọc được từ Google Sheet:', headers);
    }

    var out = [];
    for (var i = startIdx; i < rawRows.length; i++) {
      var cells = (rawRows[i] && rawRows[i].c) || [];
      var obj = {};
      for (var j = 0; j < headers.length; j++) {
        if (headers[j]) { obj[headers[j]] = cellVal(cells[j]); }
      }
      out.push(obj);
    }
    return out;
  }

  function createSheetLoader(sheetUrl, sheetName, logTag, onSuccess, onError) {
    var info = parseSheetUrl(sheetUrl);
    var inflight = false, lastFetch = 0;

    return {
      info: info && info.id ? info : null,
      fetch: function (force) {
        if (!info || info.err) { onError((info && info.err) || 'Link Google Sheets chưa hợp lệ'); return; }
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
          onError('Quá thời gian kết nối');
        }, 15000);

        window[cbName] = function (res) {
          cleanup();
          try {
            var rows = parseGvizTable(res, logTag);
            onSuccess(rows);
          } catch (e) {
            onError(e && e.message);
          }
        };

        script.onerror = function () {
          cleanup();
          onError('Lỗi mạng hoặc chưa mở quyền xem công khai');
        };

        var params = [
          sheetName ? ('sheet=' + encodeURIComponent(sheetName)) : ('gid=' + encodeURIComponent(info.gid)),
          'headers=1',
          'tq=' + encodeURIComponent('select *'),
          'tqx=' + encodeURIComponent('out:json;responseHandler:' + cbName),
          '_=' + now
        ];
        script.src = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(info.id) + '/gviz/tq?' + params.join('&');
        head.appendChild(script);
      }
    };
  }

  function updateSyncTime() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    if ($('shop-sync')) {
      $('shop-sync').textContent = 'Đồng bộ tự động từ Google Sheets · Cập nhật lúc ' +
        pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }
  }

  /* Tự động dựng Section 2 nếu file XML trên Blogger chưa có thẻ #brand-sec */
  function ensureBrandSection() {
    var sec = $('brand-sec');
    if (sec) { return sec; }
    var ui = $('shop-ui') || $('shop-app');
    if (!ui) { return null; }
    sec = document.createElement('section');
    sec.className = 'brand-sec';
    sec.id = 'brand-sec';
    sec.innerHTML =
      '<div class="brand-head">' +
        '<h2><span id="brand-title-text">Trang Bán Hàng Theo Thương Hiệu</span> (<span id="brand-count">…</span>)</h2>' +
        '<p class="shop-sub" id="brand-sub">Tổng hợp gian hàng chính hãng và trang bán theo từng thương hiệu.</p>' +
      '</div>' +
      '<div class="brand-filters">' +
        '<select aria-label="Lọc gian hàng theo thương hiệu" id="bf-brand"><option value="">Tất cả thương hiệu</option></select>' +
        '<select aria-label="Lọc gian hàng theo xuất xứ" id="bf-origin"><option value="">Tất cả xuất xứ</option></select>' +
        '<button class="shop-btn" id="brand-clear" type="button">Xóa lọc</button>' +
      '</div>' +
      '<div class="shop-load" id="brand-load">Đang tải danh sách thương hiệu từ Google Sheets…</div>' +
      '<div class="shop-err" hidden="hidden" id="brand-err"></div>' +
      '<div class="shop-empty" hidden="hidden" id="brand-empty">Không tìm thấy thương hiệu phù hợp.</div>' +
      '<div class="brand-grid" id="brand-grid"></div>';
    var foot = ui.querySelector('.shop-foot');
    if (foot) { ui.insertBefore(sec, foot); }
    else { ui.appendChild(sec); }
    return sec;
  }

  /* =========================================================================
     PHẦN 1: DANH SÁCH SẢN PHẨM (Google Sheet chính)
     ========================================================================= */
  var pItems = [], pQ = '', fCat = '', fOrigin = '', fBrand = '', fDate = '', fHot = false;
  var pTimer, pSig = '';

  function normalizeProducts(rawRows) {
    return rawRows.filter(function (obj) {
      var title = pick(obj, ['tensanpham', 'ten', 'tenhang', 'sanpham', 'name', 'title', 'product'], ['tensanpham', 'tenhang', 'sanpham']);
      var k = normKey(title);
      return !!(title && k !== 'tensanpham' && k !== 'ten' && k !== 'tenhang' && k !== 'name');
    }).map(function (c) {
      var name = clean(pick(c, ['tensanpham', 'ten', 'tenhang', 'sanpham', 'name', 'title', 'product'], ['tensanpham', 'tenhang', 'sanpham']));
      var img = safeUrl(pick(c, ['hinhanh', 'anh', 'hinh', 'urlhinhanh', 'image', 'img', 'thumbnail'], ['hinhanh', 'hinh', 'image', 'thumb']));
      var brand = clean(pick(c, ['thuonghieu', 'nhanhieu', 'hang', 'hangsx', 'hangsanxuat', 'brand'], ['thuonghieu', 'nhanhieu', 'brand', 'hangsx']));
      var origin = clean(pick(c, ['xuatxu', 'xuatsu', 'noisanxuat', 'nuocsanxuat', 'quocgia', 'origin', 'country'], ['xuatxu', 'xuatsu', 'origin', 'quocgia', 'noisanxuat']));
      var category = clean(pick(c, ['danhmuc', 'nhom', 'loai', 'category', 'tags', 'tag'], ['danhmuc', 'category', 'nhomhang', 'loaihang']));
      var hotRaw = clean(pick(c, ['hottrend', 'hot', 'trend', 'noibat'], ['hottrend', 'trend', 'noibat']));
      var hot = isHot(hotRaw);
      var hotLabel = (hot && ['1', 'x', 'yes', 'true', 'co'].indexOf(normKey(hotRaw)) < 0) ? hotRaw : 'Hot trend';
      var updated = clean(pick(c, ['ngaycapnhat', 'capnhat', 'ngay', 'updated', 'date'], ['ngaycapnhat', 'capnhat', 'updated']));
      var links = extractRowLinks(c);
      var primaryUrl = links.other || links.tiktok || links.shopee || links.lazada || links.tiki || '';

      return {
        name: name, img: img,
        brand: brand, brandKey: brand.toLowerCase(),
        origin: origin, originKey: origin.toLowerCase(),
        cat: category, catKey: category.toLowerCase(),
        hot: hot, hotLabel: hotLabel, updated: updated,
        links: links, primaryUrl: primaryUrl,
        hay: normKey([name, brand, origin, category, updated, hot ? 'hot trend' : ''].join(' '))
      };
    });
  }

  function sigProducts(list) {
    return list.map(function (r) {
      return [r.name, r.img, r.brand, r.origin, r.cat, r.hot ? r.hotLabel : '', r.updated,
        r.links.tiktok, r.links.shopee, r.links.lazada, r.links.tiki, r.links.other].join('|');
    }).join('\n');
  }

  function productRowHtml(r) {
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

  function showProducts(list, fromLive) {
    pItems = list;
    pSig = sigProducts(list);
    $('shop-load').hidden = true;
    $('shop-err').hidden = true;

    var cats = uniqueList(pItems, 'catKey', 'cat').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var origins = uniqueList(pItems, 'originKey', 'origin').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var brands = uniqueList(pItems, 'brandKey', 'brand').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var dates = uniqueList(pItems, 'updated', 'updated');

    if (fCat && !cats.some(function (x) { return x.k === fCat; })) { fCat = ''; }
    if (fOrigin && !origins.some(function (x) { return x.k === fOrigin; })) { fOrigin = ''; }
    if (fBrand && !brands.some(function (x) { return x.k === fBrand; })) { fBrand = ''; }
    if (fDate && !dates.some(function (x) { return x.k === fDate; })) { fDate = ''; }

    fillSelect($('f-cat'), 'Tất cả danh mục', cats, fCat);
    fillSelect($('f-origin'), 'Tất cả xuất xứ', origins, fOrigin);
    fillSelect($('f-brand'), 'Tất cả thương hiệu', brands, fBrand);
    fillSelect($('f-date'), 'Tất cả ngày cập nhật', dates, fDate);

    var hasHot = pItems.some(function (r) { return r.hot; });
    $('shop-hot-btn').hidden = !hasHot;
    if (!hasHot) { fHot = false; $('shop-hot-btn').className = 'shop-btn shop-btn-hot'; }

    $('shop-count').textContent = pItems.length;
    renderProducts();
    if (fromLive) { updateSyncTime(); }
  }

  function renderProducts() {
    var kq = normKey(pQ);
    var filtered = pItems.filter(function (r) {
      if (fHot && !r.hot) { return false; }
      if (fCat && r.catKey !== fCat) { return false; }
      if (fOrigin && r.originKey !== fOrigin) { return false; }
      if (fBrand && r.brandKey !== fBrand) { return false; }
      if (fDate && r.updated !== fDate) { return false; }
      if (kq && r.hay.indexOf(kq) < 0) { return false; }
      return true;
    });
    $('shop-body').innerHTML = filtered.map(productRowHtml).join('');
    $('shop-empty').hidden = filtered.length > 0 || !pItems.length;
  }

  function failProducts(why) {
    if (pItems.length) { return; }
    $('shop-load').hidden = true;
    $('shop-err').hidden = false;
    $('shop-err').textContent = 'Không thể tải dữ liệu sản phẩm từ Google Sheets. Hãy kiểm tra link và bật quyền "Bất kỳ ai có đường liên kết đều có thể xem".' +
      (why ? ' (' + why + ')' : '');
  }

  var pCacheKey = '';
  var productLoader = createSheetLoader(CFG.sheet, CFG.sheetName, 'SHOP', function (raw) {
    var next = normalizeProducts(raw);
    if (!next.length) { failProducts('Sheet chưa có dữ liệu sản phẩm hợp lệ'); return; }
    if (CFG.cache && pCacheKey) {
      try { localStorage.setItem(pCacheKey, JSON.stringify(raw)); } catch (e) {}
    }
    if (sigProducts(next) !== pSig) { showProducts(next, true); }
    else { $('shop-load').hidden = true; updateSyncTime(); }
  }, failProducts);
  if (productLoader.info) {
    pCacheKey = 'shop_v5_' + productLoader.info.id + '_' + (CFG.sheetName || productLoader.info.gid);
  }

  /* =========================================================================
     PHẦN 2: TRANG BÁN HÀNG THEO THƯƠNG HIỆU (Google Sheet riêng)
     ========================================================================= */
  var bSec = ensureBrandSection();
  var bItems = [], bfBrand = '', bfOrigin = '', bSig = '', bCacheKey = '', brandLoader = null;

  function pickBrandName(obj) {
    var exact = ['thuonghieu', 'tenthuonghieu', 'nhanhieu', 'hang', 'tengianhang', 'gianhang', 'tenshop', 'shop', 'ten', 'brand', 'name', 'title'];
    var partial = ['thuonghieu', 'nhanhieu', 'gianhang', 'brand'];
    var v = pick(obj, exact, partial);
    if (v) { return v; }
    /* Dự phòng: lấy cột văn bản đầu tiên không phải URL nếu tiêu đề cột đặt tên khác chuẩn */
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var val = clean(obj[keys[i]]);
      if (val && !/^https?:\/\//i.test(val) && !/^(www\.)?[a-z0-9-]+\.[a-z]{2,}/i.test(val)) {
        return val;
      }
    }
    return '';
  }

  function normalizeBrands(rawRows) {
    return rawRows.filter(function (obj) {
      var name = pickBrandName(obj);
      var k = normKey(name);
      return !!(name && k !== 'thuonghieu' && k !== 'tenthuonghieu' && k !== 'brand' && k !== 'ten' && k !== 'gianhang');
    }).map(function (c) {
      var brand = clean(pickBrandName(c));
      var origin = clean(pick(c, ['xuatxu', 'xuatsu', 'noisanxuat', 'nuocsanxuat', 'quocgia', 'origin', 'country'], ['xuatxu', 'xuatsu', 'origin', 'quocgia']));
      var logo = safeUrl(pick(c, ['logo', 'hinhanh', 'anh', 'hinh', 'image', 'img'], ['logo', 'hinhanh', 'hinh', 'image']));
      var note = clean(pick(c, ['mota', 'ghichu', 'danhmuc', 'nganhhang', 'note', 'desc', 'category'], ['mota', 'ghichu', 'danhmuc', 'nganhhang']));
      var links = extractRowLinks(c);
      var primaryUrl = links.other || links.shopee || links.tiktok || links.lazada || links.tiki || '';

      return {
        brand: brand, brandKey: brand.toLowerCase(),
        origin: origin, originKey: origin.toLowerCase(),
        logo: logo, note: note,
        links: links, primaryUrl: primaryUrl
      };
    });
  }

  function sigBrands(list) {
    return list.map(function (r) {
      return [r.brand, r.origin, r.logo, r.note,
        r.links.tiktok, r.links.shopee, r.links.lazada, r.links.tiki, r.links.other].join('|');
    }).join('\n');
  }

  function brandCardHtml(r) {
    var initials = (r.brand || '?').slice(0, 2).toUpperCase();
    var logoInner = r.logo
      ? '<img alt="' + esc(r.brand) + '" decoding="async" loading="lazy" src="' + esc(r.logo) + '"/>'
      : esc(initials);
    var logoHtml = r.primaryUrl
      ? '<a class="brand-logo" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + logoInner + '</a>'
      : '<span class="brand-logo">' + logoInner + '</span>';

    var nameHtml = r.primaryUrl
      ? '<a class="brand-name" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + esc(r.brand) + '</a>'
      : '<span class="brand-name">' + esc(r.brand) + '</span>';

    var originHtml = r.origin ? '<div class="brand-origin">Xuất xứ: ' + esc(r.origin) + '</div>' : '';
    var noteHtml = r.note ? '<p class="brand-note">' + esc(r.note) + '</p>' : '';

    var linksHtml = PLATFORMS.filter(function (p) { return !!r.links[p.key]; }).map(function (p) {
      return '<a class="brand-link ' + p.cls + '" href="' + esc(r.links[p.key]) +
        '" rel="nofollow sponsored noopener" target="_blank" title="' + esc(p.label) + '">' +
        ICONS[p.key] + '<span>' + esc(p.shortLabel) + '</span></a>';
    }).join('');

    return '<article class="brand-card">' +
      '<div class="brand-top">' + logoHtml + '<div class="brand-meta">' + nameHtml + originHtml + '</div></div>' +
      noteHtml +
      (linksHtml ? '<div class="brand-links">' + linksHtml + '</div>' : '') +
      '</article>';
  }

  function showBrands(list, fromLive) {
    bItems = list;
    bSig = sigBrands(list);
    $('brand-load').hidden = true;
    $('brand-err').hidden = true;

    var brands = uniqueList(bItems, 'brandKey', 'brand').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var origins = uniqueList(bItems, 'originKey', 'origin').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });

    if (bfBrand && !brands.some(function (x) { return x.k === bfBrand; })) { bfBrand = ''; }
    if (bfOrigin && !origins.some(function (x) { return x.k === bfOrigin; })) { bfOrigin = ''; }

    fillSelect($('bf-brand'), 'Tất cả thương hiệu', brands, bfBrand);
    fillSelect($('bf-origin'), 'Tất cả xuất xứ', origins, bfOrigin);

    $('brand-count').textContent = bItems.length;
    renderBrands();
    if (fromLive) { updateSyncTime(); }
  }

  function renderBrands() {
    var filtered = bItems.filter(function (r) {
      if (bfBrand && r.brandKey !== bfBrand) { return false; }
      if (bfOrigin && r.originKey !== bfOrigin) { return false; }
      return true;
    });
    $('brand-grid').innerHTML = filtered.map(brandCardHtml).join('');
    $('brand-empty').hidden = filtered.length > 0 || !bItems.length;
  }

  function failBrands(why) {
    if (bItems.length) { return; }
    $('brand-load').hidden = true;
    $('brand-err').hidden = false;
    $('brand-err').textContent = 'Không thể tải danh sách thương hiệu từ Google Sheets. Hãy kiểm tra link brandSheet và quyền chia sẻ công khai.' +
      (why ? ' (' + why + ')' : '');
  }

  if (bSec) {
    if (CFG.brandTitle) { $('brand-title-text').textContent = CFG.brandTitle; }
    if (CFG.brandSubtitle) { $('brand-sub').textContent = CFG.brandSubtitle; }

    if (clean(BRAND_URL)) {
      bSec.hidden = false;
      brandLoader = createSheetLoader(BRAND_URL, BRAND_TAB, 'BRAND', function (raw) {
        var next = normalizeBrands(raw);
        if (!next.length) { failBrands('Sheet thương hiệu chưa có dữ liệu hợp lệ'); return; }
        if (CFG.cache && bCacheKey) {
          try { localStorage.setItem(bCacheKey, JSON.stringify(raw)); } catch (e) {}
        }
        if (sigBrands(next) !== bSig) { showBrands(next, true); }
        else { $('brand-load').hidden = true; updateSyncTime(); }
      }, failBrands);

      if (brandLoader.info) {
        bCacheKey = 'brand_v5_' + brandLoader.info.id + '_' + (BRAND_TAB || brandLoader.info.gid);
      }

      $('bf-brand').addEventListener('change', function (e) { bfBrand = e.target.value; renderBrands(); });
      $('bf-origin').addEventListener('change', function (e) { bfOrigin = e.target.value; renderBrands(); });
      $('brand-clear').addEventListener('click', function () {
        bfBrand = ''; bfOrigin = '';
        $('bf-brand').value = '';
        $('bf-origin').value = '';
        renderBrands();
      });
    } else {
      bSec.hidden = true;
    }
  }

  /* =========================================================================
     KHỞI TẠO & ĐỒNG BỘ TỰ ĐỘNG
     ========================================================================= */
  if (CFG.siteTitle) { $('shop-title-text').textContent = CFG.siteTitle; }
  if (CFG.siteSubtitle) { $('shop-sub').textContent = CFG.siteSubtitle; }
  if (CFG.credit) { $('shop-credit').textContent = CFG.credit; }
  if (CFG.reportUrl && (safeUrl(CFG.reportUrl) || /^mailto:/i.test(CFG.reportUrl))) {
    $('shop-report').innerHTML = '<a href="' + esc(CFG.reportUrl) + '">' + esc(CFG.reportText || 'Liên hệ / Báo lỗi link') + '</a>';
  }

  $('shop-q').addEventListener('input', function (e) {
    var v = e.target.value;
    clearTimeout(pTimer);
    pTimer = setTimeout(function () { pQ = v; renderProducts(); }, 50);
  });
  $('f-cat').addEventListener('change', function (e) { fCat = e.target.value; renderProducts(); });
  $('f-origin').addEventListener('change', function (e) { fOrigin = e.target.value; renderProducts(); });
  $('f-brand').addEventListener('change', function (e) { fBrand = e.target.value; renderProducts(); });
  $('f-date').addEventListener('change', function (e) { fDate = e.target.value; renderProducts(); });
  $('shop-hot-btn').addEventListener('click', function () {
    fHot = !fHot;
    this.className = 'shop-btn shop-btn-hot' + (fHot ? ' on' : '');
    renderProducts();
  });
  $('shop-clear').addEventListener('click', function () {
    pQ = ''; fCat = ''; fOrigin = ''; fBrand = ''; fDate = ''; fHot = false;
    $('shop-q').value = '';
    $('f-cat').value = '';
    $('f-origin').value = '';
    $('f-brand').value = '';
    $('f-date').value = '';
    $('shop-hot-btn').className = 'shop-btn shop-btn-hot';
    renderProducts();
    $('shop-q').focus();
  });

  /* Hiện nhanh từ cache (nếu có) */
  if (CFG.cache) {
    if (pCacheKey) {
      try {
        var pCached = localStorage.getItem(pCacheKey);
        if (pCached) {
          var pParsed = normalizeProducts(JSON.parse(pCached));
          if (pParsed.length) { showProducts(pParsed, false); }
        }
      } catch (e) {}
    }
    if (bCacheKey && brandLoader) {
      try {
        var bCached = localStorage.getItem(bCacheKey);
        if (bCached) {
          var bParsed = normalizeBrands(JSON.parse(bCached));
          if (bParsed.length) { showBrands(bParsed, false); }
        }
      } catch (e) {}
    }
  }

  function fetchAll(force) {
    productLoader.fetch(force);
    if (brandLoader) { brandLoader.fetch(force); }
  }

  fetchAll(true);

  if (CFG.refreshSec > 0) {
    setInterval(function () {
      if (!document.hidden) { fetchAll(false); }
    }, Math.max(10, CFG.refreshSec) * 1000);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { fetchAll(false); }
  });
})();
