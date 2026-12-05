/* Catalog Blogger Engine v2 - Đồng bộ tự động 2 Google Sheets
   - Phần 1 (Sản phẩm): 3 cột (Sản phẩm & Mô tả | Danh mục | Nơi mua)
   - Phần 2 (Thương hiệu): 3 cột (Logo | Tên & Mô tả thương hiệu | Nơi mua)
   - Lọc dữ liệu: Danh mục, Thương hiệu, Nơi mua
   - Cơ chế tải kép CSV + dự phòng JSONP, hỗ trợ cả link Chia sẻ và Xuất bản lên web */
(function () {
  var DEF = {
    /* Phần 1: Sản phẩm */
    productSheet: '',
    productSheetName: '',
    productTitle: 'Sản phẩm chọn lọc',
    productSubtitle: 'Tra cứu nhanh sản phẩm theo danh mục, thương hiệu và nơi mua.',
    /* Phần 2: Thương hiệu */
    brandSheet: '',
    brandSheetName: '',
    brandTitle: 'Trang bán hàng theo thương hiệu',
    brandSubtitle: 'Liên kết trực tiếp đến trang bán chính thức theo từng thương hiệu.',
    /* Chung */
    refreshSec: 30,
    cache: true,
    credit: '',
    reportText: '',
    reportUrl: ''
  };
  var CFG = Object.assign({}, DEF, window.CATALOG_CFG || {});
  var P_URL = CFG.productSheet || CFG.sheet || '';
  var P_TAB = CFG.productSheetName || CFG.sheetName || '';
  var B_URL = CFG.brandSheet || CFG.sheet2 || '';
  var B_TAB = CFG.brandSheetName || CFG.sheet2Name || '';

  var $ = function (id) { return document.getElementById(id); };
  if (!$('cat-app')) { return; }

  var cbSeq = 0;

  /* Icon SVG gọn nhẹ — TikTok không có chữ Shop */
  var ICONS = {
    tiktok: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z"/></svg>',
    shopee: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M14.2 12.2c-.4-.4-1.1-.7-2.1-.7-1.2 0-2 .6-2 1.4 0 .9.8 1.2 2.1 1.5 1.3.3 2.1.7 2.1 1.7 0 1-.9 1.7-2.3 1.7-1.1 0-1.9-.4-2.4-.9"/></svg>',
    lazada: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-4.4-9-9.2C1.6 8.3 3.8 5 7.2 5c1.9 0 3.6 1 4.8 2.5C13.2 6 14.9 5 16.8 5c3.4 0 5.6 3.3 4.2 6.8C19 16.6 12 21 12 21Z"/></svg>',
    other:  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>'
  };

  var PLATFORMS = [
    { key: 'tiktok', label: 'TikTok', cls: 'cat-ico-tiktok' },
    { key: 'shopee', label: 'Shopee', cls: 'cat-ico-shopee' },
    { key: 'lazada', label: 'Lazada', cls: 'cat-ico-lazada' },
    { key: 'other',  label: 'Khác',   cls: 'cat-ico-other' }
  ];

  /* ===== TIỆN ÍCH CHUNG ===== */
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
    if (safeUrl(s) && !/\s/.test(s)) { return [safeUrl(s)]; }
    var parts = s.split(/[\s,;|\n]+/), out = [];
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
      tiktok: safeUrl(pick(c, ['tiktok', 'linktiktok', 'urltiktok'], ['tiktok'])),
      shopee: safeUrl(pick(c, ['shopee', 'linkshopee', 'urlshopee'], ['shopee'])),
      lazada: safeUrl(pick(c, ['lazada', 'linklazada', 'urllazada'], ['lazada'])),
      other:  safeUrl(pick(c, ['khac', 'urlkhac', 'linkkhac', 'noimuakhac', 'trangkhac', 'website', 'web', 'other'], ['khac', 'other', 'website']))
    };
    Object.keys(c).forEach(function (k) {
      if (k === 'hinhanh' || k === 'anh' || k === 'hinh' || k === 'logo' || k.indexOf('image') >= 0 || k.indexOf('img') >= 0 || k.indexOf('hinh') >= 0 || k.indexOf('logo') >= 0) {
        return;
      }
      if (k === 'noimua' || k === 'linkmua' || k === 'muahang' || k === 'link' || k === 'url' || k === 'trangban' || k === 'lienket' || k.indexOf('noimua') >= 0 || k.indexOf('linkmua') >= 0 || k.indexOf('trangban') >= 0) {
        extractUrls(c[k]).forEach(function (u) {
          var p = detectPlatform(u);
          if (!links[p]) { links[p] = u; }
        });
      }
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
  function availablePlaces(list) {
    var seen = {};
    list.forEach(function (r) {
      PLATFORMS.forEach(function (p) { if (r.links[p.key]) { seen[p.key] = 1; } });
    });
    return PLATFORMS.filter(function (p) { return !!seen[p.key]; }).map(function (p) {
      return { k: p.key, label: p.label };
    });
  }

  /* ===== PHÂN TÍCH LINK GOOGLE SHEETS + BỘ ĐỌC CSV & JSONP KÉP ===== */
  function parseSheetUrl(u) {
    var str = clean(u);
    if (!str) { return { err: 'Chưa cấu hình link Google Sheets' }; }
    if (/YOUR_.*SHEET_ID/i.test(str)) { return { err: 'Hãy thay link Google Sheet thật vào window.CATALOG_CFG' }; }

    var mGid = str.match(/[?#&]gid=(\d+)/i);
    var gid = mGid ? mGid[1] : '0';

    var mPub = str.match(/spreadsheets\/d\/e\/([a-zA-Z0-9-_]+)/i);
    if (mPub) { return { mode: 'pub', id: mPub[1], gid: gid }; }

    var mId = str.match(/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
    if (mId) { return { mode: 'doc', id: mId[1], gid: gid }; }

    return { err: 'Link Google Sheets không đúng định dạng' };
  }

  function parseCSV(text) {
    var rows = [], row = [], field = '', inQuote = false;
    if (text && text.charCodeAt(0) === 0xFEFF) { text = text.slice(1); }
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (inQuote) {
        if (ch === '"') {
          if (text.charAt(i + 1) === '"') { field += '"'; i++; }
          else { inQuote = false; }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') { inQuote = true; }
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\r') {
          if (text.charAt(i + 1) === '\n') { i++; }
          row.push(field); rows.push(row); row = []; field = '';
        } else if (ch === '\n') {
          row.push(field); rows.push(row); row = []; field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
    return rows;
  }

  function matrixToObjects(matrix, logTag) {
    var headerIdx = -1;
    for (var i = 0; i < matrix.length; i++) {
      if (matrix[i].some(function (x) { return clean(x) !== ''; })) { headerIdx = i; break; }
    }
    if (headerIdx < 0) { return []; }
    var headers = matrix[headerIdx].map(function (h, idx) { return normKey(h) || ('col' + idx); });
    if (window.console && console.info) {
      console.info('[' + logTag + '] Cột đọc từ Google Sheet:', headers);
    }
    var out = [];
    for (var r = headerIdx + 1; r < matrix.length; r++) {
      var line = matrix[r], obj = {}, hasData = false;
      for (var c = 0; c < headers.length; c++) {
        var val = clean(line[c]);
        if (val) { hasData = true; }
        obj[headers[c]] = val;
      }
      if (hasData) { out.push(obj); }
    }
    return out;
  }

  function cellVal(cell) {
    if (!cell) { return ''; }
    var v = (cell.f != null && cell.f !== '') ? cell.f : (cell.v != null ? cell.v : '');
    if (v instanceof Array) { v = v.join(''); }
    return (typeof v === 'object') ? '' : String(v).replace(/^\s+|\s+$/g, '');
  }

  function gvizToObjects(res, logTag) {
    if (!res || res.status === 'error' || !res.table || !res.table.cols) {
      var msg = (res && res.errors && res.errors[0] && res.errors[0].detailed_message) || 'Phản hồi Google Sheets không hợp lệ';
      throw new Error(msg);
    }
    var cols = res.table.cols, rawRows = res.table.rows || [];
    var hasLabels = cols.some(function (c) { return c && c.label && String(c.label).trim() !== ''; });
    var headers = [], startIdx = 0;
    if (hasLabels) {
      headers = cols.map(function (c, i) { return normKey(c.label || c.id || ('col' + i)); });
    } else if (rawRows.length) {
      headers = (rawRows[0].c || []).map(function (c, i) { return normKey(cellVal(c) || ('col' + i)); });
      startIdx = 1;
    }
    if (window.console && console.info) {
      console.info('[' + logTag + '] Cột đọc từ Google Sheet (JSONP):', headers);
    }
    var out = [];
    for (var i = startIdx; i < rawRows.length; i++) {
      var cells = (rawRows[i] && rawRows[i].c) || [], obj = {}, hasData = false;
      for (var j = 0; j < headers.length; j++) {
        var val = cellVal(cells[j]);
        if (val) { hasData = true; }
        if (headers[j]) { obj[headers[j]] = val; }
      }
      if (hasData) { out.push(obj); }
    }
    return out;
  }

  function createLoader(sheetUrl, sheetName, logTag, onSuccess, onError) {
    var info = parseSheetUrl(sheetUrl);
    var inflight = false, lastFetch = 0;

    function loadJsonp(now, doneCb) {
      var cbName = '_catGsCb_' + (++cbSeq);
      var head = document.getElementsByTagName('head')[0] || document.documentElement;
      var script = document.createElement('script');
      var finished = false;

      function cleanup() {
        if (finished) { return; }
        finished = true;
        clearTimeout(t);
        if (script.parentNode) { script.parentNode.removeChild(script); }
        try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
      }

      var t = setTimeout(function () { cleanup(); doneCb('Quá thời gian kết nối JSONP'); }, 12000);
      window[cbName] = function (res) {
        cleanup();
        try { doneCb(null, gvizToObjects(res, logTag)); }
        catch (e) { doneCb(e && e.message); }
      };
      script.onerror = function () { cleanup(); doneCb('Không thể kết nối Google Sheets (kiểm tra quyền chia sẻ công khai)'); };

      var qParts = [
        sheetName ? ('sheet=' + encodeURIComponent(sheetName)) : ('gid=' + encodeURIComponent(info.gid)),
        'tq=' + encodeURIComponent('select *'),
        'tqx=responseHandler:' + cbName,
        '_=' + now
      ];
      script.src = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(info.id) + '/gviz/tq?' + qParts.join('&');
      head.appendChild(script);
    }

    function loadCsv(now, doneCb) {
      if (typeof window.fetch !== 'function') { doneCb('Trình duyệt không hỗ trợ fetch'); return; }
      var url;
      if (info.mode === 'pub') {
        url = 'https://docs.google.com/spreadsheets/d/e/' + encodeURIComponent(info.id) +
          '/pub?output=csv&single=true&gid=' + encodeURIComponent(info.gid) + '&_=' + now;
      } else {
        var qParts = [
          'tqx=out:csv',
          sheetName ? ('sheet=' + encodeURIComponent(sheetName)) : ('gid=' + encodeURIComponent(info.gid)),
          '_=' + now
        ];
        url = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(info.id) + '/gviz/tq?' + qParts.join('&');
      }

      fetch(url, { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) { throw new Error('HTTP ' + r.status); }
          return r.text();
        })
        .then(function (txt) {
          if (/^\s*<!doctype html|^\s*<html/i.test(txt)) {
            throw new Error('Google Sheet chưa bật chia sẻ công khai "Bất kỳ ai có đường liên kết đều có thể xem"');
          }
          doneCb(null, matrixToObjects(parseCSV(txt), logTag));
        })
        .catch(function (err) {
          doneCb((err && err.message) || 'Lỗi tải CSV');
        });
    }

    return {
      info: info && info.id ? info : null,
      fetch: function (force) {
        if (!info || info.err) { onError((info && info.err) || 'Link Google Sheets chưa hợp lệ'); return; }
        if (inflight) { return; }
        var now = Date.now();
        if (!force && (now - lastFetch) < 5000) { return; }
        inflight = true;
        lastFetch = now;

        loadCsv(now, function (csvErr, rows) {
          if (!csvErr && rows) { inflight = false; onSuccess(rows); return; }
          if (info.mode === 'doc') {
            loadJsonp(now, function (jsonpErr, jRows) {
              inflight = false;
              if (!jsonpErr && jRows) { onSuccess(jRows); }
              else { onError(jsonpErr || csvErr); }
            });
          } else {
            inflight = false;
            onError(csvErr);
          }
        });
      }
    };
  }

  function updateSyncTime() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    if ($('cat-sync')) {
      $('cat-sync').textContent = 'Tự động đồng bộ từ Google Sheets · Cập nhật lúc ' +
        pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }
  }

  /* =========================================================================
     PHẦN 1 (ĐẦU TRANG): SẢN PHẨM — 3 CỘT (Sản phẩm & Mô tả | Danh mục | Nơi mua)
     Bộ lọc: Danh mục, Thương hiệu, Nơi mua (+ Hot trend & tìm kiếm)
     ========================================================================= */
  var pItems = [], pQ = '', fCat = '', fBrand = '', fPlace = '', fHot = false;
  var pTimer, pSig = '';

  function normalizeProducts(rawRows) {
    return rawRows.filter(function (obj) {
      var title = pick(obj, ['tensanpham', 'ten', 'tenhang', 'sanpham', 'name', 'title', 'product'], ['tensanpham', 'tenhang', 'sanpham']);
      var k = normKey(title);
      return !!(title && k !== 'tensanpham' && k !== 'ten' && k !== 'tenhang' && k !== 'name');
    }).map(function (c) {
      var name = clean(pick(c, ['tensanpham', 'ten', 'tenhang', 'sanpham', 'name', 'title', 'product'], ['tensanpham', 'tenhang', 'sanpham']));
      var desc = clean(pick(c, ['mota', 'motasanpham', 'thongtin', 'ghichu', 'desc', 'description', 'note'], ['mota', 'thongtin', 'desc']));
      var img = safeUrl(pick(c, ['hinhanh', 'anh', 'hinh', 'urlhinhanh', 'image', 'img', 'thumbnail'], ['hinhanh', 'hinh', 'image', 'thumb']));
      var brand = clean(pick(c, ['thuonghieu', 'nhanhieu', 'hang', 'hangsx', 'brand'], ['thuonghieu', 'nhanhieu', 'brand']));
      var category = clean(pick(c, ['danhmuc', 'nhom', 'loai', 'category', 'tags', 'tag'], ['danhmuc', 'category', 'nhomhang']));
      var hotRaw = clean(pick(c, ['hottrend', 'hot', 'trend', 'noibat'], ['hottrend', 'trend', 'noibat']));
      var hot = isHot(hotRaw);
      var hotLabel = (hot && ['1', 'x', 'yes', 'true', 'co'].indexOf(normKey(hotRaw)) < 0) ? hotRaw : 'Hot trend';
      var links = extractRowLinks(c);
      /* Mặc định click vào tên mở URL Khác; nếu trống thì dùng link đầu tiên có sẵn */
      var primaryUrl = links.other || links.tiktok || links.shopee || links.lazada || '';

      return {
        name: name, desc: desc, img: img,
        brand: brand, brandKey: brand.toLowerCase(),
        cat: category, catKey: category.toLowerCase(),
        hot: hot, hotLabel: hotLabel,
        links: links, primaryUrl: primaryUrl,
        hay: normKey([name, desc, brand, category, hot ? 'hot trend' : ''].join(' '))
      };
    });
  }

  function sigProducts(list) {
    return list.map(function (r) {
      return [r.name, r.desc, r.img, r.brand, r.cat, r.hot ? r.hotLabel : '',
        r.links.tiktok, r.links.shopee, r.links.lazada, r.links.other].join('|');
    }).join('\n');
  }

  function productRowHtml(r) {
    var thumbHtml = '';
    if (r.img) {
      var imgTag = '<img alt="' + esc(r.name) + '" decoding="async" loading="lazy" src="' + esc(r.img) + '"/>';
      thumbHtml = r.primaryUrl
        ? '<a class="cat-thumb" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + imgTag + '</a>'
        : '<span class="cat-thumb">' + imgTag + '</span>';
    }
    var nameHtml = r.primaryUrl
      ? '<a class="cat-name" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + esc(r.name) + '</a>'
      : '<span class="cat-name">' + esc(r.name) + '</span>';
    var hotHtml = r.hot ? '<span class="cat-hot">' + esc(r.hotLabel) + '</span>' : '';
    var descHtml = r.desc ? '<p class="cat-desc">' + esc(r.desc) + '</p>' : '';

    var iconsHtml = PLATFORMS.filter(function (p) { return !!r.links[p.key]; }).map(function (p) {
      return '<a aria-label="' + esc(p.label) + '" class="cat-ico ' + p.cls + '" href="' + esc(r.links[p.key]) +
        '" rel="nofollow sponsored noopener" target="_blank" title="' + esc(p.label) + '">' + ICONS[p.key] + '</a>';
    }).join('');

    return '<tr class="cat-row">' +
      '<td><div class="c-prod">' + thumbHtml + '<div class="cat-name-box">' + nameHtml + hotHtml + descHtml + '</div></div></td>' +
      '<td class="c-cat' + (r.cat ? '' : ' is-empty') + '">' + (r.cat ? '<span>' + esc(r.cat) + '</span>' : '<span class="c-dash">–</span>') + '</td>' +
      '<td class="c-buy">' + (iconsHtml ? '<div class="cat-icons">' + iconsHtml + '</div>' : '<span class="c-dash">–</span>') + '</td>' +
      '</tr>';
  }

  function showProducts(list, fromLive) {
    pItems = list;
    pSig = sigProducts(list);
    $('p-load').hidden = true;
    $('p-err').hidden = true;

    var cats = uniqueList(pItems, 'catKey', 'cat').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var brands = uniqueList(pItems, 'brandKey', 'brand').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var places = availablePlaces(pItems);
    var hasHot = pItems.some(function (r) { return r.hot; });

    if (fCat && !cats.some(function (x) { return x.k === fCat; })) { fCat = ''; }
    if (fBrand && !brands.some(function (x) { return x.k === fBrand; })) { fBrand = ''; }
    if (fPlace && !places.some(function (x) { return x.k === fPlace; })) { fPlace = ''; }
    if (!hasHot) { fHot = false; }

    /* Pill tags Danh mục (+ Hot trend nếu có) */
    var tagHtml = '<button class="cat-tag' + (!fCat && !fHot ? ' on' : '') + '" data-c="" type="button">Tất cả danh mục</button>';
    if (hasHot) {
      tagHtml += '<button class="cat-tag cat-tag-hot' + (fHot ? ' on' : '') + '" data-hot="1" type="button">Hot trend</button>';
    }
    cats.forEach(function (c) {
      tagHtml += '<button class="cat-tag' + (fCat === c.k ? ' on' : '') + '" data-c="' + esc(c.k) + '" type="button">' + esc(c.label) + '</button>';
    });
    $('p-tags').innerHTML = tagHtml;

    fillSelect($('p-brand'), 'Tất cả thương hiệu', brands, fBrand);
    fillSelect($('p-place'), 'Tất cả nơi mua', places, fPlace);

    $('p-count').textContent = pItems.length;
    renderProducts();
    if (fromLive) { updateSyncTime(); }
  }

  function renderProducts() {
    var kq = normKey(pQ);
    var filtered = pItems.filter(function (r) {
      if (fHot && !r.hot) { return false; }
      if (fCat && r.catKey !== fCat) { return false; }
      if (fBrand && r.brandKey !== fBrand) { return false; }
      if (fPlace && !r.links[fPlace]) { return false; }
      if (kq && r.hay.indexOf(kq) < 0) { return false; }
      return true;
    });

    $('p-body').innerHTML = filtered.map(productRowHtml).join('');
    $('p-empty').hidden = filtered.length > 0 || !pItems.length;

    var btns = $('p-tags').getElementsByTagName('button');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (b.hasAttribute('data-hot')) {
        b.className = 'cat-tag cat-tag-hot' + (fHot ? ' on' : '');
      } else {
        var cVal = b.getAttribute('data-c');
        var isOn = (cVal === '' ? (!fCat && !fHot) : (fCat === cVal));
        b.className = 'cat-tag' + (isOn ? ' on' : '');
      }
    }
  }

  function failProducts(why) {
    if (pItems.length) { return; }
    $('p-load').hidden = true;
    $('p-err').hidden = false;
    $('p-err').textContent = 'Không tải được danh sách sản phẩm từ Google Sheets. ' + (why ? '(' + why + ')' : '');
  }

  var pCacheKey = '';
  var productLoader = createLoader(P_URL, P_TAB, 'SAN-PHAM', function (raw) {
    var next = normalizeProducts(raw);
    if (!next.length) { failProducts('Sheet sản phẩm chưa có dòng dữ liệu hợp lệ (cần cột tên ở hàng 1)'); return; }
    if (CFG.cache && pCacheKey) {
      try { localStorage.setItem(pCacheKey, JSON.stringify(raw)); } catch (e) {}
    }
    if (sigProducts(next) !== pSig) { showProducts(next, true); }
    else { $('p-load').hidden = true; updateSyncTime(); }
  }, failProducts);
  if (productLoader.info) {
    pCacheKey = 'cat_p_v7_' + productLoader.info.id + '_' + (P_TAB || productLoader.info.gid);
  }

  /* =========================================================================
     PHẦN 2 (CUỐI TRANG): THƯƠNG HIỆU — 3 CỘT (Logo | Tên & Mô tả | Nơi mua)
     Bộ lọc: Danh mục (nếu có), Thương hiệu, Nơi mua
     ========================================================================= */
  var bItems = [], bfCat = '', bfBrand = '', bfPlace = '', bSig = '', bCacheKey = '';

  function pickBrandName(obj) {
    var exact = ['thuonghieu', 'tenthuonghieu', 'nhanhieu', 'hang', 'tengianhang', 'gianhang', 'ten', 'brand', 'name', 'title'];
    var partial = ['thuonghieu', 'nhanhieu', 'gianhang', 'brand'];
    var v = pick(obj, exact, partial);
    if (v) { return v; }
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
      return !!(name && k !== 'thuonghieu' && k !== 'tenthuonghieu' && k !== 'brand' && k !== 'ten');
    }).map(function (c) {
      var brand = clean(pickBrandName(c));
      var logo = safeUrl(pick(c, ['logo', 'logothuonghieu', 'hinhanh', 'anh', 'hinh', 'image', 'img'], ['logo', 'hinhanh', 'hinh', 'image']));
      var desc = clean(pick(c, ['mota', 'motathuonghieu', 'thongtin', 'ghichu', 'nganhhang', 'desc', 'description', 'note'], ['mota', 'thongtin', 'ghichu', 'desc']));
      var category = clean(pick(c, ['danhmuc', 'nhom', 'loai', 'category', 'tags', 'tag'], ['danhmuc', 'category']));
      var links = extractRowLinks(c);
      var primaryUrl = links.other || links.tiktok || links.shopee || links.lazada || '';

      return {
        brand: brand, brandKey: brand.toLowerCase(),
        logo: logo, desc: desc,
        cat: category, catKey: category.toLowerCase(),
        links: links, primaryUrl: primaryUrl
      };
    });
  }

  function sigBrands(list) {
    return list.map(function (r) {
      return [r.brand, r.logo, r.desc, r.cat,
        r.links.tiktok, r.links.shopee, r.links.lazada, r.links.other].join('|');
    }).join('\n');
  }

  function brandRowHtml(r) {
    var initials = (r.brand || '?').slice(0, 2).toUpperCase();
    var logoInner = r.logo
      ? '<img alt="' + esc(r.brand) + '" decoding="async" loading="lazy" src="' + esc(r.logo) + '"/>'
      : esc(initials);
    var logoHtml = r.primaryUrl
      ? '<a class="cat-logo-box" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + logoInner + '</a>'
      : '<span class="cat-logo-box">' + logoInner + '</span>';

    var nameHtml = r.primaryUrl
      ? '<a class="cat-name" href="' + esc(r.primaryUrl) + '" rel="nofollow sponsored noopener" target="_blank">' + esc(r.brand) + '</a>'
      : '<span class="cat-name">' + esc(r.brand) + '</span>';
    var descHtml = r.desc ? '<p class="cat-desc">' + esc(r.desc) + '</p>' : '';

    var iconsHtml = PLATFORMS.filter(function (p) { return !!r.links[p.key]; }).map(function (p) {
      return '<a aria-label="' + esc(p.label) + '" class="cat-ico ' + p.cls + '" href="' + esc(r.links[p.key]) +
        '" rel="nofollow sponsored noopener" target="_blank" title="' + esc(p.label) + '">' + ICONS[p.key] + '</a>';
    }).join('');

    return '<tr class="cat-row cat-row-brand">' +
      '<td class="c-logo">' + logoHtml + '</td>' +
      '<td class="c-binfo">' + nameHtml + descHtml + '</td>' +
      '<td class="c-buy">' + (iconsHtml ? '<div class="cat-icons">' + iconsHtml + '</div>' : '<span class="c-dash">–</span>') + '</td>' +
      '</tr>';
  }

  function showBrands(list, fromLive) {
    bItems = list;
    bSig = sigBrands(list);
    $('b-load').hidden = true;
    $('b-err').hidden = true;

    var cats = uniqueList(bItems, 'catKey', 'cat').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var brands = uniqueList(bItems, 'brandKey', 'brand').sort(function (a, b) { return a.label.localeCompare(b.label, 'vi'); });
    var places = availablePlaces(bItems);

    if (bfCat && !cats.some(function (x) { return x.k === bfCat; })) { bfCat = ''; }
    if (bfBrand && !brands.some(function (x) { return x.k === bfBrand; })) { bfBrand = ''; }
    if (bfPlace && !places.some(function (x) { return x.k === bfPlace; })) { bfPlace = ''; }

    $('b-cat').hidden = cats.length === 0;
    fillSelect($('b-cat'), 'Tất cả danh mục', cats, bfCat);
    fillSelect($('b-brand'), 'Tất cả thương hiệu', brands, bfBrand);
    fillSelect($('b-place'), 'Tất cả nơi mua', places, bfPlace);

    $('b-count').textContent = bItems.length;
    renderBrands();
    if (fromLive) { updateSyncTime(); }
  }

  function renderBrands() {
    var filtered = bItems.filter(function (r) {
      if (bfCat && r.catKey !== bfCat) { return false; }
      if (bfBrand && r.brandKey !== bfBrand) { return false; }
      if (bfPlace && !r.links[bfPlace]) { return false; }
      return true;
    });

    $('b-body').innerHTML = filtered.map(brandRowHtml).join('');
    $('b-empty').hidden = filtered.length > 0 || !bItems.length;
  }

  function failBrands(why) {
    if (bItems.length) { return; }
    $('b-load').hidden = true;
    $('b-err').hidden = false;
    $('b-err').textContent = 'Không tải được danh sách thương hiệu từ Google Sheets. ' + (why ? '(' + why + ')' : '');
  }

  var brandLoader = createLoader(B_URL, B_TAB, 'THUONG-HIEU', function (raw) {
    var next = normalizeBrands(raw);
    if (!next.length) { failBrands('Sheet thương hiệu chưa có dòng dữ liệu hợp lệ (cần cột thương hiệu ở hàng 1)'); return; }
    if (CFG.cache && bCacheKey) {
      try { localStorage.setItem(bCacheKey, JSON.stringify(raw)); } catch (e) {}
    }
    if (sigBrands(next) !== bSig) { showBrands(next, true); }
    else { $('b-load').hidden = true; updateSyncTime(); }
  }, failBrands);
  if (brandLoader.info) {
    bCacheKey = 'cat_b_v7_' + brandLoader.info.id + '_' + (B_TAB || brandLoader.info.gid);
  }

  /* =========================================================================
     KHỞI ĐỘNG & GẮN SỰ KIỆN
     ========================================================================= */
  if (CFG.productTitle) { $('p-title').textContent = CFG.productTitle; }
  if (CFG.productSubtitle) { $('p-sub').textContent = CFG.productSubtitle; }
  if (CFG.brandTitle) { $('b-title').textContent = CFG.brandTitle; }
  if (CFG.brandSubtitle) { $('b-sub').textContent = CFG.brandSubtitle; }
  if (CFG.credit) { $('cat-credit').textContent = CFG.credit; }
  if (CFG.reportUrl && (safeUrl(CFG.reportUrl) || /^mailto:/i.test(CFG.reportUrl))) {
    $('cat-report').innerHTML = '<a href="' + esc(CFG.reportUrl) + '">' + esc(CFG.reportText || 'Báo lỗi liên kết') + '</a>';
  }

  /* Sự kiện Phần 1: Sản phẩm */
  $('p-q').addEventListener('input', function (e) {
    var v = e.target.value;
    clearTimeout(pTimer);
    pTimer = setTimeout(function () { pQ = v; renderProducts(); }, 45);
  });
  $('p-clear').addEventListener('click', function () {
    pQ = ''; fCat = ''; fBrand = ''; fPlace = ''; fHot = false;
    $('p-q').value = '';
    $('p-brand').value = '';
    $('p-place').value = '';
    renderProducts();
    $('p-q').focus();
  });
  $('p-tags').addEventListener('click', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'BUTTON') { return; }
    if (el.hasAttribute('data-hot')) {
      fHot = !fHot;
      renderProducts();
    } else if (el.hasAttribute('data-c')) {
      var c = el.getAttribute('data-c');
      if (c === '') { fCat = ''; fHot = false; }
      else { fCat = (fCat === c) ? '' : c; }
      renderProducts();
    }
  });
  $('p-brand').addEventListener('change', function (e) { fBrand = e.target.value; renderProducts(); });
  $('p-place').addEventListener('change', function (e) { fPlace = e.target.value; renderProducts(); });

  /* Sự kiện Phần 2: Thương hiệu */
  $('b-cat').addEventListener('change', function (e) { bfCat = e.target.value; renderBrands(); });
  $('b-brand').addEventListener('change', function (e) { bfBrand = e.target.value; renderBrands(); });
  $('b-place').addEventListener('change', function (e) { bfPlace = e.target.value; renderBrands(); });
  $('b-clear').addEventListener('click', function () {
    bfCat = ''; bfBrand = ''; bfPlace = '';
    $('b-cat').value = '';
    $('b-brand').value = '';
    $('b-place').value = '';
    renderBrands();
  });

  /* Hiển thị nhanh từ bộ nhớ đệm nếu có */
  if (CFG.cache) {
    if (pCacheKey) {
      try {
        var pc = localStorage.getItem(pCacheKey);
        if (pc) {
          var pp = normalizeProducts(JSON.parse(pc));
          if (pp.length) { showProducts(pp, false); }
        }
      } catch (e) {}
    }
    if (bCacheKey) {
      try {
        var bc = localStorage.getItem(bCacheKey);
        if (bc) {
          var bp = normalizeBrands(JSON.parse(bc));
          if (bp.length) { showBrands(bp, false); }
        }
      } catch (e) {}
    }
  }

  function fetchAll(force) {
    productLoader.fetch(force);
    brandLoader.fetch(force);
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
