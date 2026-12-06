/*!
 * trip-map.js — 旅遊行程共用「互動路線地圖」模組（Leaflet + OpenStreetMap）
 *
 * 功能
 *   • 依天數切換路線（chips），地點以圓點標示：實心＝主行程、空心＝備選。
 *   • 點圓點 → 在圓點上方彈出「地點名稱」小視窗；可同時開多個，
 *     再點「同一個圓點」才會關閉它（點其他圓點不會關掉已開的）。
 *   • 點名稱小視窗 → 展開並跳到下方行程說明（有 pid 時跳到該地點，否則跳到整個行程卡片）。
 *   • 地圖工具列：「顯示全部地名」「關閉全部地名」。
 *   • 行程卡片上的「看地圖位置」連結呼叫 focusItem(id)（init 時自動掛到 window）。
 *
 * 用法（頁面需先載入 Leaflet 1.9.x 的 CSS 與 JS，再載入本檔）
 *   <div class="map-dashboard" id="trip-map-card">
 *     <div class="route-chips" id="route-chips"></div>
 *     <div id="trip-map"></div>
 *   </div>
 *   <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
 *   <script src="../shared/trip-map.js"></script>
 *   <script>
 *     TripMap.init({
 *       data: [ { day: 'day1', color: '#6f8ba6', label: 'Day 1 · 12/5', items: [
 *                 { id: 'day1-i1', n: 1, time: '10:50 - 14:30', multi: false,
 *                   pts: [ { ll: [31.23, 121.48], main: true, name: '地點名稱（細節會被省略）',
 *                            tag: '1', pid: 'day1-i1-p1' } ] } ] } ],
 *       allLabel: '全部 4 天'
 *     });
 *   </script>
 *
 * 資料欄位
 *   day / color / label        路線代號、顏色、chip 文字（day 會用在 item id 前綴：'day1-i1' → 'day1'）
 *   hideInAll                  true＝「全部」檢視時不顯示這條路線
 *   item.id / n / time / multi 行程卡片 id（HTML 上同 id）、順序號碼、時間、是否多地點
 *   pt.ll                      [緯度, 經度]（WGS84，OSM 底圖用；中國地圖 App 用 GCJ-02，勿混用）
 *   pt.main                    true＝實心主行程；false＝空心備選
 *   pt.name                    顯示在小視窗的名稱；括號（）( ) 之後的說明會自動省略，可用 pt.short 覆寫
 *   pt.tag                     圓點上的文字（可省略：自動用 n，multi 且 main 時加字母 a、b…，字母取自 pt.seq）
 *   pt.pid                     下方地點區塊的 id，點小視窗時跳到這裡（可省略）
 *
 * 選項（皆可省略）
 *   mapId='trip-map'  cardId='trip-map-card'  chipsId='route-chips'  allLabel='全部'
 *   dayCardSelector='.day-section'（跳轉時會移除其 collapsed 類別以展開）
 *
 * 回傳 { show(day), focusItem(id), jumpTo(id, pid), showAllTips(), hideAllTips() }
 */
