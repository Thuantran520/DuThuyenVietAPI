// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Interactive Leaflet Bay & Hotel Map Widget
   Giữ nguyên bản đồ thực tế tương tác (Leaflet), chỉ đổi phông nền (sepia/parchment)
   cho chế độ Bản Đồ Cổ Điển + hỗ trợ Bản Đồ Chuẩn & Vệ Tinh.
   ========================================================================== */

(function () {
    let leafletPromise = null;

    function injectMapStyles() {
        if (document.querySelector('style[data-dtv-map-style]')) return;
        const st = document.createElement('style');
        st.setAttribute('data-dtv-map-style', '1');
        st.textContent = `
            .dtv-map-shell { border:1.5px solid #c29b61; border-radius:16px; overflow:hidden; background:#fdf6e3; box-shadow:0 10px 26px rgba(15,23,42,0.1); }
            .dtv-map-toolbar { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:12px 16px; background:#f8ebd0; border-bottom:1px solid #d4b483; }
            .dtv-map-tabs { display:inline-flex; gap:5px; background:#e6d2b5; padding:3px; border-radius:999px; }
            .dtv-map-tab { border:none; padding:5px 12px; border-radius:999px; font-size:12.5px; font-weight:700; cursor:pointer; background:transparent; color:#4a2c18; transition:all 0.2s; }
            .dtv-map-tab.active { background:#8b4513; color:#fff; box-shadow:0 2px 6px rgba(139,69,19,0.3); }
            .dtv-map-canvas { width:100%; height:390px; z-index:1; background:#ead2a2; }
            /* Chỉ đổi phông nền gạch bản đồ sang tông giấy cổ điển ấm áp, giữ nguyên toàn bộ bản đồ thật */
            .dtv-map-canvas.theme-vintage .leaflet-tile-pane {
                filter: sepia(0.72) saturate(1.22) contrast(1.05) brightness(0.97) hue-rotate(-8deg);
            }
            .dtv-map-canvas.theme-vintage {
                box-shadow: inset 0 0 36px rgba(92, 58, 30, 0.28);
            }
            .dtv-map-stops { display:flex; flex-wrap:wrap; gap:8px; padding:12px 16px; background:#fdf6e3; border-top:1px solid #e2c89c; }
            .dtv-stop-chip { display:inline-flex; align-items:center; gap:6px; padding:6px 12px; border-radius:999px; border:1px solid #c29b61; background:#fff; color:#3e2723; font-size:12.5px; font-weight:600; cursor:pointer; transition:all 0.2s; }
            .dtv-stop-chip:hover, .dtv-stop-chip.active { border-color:#991b1b; background:#991b1b; color:#fff; }
            .dtv-pin-badge { width:30px; height:30px; border-radius:50%; color:#fff; font-weight:800; font-size:12px; display:flex; align-items:center; justify-content:center; border:2px solid #fef3c7; box-shadow:0 3px 10px rgba(15,23,42,0.38); }
            .dtv-pin-hotel { background:#d97706; width:34px; height:34px; font-size:14px; }
            .dtv-pin-port { background:#1e3a8a; }
            .dtv-pin-stop { background:#991b1b; }
            .dtv-pin-poi { background:#57534e; width:26px; height:26px; font-size:11px; }
        `;
        document.head.appendChild(st);
    }

    function loadLeaflet() {
        injectMapStyles();
        if (window.L && typeof window.L.map === 'function') {
            return Promise.resolve(window.L);
        }
        if (leafletPromise) return leafletPromise;

        leafletPromise = new Promise((resolve, reject) => {
            if (!document.querySelector('link[data-dtv-leaflet]')) {
                const css = document.createElement('link');
                css.rel = 'stylesheet';
                css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
                css.setAttribute('data-dtv-leaflet', '1');
                document.head.appendChild(css);
            }

            const existingScript = document.querySelector('script[data-dtv-leaflet]');
            if (existingScript) {
                existingScript.addEventListener('load', () => resolve(window.L));
                existingScript.addEventListener('error', reject);
                return;
            }

            const s = document.createElement('script');
            s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
            s.async = true;
            s.setAttribute('data-dtv-leaflet', '1');
            s.onload = () => resolve(window.L);
            s.onerror = () => reject(new Error('Không thể tải Leaflet'));
            document.head.appendChild(s);
        });

        return leafletPromise;
    }

    function getCruiseStops(destinationName) {
        const d = (destinationName || '').toLowerCase();
        if (d.includes('lan hạ') || d.includes('cát bà')) {
            return {
                bayLabel: 'Vịnh Lan Hạ - Đảo Cát Bà',
                center: [20.785, 107.075],
                gmapsQuery: '20.7850,107.0750',
                stops: [
                    { name: 'Cảng Tuần Châu / Bến Phà Gót', coords: [20.9165, 106.9822], type: 'port', desc: 'Điểm đón khách & làm thủ tục lên xuồng cao tốc.' },
                    { name: 'Cảng Gia Luận (Đảo Cát Bà)', coords: [20.8406, 107.0398], type: 'stop', desc: 'Cửa ngõ đón khách chính tại Vịnh Lan Hạ.' },
                    { name: 'Hang Sáng - Hang Tối', coords: [20.7812, 107.0884], type: 'stop', desc: 'Trải nghiệm chèo kayak xuyên hang đá vôi trên vịnh.' },
                    { name: 'Bãi Tắm Ba Trái Đào', coords: [20.7365, 107.1055], type: 'stop', desc: 'Tắm biển nước trong xanh giữa quần đảo hoang sơ.' }
                ]
            };
        }
        if (d.includes('bái tử long')) {
            return {
                bayLabel: 'Vịnh Bái Tử Long - Hạ Long',
                center: [20.985, 107.22],
                gmapsQuery: '20.9850,107.2200',
                stops: [
                    { name: 'Cảng Tàu Khách Quốc Tế Hạ Long', coords: [20.9554, 107.0432], type: 'port', desc: 'Bến cảng xuất phát sang khu vực Vịnh Bái Tử Long.' },
                    { name: 'Khu Sinh Thái Vịnh Bái Tử Long', coords: [20.9688, 107.1852], type: 'stop', desc: 'Không gian yên tĩnh ít tàu thuyền qua lại.' },
                    { name: 'Hang Thiên Cảnh Sơn', coords: [20.9225, 107.2314], type: 'stop', desc: 'Hang động thạch nhũ cổ kính bậc nhất vịnh.' },
                    { name: 'Làng Chài Vung Viêng', coords: [20.8920, 107.2468], type: 'stop', desc: 'Tham quan nuôi ngọc trai & chèo thuyền nan.' }
                ]
            };
        }
        return {
            bayLabel: 'Vịnh Hạ Long (Di sản UNESCO)',
            center: [20.885, 107.055],
            gmapsQuery: '20.8850,107.0550',
            stops: [
                { name: 'Cảng Quốc Tế Tuần Châu', coords: [20.9288, 106.9854], type: 'port', desc: 'Bến du thuyền tiêu chuẩn 5 sao tại Đảo Tuần Châu.' },
                { name: 'Hòn Trống Mái (Hòn Gà Chọi)', coords: [20.8878, 107.0566], type: 'stop', desc: 'Biểu tượng du lịch Vịnh Hạ Long nổi tiếng.' },
                { name: 'Hang Sửng Sốt', coords: [20.8442, 107.0942], type: 'stop', desc: 'Hang động rộng lớn và tráng lệ nhất Vịnh Hạ Long.' },
                { name: 'Đảo Ti Tốp', coords: [20.8586, 107.0792], type: 'stop', desc: 'Leo đỉnh ngắm toàn cảnh vịnh 360° & tắm biển.' }
            ]
        };
    }

    function getHotelCoordinates(hotel) {
        const text = `${hotel.district || ''} ${hotel.address || ''} ${hotel.name || ''}`.toLowerCase();
        if (text.includes('đảo rều') || text.includes('vinpearl')) {
            return { coords: [20.9522, 107.0195], area: 'Đảo Rều, Bãi Cháy' };
        }
        if (text.includes('tuần châu')) {
            return { coords: [20.9315, 106.9875], area: 'Khu Đảo Tuần Châu' };
        }
        if (text.includes('hòn gai') || text.includes('bảo tàng') || text.includes('trần quốc nghiễn')) {
            return { coords: [20.9498, 107.0872], area: 'Trung tâm Hòn Gai' };
        }
        if (text.includes('hùng thắng') || text.includes('marina')) {
            return { coords: [20.9532, 107.0112], area: 'Hạ Long Marina - Hùng Thắng' };
        }
        return { coords: [20.9565, 107.0418], area: hotel.district || 'Bãi Cháy, TP. Hạ Long' };
    }

    const HALONG_LANDMARKS = [
        { name: 'Cảng Du Thuyền Tuần Châu', coords: [20.9288, 106.9854], desc: 'Cách trung tâm Bãi Cháy ~10 phút đi xe' },
        { name: 'Cảng Tàu Quốc Tế Hạ Long (Sun Port)', coords: [20.9554, 107.0432], desc: 'Bến xuất phát chính ngay trung tâm Bãi Cháy' },
        { name: 'Sun World Hạ Long Complex', coords: [20.9577, 107.0493], desc: 'Công viên giải trí & Cáp treo Nữ Hoàng' },
        { name: 'Bảo Tàng Quảng Ninh', coords: [20.9462, 107.0982], desc: 'Điểm check-in nổi bật khu vực Hòn Gai' }
    ];

    function buildPinIcon(L, label, cls) {
        return L.divIcon({
            className: '',
            html: `<div class="dtv-pin-badge ${cls}">${label}</div>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16],
            popupAnchor: [0, -14]
        });
    }

    function parseCoordsFromUrl(url) {
        if (!url || typeof url !== 'string') return null;
        const clean = url.split('#dtvstops=')[0];
        const mAt = clean.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
        if (mAt) return { lat: Number(mAt[1]), lng: Number(mAt[2]) };
        const mQ = clean.match(/[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
        if (mQ) return { lat: Number(mQ[1]), lng: Number(mQ[2]) };
        const mRaw = clean.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
        if (mRaw) return { lat: Number(mRaw[1]), lng: Number(mRaw[2]) };
        return null;
    }

    function resolveCustomCoords(entity) {
        if (!entity) return null;
        if (entity.latitude != null && entity.longitude != null && !isNaN(Number(entity.latitude)) && !isNaN(Number(entity.longitude))) {
            const lat = Number(entity.latitude), lng = Number(entity.longitude);
            if (lat !== 0 && lng !== 0) return [lat, lng];
        }
        const parsed = parseCoordsFromUrl(entity.mapUrl);
        if (parsed && !isNaN(parsed.lat) && !isNaN(parsed.lng)) {
            return [parsed.lat, parsed.lng];
        }
        return null;
    }

    function parseCustomStopsFromMapUrl(mapUrl) {
        if (!mapUrl || typeof mapUrl !== 'string') return null;
        const idx = mapUrl.indexOf('#dtvstops=');
        if (idx < 0) return null;
        try {
            const raw = decodeURIComponent(mapUrl.slice(idx + 10));
            const arr = JSON.parse(raw);
            if (Array.isArray(arr) && arr.length > 0) {
                return arr.filter(s => s && s.name && Array.isArray(s.coords) && s.coords.length === 2);
            }
        } catch {}
        return null;
    }

    async function renderInteractiveMap(options) {
        injectMapStyles();
        const root = document.getElementById(options.containerId);
        if (!root) return;

        const mapUid = 'dtvMapCanvas_' + Math.random().toString(36).slice(2, 8);
        const mode = options.mode || 'cruise';
        let titleText = '';
        let subtitleText = '';
        let gmapsUrl = '';
        let fallbackQuery = '';
        let pins = [];
        let centerCoords = [20.9288, 106.9854];
        let zoomLevel = 12;

        if (mode === 'hotel') {
            const hotel = options.hotel || {};
            const info = getHotelCoordinates(hotel);
            const custom = resolveCustomCoords(hotel);
            const customStops = parseCustomStopsFromMapUrl(hotel.mapUrl);
            centerCoords = custom || info.coords;
            zoomLevel = 13;
            titleText = hotel.name || 'Vị trí Khách sạn';
            subtitleText = `${hotel.address || info.area} · Bấm vào các điểm bên dưới để xem vị trí trên bản đồ`;
            fallbackQuery = custom ? `${custom[0]},${custom[1]}` : `${hotel.name || ''}, ${hotel.address || 'Hạ Long'}, Quảng Ninh`;
            const cleanHotelMapUrl = (hotel.mapUrl || '').split('#dtvstops=')[0];
            gmapsUrl = cleanHotelMapUrl && cleanHotelMapUrl.startsWith('http')
                ? cleanHotelMapUrl
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`;

            if (customStops && customStops.length > 0) {
                customStops.forEach((st, idx) => {
                    pins.push({
                        label: String(idx + 1),
                        cls: idx === 0 ? 'dtv-pin-hotel' : 'dtv-pin-poi',
                        name: st.name,
                        coords: [Number(st.coords[0]), Number(st.coords[1])],
                        desc: st.desc || 'Điểm kết nối trong lộ trình khách sạn'
                    });
                });
            } else {
                pins.push({
                    label: '1',
                    cls: 'dtv-pin-hotel',
                    name: hotel.name || 'Khách sạn đã chọn',
                    coords: centerCoords,
                    desc: `${hotel.address || info.area} (Check-in ${hotel.checkInTime || '14:00'} / Check-out ${hotel.checkOutTime || '12:00'})`
                });
                HALONG_LANDMARKS.forEach((lm, idx) => {
                    pins.push({
                        label: String(idx + 2),
                        cls: 'dtv-pin-poi',
                        name: lm.name,
                        coords: lm.coords,
                        desc: lm.desc
                    });
                });
            }
        } else {
            const cruise = options.cruise || {};
            const bay = getCruiseStops(cruise.destinationName);
            const custom = resolveCustomCoords(cruise);
            const customStops = parseCustomStopsFromMapUrl(cruise.mapUrl);
            centerCoords = (customStops && customStops[0] ? customStops[0].coords : null) || custom || bay.center;
            zoomLevel = 11;
            titleText = `Hải trình ${bay.bayLabel}`;
            subtitleText = `${(customStops || bay.stops).length} điểm nổi bật · Bấm vào từng điểm bên dưới để phóng to vị trí`;
            fallbackQuery = custom ? `${custom[0]},${custom[1]}` : bay.gmapsQuery;
            const cleanCruiseMapUrl = (cruise.mapUrl || '').split('#dtvstops=')[0];
            gmapsUrl = cleanCruiseMapUrl && cleanCruiseMapUrl.startsWith('http')
                ? cleanCruiseMapUrl
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`;

            const sourceStops = (customStops && customStops.length > 0) ? customStops : bay.stops;
            const stops = sourceStops.map((st, idx) => ({
                label: String(idx + 1),
                cls: (st.type === 'port' || idx === 0) ? 'dtv-pin-port' : 'dtv-pin-stop',
                name: st.name,
                coords: (idx === 0 && custom && !customStops) ? custom : [Number(st.coords[0]), Number(st.coords[1])],
                desc: st.desc || 'Điểm dừng tham quan trên hải trình'
            }));
            pins.push(...stops);
        }

        root.innerHTML = `
            <div class="dtv-map-shell">
                <div class="dtv-map-toolbar">
                    <div>
                        <div style="font-weight:800; color:#2c1810; font-size:0.98rem; display:flex; align-items:center; gap:6px;"><img src="/images/icons/location-pin.png" style="width:18px;height:18px;object-fit:contain;" alt=""> ${titleText}</div>
                        <div style="font-size:0.82rem; color:#5c3a1e; margin-top:2px;">${subtitleText}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <div class="dtv-map-tabs">
                            <button type="button" class="dtv-map-tab active" data-layer="vintage">Nền Cổ Điển</button>
                            <button type="button" class="dtv-map-tab" data-layer="street">Bản Đồ Chuẩn</button>
                            <button type="button" class="dtv-map-tab" data-layer="satellite">Vệ Tinh</button>
                        </div>
                        <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="padding:6px 12px; border-radius:999px; background:#3e2723; color:#fef3c7; font-size:12px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:4px;"><img src="/images/icons/arrow-up-right.png" style="width:14px;height:14px;object-fit:contain;" alt=""> Mở Google Maps</a>
                    </div>
                </div>
                <div id="${mapUid}" class="dtv-map-canvas theme-vintage"></div>
                <div class="dtv-map-stops" id="${mapUid}_stops"></div>
            </div>
        `;

        try {
            const L = await loadLeaflet();
            const mapEl = document.getElementById(mapUid);
            const map = L.map(mapUid, { scrollWheelZoom: false }).setView(centerCoords, zoomLevel);

            const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                attribution: '&copy; OpenStreetMap'
            });
            const satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                maxZoom: 18,
                attribution: '&copy; Esri Satellite'
            });

            streetLayer.addTo(map);

            const markers = [];
            pins.forEach(p => {
                const m = L.marker(p.coords, { icon: buildPinIcon(L, p.label, p.cls) })
                    .addTo(map)
                    .bindPopup(`<div style="min-width:175px;"><strong style="color:#0f172a;">${p.name}</strong><p style="margin:5px 0 0;font-size:12.5px;color:#475569;">${p.desc}</p></div>`);
                markers.push(m);
            });

            if (pins.length >= 2) {
                L.polyline(pins.map(p => p.coords), {
                    color: '#991b1b',
                    weight: 3.5,
                    opacity: 0.9,
                    dashArray: '8, 8'
                }).addTo(map);
                const group = L.featureGroup(markers);
                map.fitBounds(group.getBounds().pad(0.18));
            } else if (markers.length > 0) {
                markers[0].openPopup();
            }

            // Chuyển đổi phông nền: Nền Cổ Điển (Sepia Parchment) / Bản Đồ Chuẩn / Vệ Tinh
            const layerBtns = root.querySelectorAll('.dtv-map-tab');
            layerBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    layerBtns.forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const modeAttr = btn.getAttribute('data-layer');
                    if (modeAttr === 'satellite') {
                        mapEl?.classList.remove('theme-vintage');
                        if (map.hasLayer(streetLayer)) map.removeLayer(streetLayer);
                        satLayer.addTo(map);
                    } else if (modeAttr === 'street') {
                        mapEl?.classList.remove('theme-vintage');
                        if (map.hasLayer(satLayer)) map.removeLayer(satLayer);
                        if (!map.hasLayer(streetLayer)) streetLayer.addTo(map);
                    } else {
                        // vintage: giữ nguyên bản đồ thật, chỉ phủ tông màu giấy cổ điển lên nền bản đồ
                        mapEl?.classList.add('theme-vintage');
                        if (map.hasLayer(satLayer)) map.removeLayer(satLayer);
                        if (!map.hasLayer(streetLayer)) streetLayer.addTo(map);
                    }
                });
            });

            // Danh sách nút bấm điểm dừng bên dưới
            const stopsEl = document.getElementById(`${mapUid}_stops`);
            if (stopsEl) {
                stopsEl.innerHTML = pins.map((p, i) => `
                    <button type="button" class="dtv-stop-chip ${i === 0 ? 'active' : ''}" data-idx="${i}">
                        <span>${p.label}</span>
                        <span>${p.name}</span>
                    </button>
                `).join('');
                stopsEl.querySelectorAll('.dtv-stop-chip').forEach(btn => {
                    btn.addEventListener('click', () => {
                        stopsEl.querySelectorAll('.dtv-stop-chip').forEach(b => b.classList.remove('active'));
                        btn.classList.add('active');
                        const i = Number(btn.getAttribute('data-idx'));
                        const target = pins[i];
                        if (!target) return;
                        map.flyTo(target.coords, 14, { duration: 0.8 });
                        if (markers[i]) markers[i].openPopup();
                    });
                });
            }

            setTimeout(() => map.invalidateSize(), 250);
        } catch (err) {
            const canvas = document.getElementById(mapUid);
            if (canvas) {
                canvas.innerHTML = `<iframe title="Bản đồ vị trí" src="https://maps.google.com/maps?q=${encodeURIComponent(fallbackQuery)}&z=13&output=embed" width="100%" height="390" style="border:0; display:block;" loading="lazy"></iframe>`;
            }
        }
    }

    window.DtvMap = { render: renderInteractiveMap, parseCoordsFromUrl };
})();