(function (global) {
    'use strict';

    var CSS = [
        '.tm-map{height:460px;width:100%;background:#e9e5e1;z-index:0}',
        '@media (max-width:600px){.tm-map{height:380px}}',
        '.route-chips{display:flex;flex-wrap:wrap;gap:6px;padding:10px 12px;background:#fff;border-bottom:1px solid #eae5e1}',
        '.route-chip{font:inherit;font-size:12.5px;padding:4px 10px;cursor:pointer;color:#6e6762;background:#fff;border:1.5px solid #d9d2cc;border-radius:14px}',
        '.route-chip.active{color:#fff;border-color:transparent}',
        '.tm-tools{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}',
        '.tm-tool{font:inherit;font-size:12.5px;padding:4px 10px;cursor:pointer;color:#6e6762;background:#fff;border:1.5px dashed #c2b8b2;border-radius:14px}',
        '.tm-tool:hover{background:#f0ece8}',
        '.route-hint{padding:8px 12px;font-size:12px;color:#a3968e;background:#faf9f7}',
        '.map-fail{padding:40px 16px;text-align:center;color:#a3968e}',
        '.pin{width:26px;height:26px;border-radius:50%;color:#fff;font-size:12px;font-weight:bold;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);cursor:pointer;white-space:nowrap}',
        '.pin.wide{width:auto;min-width:26px;padding:0 6px;border-radius:13px}',
        '.pin.dot{width:auto;height:26px;min-width:26px;padding:0 6px;border-radius:13px;background:#fff!important;border-width:2px;border-style:solid}',
        '.pin.pulse{animation:pinpulse .6s ease 3}',
        '@keyframes pinpulse{50%{transform:scale(1.5)}}',
        '.route-arrow{font-size:11px;line-height:11px;text-align:center;text-shadow:0 0 2px #fff,0 0 2px #fff}',
        /* 點位名稱小視窗 */
        '.tm-tip{display:none;position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);width:max-content;max-width:170px;padding:4px 10px;',
        'border:1.5px solid #8c7b70;border-radius:8px;background:#fff;color:#4a443f;font-size:12.5px;font-weight:normal;line-height:1.4;text-align:center;white-space:normal;',
        'cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.25)}',
        '.tm-tip::after{content:"";position:absolute;left:50%;top:100%;width:8px;height:8px;margin-top:-4px;background:#fff;border:solid;border-color:inherit;border-width:0 1.5px 1.5px 0;transform:translateX(-50%) rotate(45deg)}',
        '.tm-tip:hover{background:#fff8e1}',
        '.tm-open .tm-tip{display:block}',
        '.tm-below .tm-tip{bottom:auto;top:calc(100% + 8px)}',
        '.tm-below .tm-tip::after{top:auto;bottom:100%;margin-top:0;margin-bottom:-4px;border-width:1.5px 0 0 1.5px}',
        /* 跳轉後的標示 */
        '.maplink{margin-left:8px;font-size:12px;font-weight:normal;color:#7a8fa3;text-decoration:none;border-bottom:1px dotted #9cb4cc}',
        '.timeline-item.flash{animation:itemflash 1.8s ease}',
        '.spot.flash{animation:itemflash 1.8s ease;border-radius:6px}',
        '@keyframes itemflash{0%,60%{background:#fff6d6;box-shadow:0 0 0 3px #e6c76a}100%{background:#fff;box-shadow:none}}'
    ].join('\n');

    function injectCss() {
        if (document.getElementById('tm-style')) return;
        var s = document.createElement('style');
        s.id = 'tm-style';
        s.textContent = CSS;
        document.head.appendChild(s);
    }

    function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // 小視窗只顯示「地點名稱」：去掉開頭的 ①②… 與括號後的說明
    function shortName(p) {
        if (p.short) return p.short;
        var s = String(p.name).replace(/^[①②③④⑤⑥⑦⑧⑨]\s*/, '');
        var i = s.search(/[（(]/);
        if (i > 0) s = s.slice(0, i);
        return s.trim() || String(p.name);
    }

    function init(opts) {
        opts = opts || {};
        injectCss();
        var DATA = opts.data || [];
        var box = document.getElementById(opts.mapId || 'trip-map');
        var card = document.getElementById(opts.cardId || 'trip-map-card');
        var chipBox = document.getElementById(opts.chipsId || 'route-chips');
        var sectionSel = opts.dayCardSelector || '.day-section';
        if (!box) return null;
        box.classList.add('tm-map');

        function jumpTo(id, sub) {
            var item = document.getElementById(id);
            if (!item) return;
            var el = (sub && document.getElementById(sub)) || item;
            var sec = item.closest(sectionSel);
            if (sec) sec.classList.remove('collapsed');
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.remove('flash');
            void el.offsetWidth;
            el.classList.add('flash');
        }

        if (typeof L === 'undefined') {
            box.innerHTML = '<div class="map-fail">🗺️ 地圖載入失敗（需要網路連線）。行程說明與導航按鈕不受影響。</div>';
            global.focusItem = jumpTo;
            return { jumpTo: jumpTo, focusItem: jumpTo, show: function () {}, showAllTips: function () {}, hideAllTips: function () {} };
        }

        var map = L.map(box, { scrollWheelZoom: false });
        L.tileLayer(opts.tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map);

        var groups = {}, bounds = {}, pins = {}, seen = {}, markers = [];

        // 同座標的點錯開一點，避免完全重疊
        function place(ll) {
            var k = ll[0].toFixed(4) + ',' + ll[1].toFixed(4), n = seen[k] || 0;
            seen[k] = n + 1;
            return [ll[0] + n * 0.0007, ll[1] + n * 0.0007];
        }

        function tagOf(it, p) {
            if (p.tag != null) return String(p.tag);
            return it.n + (it.multi && p.main && p.seq != null ? String.fromCharCode(97 + p.seq) : '');
        }

        function pinIcon(color, text, alt, name) {
            var wide = text.length > 1, w = wide ? 38 : 26, h = 26;
            var style = alt ? 'border-color:' + color + ';color:' + color : 'background:' + color;
            return L.divIcon({
                className: '',
                html: '<div class="pin' + (alt ? ' dot' : '') + (wide ? ' wide' : '') + '" style="' + style + '">' + esc(text) + '</div>' +
                      '<div class="tm-tip" style="border-color:' + color + '">' + esc(name) + '</div>',
                iconSize: [w, h], iconAnchor: [w / 2, h / 2]
            });
        }

        // 小視窗的開／關狀態存在 marker 上；圖層被移除再加回（切換天數）時依狀態還原
        function applyTip(m) {
            var el = m.getElement && m.getElement();
            if (!el) return;
            el.classList.toggle('tm-open', !!m._tmOpen);
            if (m._tmOpen) {
                var y = map.latLngToContainerPoint(m.getLatLng()).y;
                el.classList.toggle('tm-below', y < 60);   // 太靠近地圖上緣時改往下顯示
            }
            m.setZIndexOffset(m._tmBase + (m._tmOpen ? 3000 : 0));
        }
        function setAllTips(open) {
            markers.forEach(function (m) { m._tmOpen = open; applyTip(m); });
        }
        map.on('moveend zoomend', function () {
            markers.forEach(function (m) { if (m._tmOpen) applyTip(m); });
        });

        DATA.forEach(function (d) {
            var g = L.layerGroup(), line = [], pts = [];
            d.items.forEach(function (it) {
                it.pts.forEach(function (p) {
                    var ll = place(p.ll), tag = tagOf(it, p);
                    var m = L.marker(ll, {
                        icon: pinIcon(d.color, tag, !p.main, shortName(p)),
                        zIndexOffset: p.main ? 500 : 0, riseOnHover: true
                    });
                    m._tmBase = p.main ? 500 : 0;
                    m._tmOpen = false;
                    m.on('add', function () { applyTip(m); });
                    m.on('click', function (ev) {
                        var t = ev.originalEvent && ev.originalEvent.target;
                        if (t && t.closest && t.closest('.tm-tip')) { jumpTo(it.id, p.pid); return; }
                        m._tmOpen = !m._tmOpen;
                        applyTip(m);
                    });
                    m.addTo(g);
                    markers.push(m);
                    (pins[it.id] = pins[it.id] || []).push(m);
                    pts.push(ll);
                    if (p.main) line.push(ll);
                });
            });
            L.polyline(line, { color: d.color, weight: 3, opacity: 0.8, dashArray: '7 6' }).addTo(g);
            for (var i = 1; i < line.length; i++) {
                var a = line[i - 1], b = line[i], dy = b[0] - a[0], dx = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180);
                if (Math.abs(dy) + Math.abs(dx) < 0.004) continue;
                var ang = Math.atan2(dx, dy) * 180 / Math.PI;
                L.marker([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], {
                    interactive: false, keyboard: false,
                    icon: L.divIcon({ className: '', iconSize: [12, 12], iconAnchor: [6, 6],
                        html: '<div class="route-arrow" style="color:' + d.color + ';transform:rotate(' + ang + 'deg)">▲</div>' })
                }).addTo(g);
            }
            groups[d.day] = g;
            bounds[d.day] = pts;
        });

        var chips = {};
        function show(day) {
            var all = [];
            DATA.forEach(function (d) {
                var on = day === 'all' ? !d.hideInAll : day === d.day;
                if (on) { map.addLayer(groups[d.day]); all = all.concat(bounds[d.day]); } else { map.removeLayer(groups[d.day]); }
            });
            if (all.length) map.fitBounds(L.latLngBounds(all).pad(0.18));
            Object.keys(chips).forEach(function (k) {
                var c = chips[k], active = k === day;
                c.classList.toggle('active', active);
                c.style.background = active ? (k === 'all' ? '#737980' : c.dataset.color) : '';
            });
        }
        function addChip(key, text, color) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'route-chip'; b.textContent = text; b.dataset.color = color || '';
            b.onclick = function () { show(key); };
            chipBox.appendChild(b); chips[key] = b;
        }
        function addTool(text, title, fn) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'tm-tool'; b.textContent = text; b.title = title;
            b.onclick = fn;
            return b;
        }

        if (chipBox) {
            addChip('all', opts.allLabel || '全部');
            DATA.forEach(function (d) { addChip(d.day, d.label, d.color); });
            var tools = document.createElement('div');
            tools.className = 'tm-tools';
            tools.appendChild(addTool('📍 顯示全部地名', '在地圖上顯示所有地點名稱', function () { setAllTips(true); }));
            tools.appendChild(addTool('✕ 關閉全部地名', '關閉地圖上所有地點名稱', function () { setAllTips(false); }));
            chipBox.appendChild(tools);
        }
        show('all');

        function focusItem(id) {
            show(id.split('-')[0]);
            if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            (pins[id] || []).forEach(function (m) {
                var el = m.getElement && m.getElement(), p = el && el.querySelector('.pin');
                if (p) { p.classList.remove('pulse'); void p.offsetWidth; p.classList.add('pulse'); }
            });
        }
        global.focusItem = focusItem;
        setTimeout(function () { map.invalidateSize(); }, 300);

        return { show: show, focusItem: focusItem, jumpTo: jumpTo,
                 showAllTips: function () { setAllTips(true); }, hideAllTips: function () { setAllTips(false); } };
    }

    global.TripMap = { init: init };
})(window);
