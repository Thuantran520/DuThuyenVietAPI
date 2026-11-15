// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Web System Icon Picker, Amenity Manager & Fast Route Builder
   1. Chỉ cho phép chọn Icon từ Bộ Icon Hệ Thống Web (/images/icons/*.svg, *.png)
      (Không cho phép chọn Emoji của Windows)
   2. Hỗ trợ tải lên trực tiếp file Icon (.svg, .png) nếu chưa cập nhật kịp bộ icon
   3. Cho phép xóa trực tiếp từng mục Tiện Ích khỏi hệ thống
   4. Tích hợp Bộ Công Cụ Nhập Nhanh Vị Trí, Bến Cảng & Thiết Lập Lộ Trình Đa Điểm
   ========================================================================== */

(function () {
    const FALLBACK_SYSTEM_ICONS = [
        { url: '/images/icons/swimming-pool.png', label: 'Hồ bơi / Bể sục' },
        { url: '/images/icons/spa-massage.png', label: 'Spa & Massage' },
        { url: '/images/icons/wifi.png', label: 'Wi-Fi tốc độ cao' },
        { url: '/images/icons/cabin-bed.png', label: 'Phòng nghỉ hạng sang' },
        { url: '/images/icons/cruise-yacht.png', label: 'Du thuyền 5 sao' },
        { url: '/images/icons/ha-long-bay.png', label: 'View Vịnh Hạ Long' },
        { url: '/images/icons/special-offer.png', label: 'Dịch vụ đặc biệt' },
        { url: '/images/icons/star-filled.png', label: 'Tiêu chuẩn 5 sao' },
        { url: '/images/icons/guide-book.png', label: 'Hướng dẫn viên / Tour' },
        { url: '/images/icons/camera.png', label: 'Điểm check-in / Chụp ảnh' },
        { url: '/images/icons/location-pin.png', label: 'Đưa đón tận nơi' },
        { url: '/images/icons/phone-hotline.png', label: 'Quản gia 24/7' },
        { url: '/images/icons/ticket.png', label: 'Vé tham quan trọn gói' },
        { url: '/images/icons/travel-tip.png', label: 'Trải nghiệm bản địa' },
        { url: '/images/icons/ship-front.png', label: 'Boong tắm nắng Sundeck' },
        { url: '/images/icons/departure-calendar.png', label: 'Lịch trình linh hoạt' },
        { url: '/images/icons/check.png', label: 'Tiện nghi tiêu chuẩn' },
        { url: '/images/Direction.svg', label: 'La bàn / Hải trình (SVG)' }
    ];

    let cachedSystemIcons = null;

    function injectPickerStyles() {
        if (document.getElementById('dtvAmenityRouteStyles')) return;
        const st = document.createElement('style');
        st.id = 'dtvAmenityRouteStyles';
        st.textContent = `
            .dtv-sysicon-trigger {
                display:inline-flex; align-items:center; gap:7px; padding:7px 11px;
                border:1.5px solid #cbd5e1; border-radius:8px; background:#f8fafc;
                cursor:pointer; font-size:12.5px; font-weight:700; color:#0f172a; white-space:nowrap;
            }
            .dtv-sysicon-trigger:hover { border-color:#0d9488; background:#f0fdfa; }
            .dtv-sysicon-trigger img { width:20px; height:20px; object-fit:contain; }
            .dtv-sysicon-popover {
                display:none; position:fixed; inset:0; background:rgba(15,23,42,0.55);
                z-index:9999; align-items:center; justify-content:center; padding:16px;
            }
            .dtv-sysicon-popover.open { display:flex; }
            .dtv-sysicon-dialog {
                background:#fff; border-radius:16px; padding:22px; width:95%; max-width:680px;
                max-height:86vh; display:flex; flex-direction:column; box-shadow:0 24px 48px rgba(15,23,42,0.28);
            }
            .dtv-sysicon-grid {
                display:grid; grid-template-columns:repeat(auto-fill, minmax(115px, 1fr));
                gap:10px; overflow-y:auto; padding:6px 2px; margin-top:12px; max-height:360px;
            }
            .dtv-sysicon-cell {
                border:1.5px solid #e2e8f0; border-radius:10px; padding:10px 8px;
                display:flex; flex-direction:column; align-items:center; gap:6px;
                cursor:pointer; background:#f8fafc; text-align:center; transition:all 0.15s;
            }
            .dtv-sysicon-cell:hover, .dtv-sysicon-cell.active {
                border-color:#0d9488; background:#f0fdfa; transform:translateY(-2px);
            }
            .dtv-sysicon-cell img { width:28px; height:28px; object-fit:contain; }
            .dtv-sysicon-cell span { font-size:11px; color:#334155; font-weight:600; word-break:break-word; line-height:1.25; }
            .amenity-pick { position:relative; padding-right:32px !important; }
            .btn-del-amenity-chip {
                position:absolute; right:6px; top:50%; transform:translateY(-50%);
                width:20px; height:20px; border-radius:50%; border:none;
                padding:0 !important; margin:0 !important; line-height:0 !important; box-sizing:border-box;
                background:#fee2e2; color:#dc2626; font-size:11px; font-weight:800;
                display:inline-flex; align-items:center; justify-content:center;
                cursor:pointer; opacity:0.75; transition:all 0.15s;
            }
            .btn-del-amenity-chip:hover { opacity:1; background:#dc2626; color:#fff; }
            /* Fast Location & Multi-Stop Route Builder */
            .dtv-route-studio {
                margin-top:18px; padding:16px; border:1.5px solid #cbd5e1;
                border-radius:14px; background:#f8fafc;
            }
            .dtv-loc-cat-tabs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px; }
            .dtv-loc-cat-tab {
                border:1px solid #cbd5e1; background:#fff; color:#334155;
                padding:5px 11px; border-radius:999px; font-size:12px; font-weight:700; cursor:pointer;
            }
            .dtv-loc-cat-tab.active { background:#0d9488; color:#fff; border-color:#0d9488; }
            .dtv-loc-presets-grid {
                display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr));
                gap:8px; max-height:195px; overflow-y:auto; padding:4px 2px;
            }
            .dtv-loc-preset-card {
                background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:8px 10px;
                display:flex; flex-direction:column; justify-content:space-between; gap:6px;
            }
            .dtv-stop-row {
                display:flex; align-items:center; justify-content:space-between; gap:8px;
                background:#fff; border:1px solid #cbd5e1; border-radius:9px; padding:7px 10px; margin-bottom:6px;
                font-size:12.5px;
            }
        `;
        document.head.appendChild(st);
    }

    async function fetchSystemIcons(forceReload) {
        if (cachedSystemIcons && !forceReload) return cachedSystemIcons;
        try {
            const res = await fetch('/api/Amenities/SystemIcons');
            if (res.ok) {
                const list = await res.json();
                if (Array.isArray(list) && list.length > 0) {
                    cachedSystemIcons = list;
                    return cachedSystemIcons;
                }
            }
        } catch {}
        cachedSystemIcons = FALLBACK_SYSTEM_ICONS;
        return cachedSystemIcons;
    }

    function renderIcon(iconClass) {
        const safeUrl = (iconClass && (iconClass.includes('/') || iconClass.includes('.')))
            ? iconClass
            : '/images/icons/special-offer.png';
        return `<img src="${safeUrl}" alt="" style="width:20px;height:20px;object-fit:contain;" onerror="this.src='/images/icons/special-offer.png'">`;
    }

    async function uploadIconFileToServer(file, token) {
        if (!file) return null;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (ext !== 'svg' && ext !== 'png') {
            if (window.Popup) Popup.show('Sai định dạng', 'Chỉ cho phép tải lên file icon định dạng .SVG hoặc .PNG!', 'warning');
            else alert('Chỉ cho phép tải lên file icon .SVG hoặc .PNG!');
            return null;
        }

        const fd = new FormData();
        fd.append('file', file);

        try {
            let res = await fetch('/api/Amenities/UploadIcon', {
                method: 'POST',
                headers: token ? { 'Authorization': 'Bearer ' + token } : {},
                body: fd
            });
            if (!res.ok && ext === 'png') {
                // Fallback sang /api/Upload nếu server chưa kịp restart endpoint mới
                res = await fetch('/api/Upload', {
                    method: 'POST',
                    headers: token ? { 'Authorization': 'Bearer ' + token } : {},
                    body: fd
                });
            }
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.url) {
                await fetchSystemIcons(true);
                return data.url;
            }
            const msg = data.message || 'Không thể tải icon lên máy chủ.';
            if (window.Popup) Popup.show('Lỗi tải icon', msg, 'error');
            else alert(msg);
            return null;
        } catch {
            if (window.Popup) Popup.show('Lỗi kết nối', 'Không thể kết nối máy chủ khi tải icon.', 'error');
            return null;
        }
    }

    function openSystemIconModal({ currentIcon, token, onSelect }) {
        injectPickerStyles();
        let pop = document.getElementById('dtvSysIconModal');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'dtvSysIconModal';
            pop.className = 'dtv-sysicon-popover';
            document.body.appendChild(pop);
        }

        pop.innerHTML = `
            <div class="dtv-sysicon-dialog">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
                    <div>
                        <h3 style="margin:0; font-size:1.15rem; color:#0f172a;">Bộ Icon Hệ Thống Web (Chuẩn SVG / PNG)</h3>
                        <div style="font-size:12px; color:#64748b; margin-top:3px;">Nhân viên chỉ được sử dụng bộ icon hệ thống web (không dùng icon/emoji của Windows). Nếu thiếu có thể nạp thêm file <strong>.svg</strong> hoặc <strong>.png</strong>.</div>
                    </div>
                    <button type="button" id="btnCloseSysIconModal" style="border:none; background:#f1f5f9; color:#475569; width:32px; height:32px; padding:0 !important; margin:0 !important; line-height:0; box-sizing:border-box; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; cursor:pointer;" title="Đóng"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                </div>

                <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-top:12px;">
                    <input type="text" id="inpSearchSysIcon" placeholder="Tìm tên icon trong hệ thống (VD: pool, spa, wifi, cabin...)" style="flex:1; padding:8px 12px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px;">
                    <input type="file" id="inpUploadSysIconFile" accept=".svg,.png,image/svg+xml,image/png" style="display:none;">
                    <button type="button" id="btnTriggerUploadSysIcon" style="padding:8px 14px; border-radius:8px; border:1.5px solid #0d9488; background:#f0fdfa; color:#0f766e; font-weight:700; font-size:12.5px; cursor:pointer; display:inline-flex; align-items:center; gap:6px;"><img src="/images/icons/plus.png" style="width:14px;height:14px;object-fit:contain;" alt=""> Nạp Icon Mới (.SVG / .PNG)</button>
                </div>

                <div id="sysIconGridContainer" class="dtv-sysicon-grid">
                    <p style="color:#64748b; grid-column:1/-1;">Đang tải bộ icon hệ thống...</p>
                </div>
            </div>
        `;

        pop.classList.add('open');

        const gridEl = document.getElementById('sysIconGridContainer');
        const searchEl = document.getElementById('inpSearchSysIcon');
        const fileEl = document.getElementById('inpUploadSysIconFile');

        async function renderIconsList(kw) {
            const list = await fetchSystemIcons(false);
            const q = (kw || '').trim().toLowerCase();
            const filtered = q ? list.filter(ic => (ic.label || ic.fileName || '').toLowerCase().includes(q)) : list;
            if (!filtered.length) {
                gridEl.innerHTML = '<p style="color:#64748b; grid-column:1/-1; text-align:center;">Không tìm thấy icon khớp từ khóa. Bạn có thể bấm "Nạp Icon Mới (.SVG / .PNG)" để tải thêm.</p>';
                return;
            }
            gridEl.innerHTML = filtered.map(ic => `
                <div class="dtv-sysicon-cell ${ic.url === currentIcon ? 'active' : ''}" data-url="${ic.url}">
                    <img src="${ic.url}" alt="${ic.label || ''}" onerror="this.src='/images/icons/special-offer.png'">
                    <span>${ic.label || ic.fileName}</span>
                </div>
            `).join('');

            gridEl.querySelectorAll('.dtv-sysicon-cell').forEach(cell => {
                cell.addEventListener('click', () => {
                    const url = cell.getAttribute('data-url');
                    pop.classList.remove('open');
                    if (typeof onSelect === 'function') onSelect(url);
                });
            });
        }

        renderIconsList('');

        searchEl?.addEventListener('input', () => renderIconsList(searchEl.value));
        document.getElementById('btnCloseSysIconModal')?.addEventListener('click', () => pop.classList.remove('open'));
        document.getElementById('btnTriggerUploadSysIcon')?.addEventListener('click', () => fileEl?.click());

        fileEl?.addEventListener('change', async () => {
            const f = fileEl.files && fileEl.files[0];
            if (!f) return;
            const uploadedUrl = await uploadIconFileToServer(f, token);
            fileEl.value = '';
            if (uploadedUrl) {
                if (!cachedSystemIcons.some(x => x.url === uploadedUrl)) {
                    cachedSystemIcons.unshift({ url: uploadedUrl, label: f.name.replace(/\.[^.]+$/, '') });
                }
                pop.classList.remove('open');
                if (typeof onSelect === 'function') onSelect(uploadedUrl);
                if (window.Popup) Popup.show('Đã nạp Icon', 'Đã thêm icon (.SVG/.PNG) vào bộ Icon Hệ Thống Web!', 'success');
            }
        });
    }

    function createPicker({ containerId, inputId, addBtnId, token }) {
        injectPickerStyles();
        let allAmenities = [];
        const selected = new Set();
        let chosenIconUrl = '/images/icons/swimming-pool.png';

        const addBtn = document.getElementById(addBtnId);
        const inputEl = document.getElementById(inputId);

        // Chèn nút Chọn Icon Hệ Thống Web ngay trước ô nhập tên tiện ích mới
        if (inputEl && inputEl.parentElement && !inputEl.parentElement.querySelector('.dtv-sysicon-trigger')) {
            const triggerBtn = document.createElement('button');
            triggerBtn.type = 'button';
            triggerBtn.className = 'dtv-sysicon-trigger';
            triggerBtn.title = 'Chọn từ Bộ Icon Hệ Thống Web hoặc tải lên .SVG / .PNG';
            triggerBtn.innerHTML = `<img src="${chosenIconUrl}" alt=""> <span>Chọn Icon Web ▾</span>`;
            inputEl.parentElement.insertBefore(triggerBtn, inputEl);

            triggerBtn.addEventListener('click', () => {
                openSystemIconModal({
                    currentIcon: chosenIconUrl,
                    token,
                    onSelect: (newUrl) => {
                        chosenIconUrl = newUrl;
                        triggerBtn.innerHTML = `<img src="${chosenIconUrl}" alt=""> <span>Icon Đã Chọn ▾</span>`;
                    }
                });
            });
        }

        function render() {
            const container = document.getElementById(containerId);
            if (!container) return;
            if (!allAmenities.length) {
                container.innerHTML = '<p style="color:#64748b; grid-column:1/-1;">Chưa có tiện ích nào trong hệ thống.</p>';
                return;
            }
            container.innerHTML = allAmenities.map(a => {
                const isChecked = selected.has(a.amenityId);
                return `
                    <label class="amenity-pick ${isChecked ? 'checked' : ''}" data-amenity-id="${a.amenityId}">
                        <input type="checkbox" value="${a.amenityId}" ${isChecked ? 'checked' : ''}>
                        ${renderIcon(a.iconClass)}
                        <span style="flex:1;">${a.name}</span>
                        <button type="button" class="btn-del-amenity-chip" data-del-id="${a.amenityId}" data-del-name="${a.name}" title="Xóa tiện ích này khỏi hệ thống"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                    </label>
                `;
            }).join('');

            container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                cb.addEventListener('change', () => {
                    const id = parseInt(cb.value, 10);
                    const label = cb.closest('.amenity-pick');
                    if (cb.checked) {
                        selected.add(id);
                        if (label) label.classList.add('checked');
                    } else {
                        selected.delete(id);
                        if (label) label.classList.remove('checked');
                    }
                });
            });

            container.querySelectorAll('.btn-del-amenity-chip').forEach(delBtn => {
                delBtn.addEventListener('click', async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const id = Number(delBtn.getAttribute('data-del-id'));
                    const name = delBtn.getAttribute('data-del-name') || 'tiện ích này';
                    if (!confirm(`Bạn có chắc muốn xóa mục tiện ích "${name}" khỏi hệ thống?`)) return;

                    try {
                        const res = await fetch(`/api/Amenities/${id}`, {
                            method: 'DELETE',
                            headers: token ? { 'Authorization': 'Bearer ' + token } : {}
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok) {
                            selected.delete(id);
                            await load();
                            if (window.Popup) Popup.show('Đã xóa tiện ích', data.message || `Đã xóa "${name}".`, 'success');
                        } else {
                            if (window.Popup) Popup.show('Lỗi', data.message || 'Không thể xóa tiện ích.', 'error');
                        }
                    } catch {
                        if (window.Popup) Popup.show('Lỗi', 'Không thể kết nối máy chủ khi xóa tiện ích.', 'error');
                    }
                });
            });
        }

        async function load() {
            try {
                const res = await fetch('/api/Amenities');
                if (res.ok) {
                    allAmenities = await res.json();
                    render();
                }
            } catch (e) {
                console.error('Lỗi tải tiện ích:', e);
            }
        }

        function setSelected(items) {
            selected.clear();
            (items || []).forEach(it => {
                const id = typeof it === 'number' ? it : (it.amenityId || it.AmenityId);
                if (id) selected.add(Number(id));
            });
            render();
        }

        function getSelectedIds() {
            return Array.from(selected);
        }

        if (addBtn && inputEl) {
            addBtn.addEventListener('click', async () => {
                const name = inputEl.value.trim();
                if (!name) {
                    if (window.Popup) Popup.show('Thiếu thông tin', 'Nhập tên tiện ích mới trước khi bấm + Thêm.', 'warning');
                    return;
                }
                addBtn.disabled = true;
                try {
                    const res = await fetch('/api/Amenities', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': 'Bearer ' + token
                        },
                        body: JSON.stringify({ name, iconClass: chosenIconUrl })
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok) {
                        const newId = data.amenityId || data.AmenityId;
                        if (newId) selected.add(Number(newId));
                        inputEl.value = '';
                        await load();
                        if (window.Popup) Popup.show('Thành công', `Đã thêm tiện ích "${name}" với icon hệ thống web.`, 'success');
                    } else {
                        if (window.Popup) Popup.show('Lỗi', data.message || 'Không thể thêm tiện ích.', 'error');
                    }
                } catch {
                    if (window.Popup) Popup.show('Lỗi', 'Lỗi kết nối máy chủ.', 'error');
                } finally {
                    addBtn.disabled = false;
                }
            });
        }

        return { load, setSelected, getSelectedIds };
    }

    /* ==========================================================================
       BỘ CÔNG CỤ CHỌN NHANH ĐỊA ĐIỂM, CẢNG ĐÓN & LỘ TRÌNH ĐA ĐIỂM
       Tự động gắn vào trang cruise-editor.html và hotel-editor.html
       ========================================================================== */
    const LOCATION_CATALOG = {
        ports: [
            { name: 'Cảng Quốc Tế Tuần Châu', coords: [20.9288, 106.9854], type: 'port', desc: 'Bến du thuyền quốc tế 5 sao tại Đảo Tuần Châu.' },
            { name: 'Cảng Tàu Quốc Tế Hạ Long (Sun Port)', coords: [20.9554, 107.0432], type: 'port', desc: 'Bến tàu trung tâm Bãi Cháy cạnh Sun World.' },
            { name: 'Bến Phà Gót - Cát Hải', coords: [20.8185, 106.9425], type: 'port', desc: 'Bến xuất phát cao tốc sang Vịnh Lan Hạ - Cát Bà.' },
            { name: 'Cảng Gia Luận (Đảo Cát Bà)', coords: [20.8406, 107.0398], type: 'port', desc: 'Cửa ngõ đón khách du thuyền tại Vịnh Lan Hạ.' },
            { name: 'Cảng Quốc Tế Ao Tiên - Vân Đồn', coords: [21.0842, 107.4568], type: 'port', desc: 'Cảng mới hiện đại đi Vịnh Bái Tử Long & Cô Tô.' }
        ],
        halong: [
            { name: 'Hòn Trống Mái (Hòn Gà Chọi)', coords: [20.8878, 107.0566], type: 'stop', desc: 'Biểu tượng di sản thiên nhiên thế giới Vịnh Hạ Long.' },
            { name: 'Hang Sửng Sốt (Đảo Bồ Hòn)', coords: [20.8442, 107.0942], type: 'stop', desc: 'Hang động thạch nhũ rộng lớn và đẹp nhất vịnh.' },
            { name: 'Đảo Ti Tốp (Đỉnh Vọng Cảnh)', coords: [20.8586, 107.0792], type: 'stop', desc: 'Tắm biển bãi trăng khuyết & leo đỉnh ngắm toàn vịnh 360°.' },
            { name: 'Hang Luồn (Chèo Kayak)', coords: [20.8505, 107.0918], type: 'stop', desc: 'Chèo thuyền Kayak hoặc đò nan qua cổng đá vôi.' },
            { name: 'Động Thiên Cung - Đầu Gỗ', coords: [20.9082, 107.0185], type: 'stop', desc: 'Cung điện thạch nhũ lộng lẫy gần đảo Tuần Châu.' },
            { name: 'Làng Chài Cổ Cửa Vạn', coords: [20.7955, 107.1102], type: 'stop', desc: 'Làng chài nổi cổ kính giữa lòng di sản.' }
        ],
        lanha_btl: [
            { name: 'Hang Sáng - Hang Tối (Lan Hạ)', coords: [20.7812, 107.0884], type: 'stop', desc: 'Chèo Kayak xuyên hang nước ngầm kỳ thú tại Vịnh Lan Hạ.' },
            { name: 'Bãi Tắm Ba Trái Đào', coords: [20.7365, 107.1055], type: 'stop', desc: 'Ba đảo nhỏ ôm trọn bãi cát trắng nước trong vắt.' },
            { name: 'Làng Cổ Việt Hải (Đảo Cát Bà)', coords: [20.7885, 107.0462], type: 'stop', desc: 'Đạp xe xuyên rừng quốc gia Cát Bà & trải nghiệm massage cá.' },
            { name: 'Động Thiên Cảnh Sơn (Bái Tử Long)', coords: [20.9225, 107.2314], type: 'stop', desc: 'Hang động hoang sơ nổi tiếng nhất Vịnh Bái Tử Long.' },
            { name: 'Làng Chài Vung Viêng', coords: [20.8920, 107.2468], type: 'stop', desc: 'Tham quan khu nuôi cấy ngọc trai & chèo thuyền nan.' }
        ],
        hotels: [
            { name: 'Đảo Rều - Bãi Cháy (Vinpearl Island)', coords: [20.9522, 107.0195], type: 'port', desc: 'Hòn đảo biệt lập 5 sao tầm nhìn 360° hướng vịnh.' },
            { name: 'Trung Tâm Bãi Cháy - Sun World', coords: [20.9565, 107.0418], type: 'port', desc: 'Sát bãi tắm Bãi Cháy, phố cổ & cáp treo Nữ Hoàng.' },
            { name: 'Khu Đô Thị Hạ Long Marina - Hùng Thắng', coords: [20.9532, 107.0112], type: 'port', desc: 'Tổ hợp nghỉ dưỡng ven biển Hùng Thắng - Bãi Cháy.' },
            { name: 'Bán Đảo Du Lịch Tuần Châu', coords: [20.9315, 106.9875], type: 'port', desc: 'Sát bến du thuyền quốc tế Tuần Châu.' },
            { name: 'Trung Tâm Hòn Gai - Bảo Tàng Quảng Ninh', coords: [20.9498, 107.0872], type: 'port', desc: 'Đường bao biển Trần Quốc Nghiễn đẹp nhất Hạ Long.' }
        ]
    };

    const ROUTE_TEMPLATES = [
        {
            label: 'Tuyến Hạ Long Kinh Điển (4 điểm)',
            stops: [LOCATION_CATALOG.ports[0], LOCATION_CATALOG.halong[0], LOCATION_CATALOG.halong[1], LOCATION_CATALOG.halong[2]]
        },
        {
            label: 'Tuyến Lan Hạ - Cát Bà (4 điểm)',
            stops: [LOCATION_CATALOG.ports[0], LOCATION_CATALOG.ports[3], LOCATION_CATALOG.lanha_btl[0], LOCATION_CATALOG.lanha_btl[1]]
        },
        {
            label: 'Tuyến Bái Tử Long Hoang Sơ (4 điểm)',
            stops: [LOCATION_CATALOG.ports[1], LOCATION_CATALOG.lanha_btl[3], LOCATION_CATALOG.lanha_btl[4], LOCATION_CATALOG.halong[2]]
        },
        {
            label: 'Đại Hải Trình 3N2Đ Chuyên Sâu (6 điểm)',
            stops: [LOCATION_CATALOG.ports[0], LOCATION_CATALOG.halong[0], LOCATION_CATALOG.halong[1], LOCATION_CATALOG.halong[3], LOCATION_CATALOG.halong[5], LOCATION_CATALOG.halong[2]]
        }
    ];

    function initFastLocationAndRouteStudio() {
        const isCruiseEditor = !!document.getElementById('edit-map-url');
        const isHotelEditor = !!document.getElementById('hotel-map-url');
        if (!isCruiseEditor && !isHotelEditor) return;

        injectPickerStyles();

        const mapUrlInput = document.getElementById(isCruiseEditor ? 'edit-map-url' : 'hotel-map-url');
        const latInput = document.getElementById(isCruiseEditor ? 'edit-lat' : 'hotel-lat');
        const lngInput = document.getElementById(isCruiseEditor ? 'edit-lng' : 'hotel-lng');
        const shortDescInput = document.getElementById(isCruiseEditor ? 'edit-shortdesc' : 'hotel-shortdesc');
        const previewBtn = document.getElementById(isCruiseEditor ? 'btn-preview-cruise-map' : 'btn-preview-hotel-map');

        if (!mapUrlInput || !latInput || !lngInput) return;
        const hostCol = mapUrlInput.closest('.form-field')?.parentElement;
        if (!hostCol || hostCol.querySelector('.dtv-route-studio')) return;

        let activeCat = isHotelEditor ? 'hotels' : 'ports';
        let routeStops = [];

        function parseExistingStopsFromUrl() {
            const val = mapUrlInput.value || '';
            const idx = val.indexOf('#dtvstops=');
            if (idx >= 0) {
                try {
                    const parsed = JSON.parse(decodeURIComponent(val.slice(idx + 10)));
                    if (Array.isArray(parsed) && parsed.length) routeStops = parsed;
                } catch {}
            }
            if (!routeStops.length) {
                routeStops = isHotelEditor
                    ? [LOCATION_CATALOG.hotels[0], LOCATION_CATALOG.ports[0], LOCATION_CATALOG.ports[1]]
                    : [...ROUTE_TEMPLATES[0].stops];
            }
        }

        const studio = document.createElement('div');
        studio.className = 'dtv-route-studio';
        studio.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <div>
                    <div style="font-weight:800; font-size:0.92rem; color:#0f172a; display:flex; align-items:center; gap:6px;"><img src="/images/icons/location-pin.png" style="width:16px;height:16px;object-fit:contain;" alt=""> Bộ Chọn Nhanh Vị Trí, Bến Cảng &amp; Lộ Trình Đa Điểm</div>
                    <div style="font-size:0.78rem; color:#64748b;">Chấm 1 chạm để lấy tọa độ chính xác hoặc ghép nhiều địa điểm thành tuyến hải trình trên bản đồ.</div>
                </div>
            </div>

            <!-- Chọn nhanh theo nhóm địa danh -->
            <div class="dtv-loc-cat-tabs" id="dtvLocCatTabs">
                <button type="button" class="dtv-loc-cat-tab ${activeCat === 'ports' ? 'active' : ''}" data-cat="ports"><img src="/images/icons/ship-front.png" style="width:14px;height:14px;object-fit:contain;vertical-align:-2px;" alt=""> Bến Cảng &amp; Đón Khách</button>
                <button type="button" class="dtv-loc-cat-tab ${activeCat === 'halong' ? 'active' : ''}" data-cat="halong"><img src="/images/icons/ha-long-bay.png" style="width:14px;height:14px;object-fit:contain;vertical-align:-2px;" alt=""> Kỳ Quan Vịnh Hạ Long</button>
                <button type="button" class="dtv-loc-cat-tab ${activeCat === 'lanha_btl' ? 'active' : ''}" data-cat="lanha_btl"><img src="/images/icons/cruise-yacht.png" style="width:14px;height:14px;object-fit:contain;vertical-align:-2px;" alt=""> Vịnh Lan Hạ &amp; Bái Tử Long</button>
                <button type="button" class="dtv-loc-cat-tab ${activeCat === 'hotels' ? 'active' : ''}" data-cat="hotels"><img src="/images/icons/cabin-bed.png" style="width:14px;height:14px;object-fit:contain;vertical-align:-2px;" alt=""> Khu Resort &amp; Khách Sạn</button>
            </div>
            <div class="dtv-loc-presets-grid" id="dtvLocPresetsGrid"></div>

            <!-- Mẫu lộ trình có sẵn 1 chạm -->
            <div style="margin-top:12px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div style="font-size:11.5px; font-weight:800; color:#475569; margin-bottom:6px; display:flex; align-items:center; gap:5px;"><img src="/images/icons/launch-rocket.png" style="width:14px;height:14px;object-fit:contain;" alt=""> NẠP NHANH MẪU LỘ TRÌNH ĐA ĐIỂM:</div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;" id="dtvRouteTplBar">
                    ${ROUTE_TEMPLATES.map((t, i) => `
                        <button type="button" class="btn btn-outline dtv-btn-tpl" data-tpl="${i}" style="padding:5px 10px; font-size:11.5px; border-radius:8px;">${t.label}</button>
                    `).join('')}
                </div>
            </div>

            <!-- Danh sách điểm trong lộ trình hiện tại -->
            <div style="margin-top:12px; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span style="font-size:11.5px; font-weight:800; color:#0f172a; display:inline-flex; align-items:center; gap:5px;"><img src="/images/icons/push-pin.png" style="width:14px;height:14px;object-fit:contain;" alt=""> CÁC ĐIỂM TRONG LỘ TRÌNH HIỆN TẠI (<span id="dtvRouteCount">0</span> ĐIỂM):</span>
                    <button type="button" id="btnApplyRouteToMap" style="padding:5px 12px; border-radius:8px; border:none; background:#0d9488; color:#fff; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><img src="/images/icons/globe-earth.png" style="width:14px;height:14px;object-fit:contain;" alt=""> Đồng Bộ Lên Hải Đồ &amp; Tóm Tắt</button>
                </div>
                <div id="dtvRouteStopsList"></div>

                <!-- Thêm địa điểm tùy chỉnh nhanh -->
                <div style="display:grid; grid-template-columns:1.3fr 1.5fr 0.8fr 0.8fr auto; gap:6px; margin-top:8px;">
                    <input type="text" id="inpCustomStopName" placeholder="Tên điểm mới (VD: Đảo Soi Sim)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                    <input type="text" id="inpCustomStopDesc" placeholder="Mô tả hoạt động tại điểm này..." style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                    <input type="number" step="0.0001" id="inpCustomStopLat" placeholder="Vĩ độ (20.87)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                    <input type="number" step="0.0001" id="inpCustomStopLng" placeholder="Kinh độ (107.06)" style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                    <button type="button" id="btnAddCustomStop" style="padding:6px 10px; border-radius:6px; border:none; background:#0f172a; color:#fff; font-size:12px; font-weight:700; cursor:pointer; white-space:nowrap;">+ Thêm Điểm</button>
                </div>
            </div>
        `;

        hostCol.appendChild(studio);

        function setPrimaryLocation(loc) {
            latInput.value = Number(loc.coords[0]).toFixed(6);
            lngInput.value = Number(loc.coords[1]).toFixed(6);
            syncRouteToMapUrl(false);
            if (previewBtn) previewBtn.click();
        }

        function syncRouteToMapUrl(updateShortDesc) {
            const lat = Number(latInput.value) || (routeStops[0] ? routeStops[0].coords[0] : 20.9288);
            const lng = Number(lngInput.value) || (routeStops[0] ? routeStops[0].coords[1] : 106.9854);
            latInput.value = Number(lat).toFixed(6);
            lngInput.value = Number(lng).toFixed(6);

            const baseUrl = `https://www.google.com/maps/@${Number(lat).toFixed(6)},${Number(lng).toFixed(6)},13z`;
            const encodedStops = encodeURIComponent(JSON.stringify(routeStops.map(s => ({
                name: s.name,
                coords: [Number(s.coords[0]), Number(s.coords[1])],
                type: s.type || 'stop',
                desc: s.desc || ''
            }))));
            mapUrlInput.value = `${baseUrl}#dtvstops=${encodedStops}`;

            if (updateShortDesc && shortDescInput && routeStops.length >= 2) {
                const routeNames = routeStops.map(s => s.name).join(' → ');
                if (!shortDescInput.value.trim() || shortDescInput.value.includes('→')) {
                    shortDescInput.value = `Hải trình: ${routeNames}`;
                }
            }
            if (previewBtn) previewBtn.click();
        }

        function renderPresets() {
            const grid = document.getElementById('dtvLocPresetsGrid');
            if (!grid) return;
            const list = LOCATION_CATALOG[activeCat] || [];
            grid.innerHTML = list.map((loc, idx) => `
                <div class="dtv-loc-preset-card">
                    <div>
                        <div style="font-weight:700; font-size:12.5px; color:#0f172a;">${loc.name}</div>
                        <div style="font-size:11px; color:#64748b; margin-top:2px;">${loc.desc}</div>
                    </div>
                    <div style="display:flex; gap:6px; margin-top:4px;">
                        <button type="button" class="btn-set-primary-loc" data-idx="${idx}" style="flex:1; padding:4px 6px; font-size:11px; font-weight:700; border-radius:6px; border:1px solid #0d9488; background:#f0fdfa; color:#0f766e; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:4px;"><img src="/images/icons/location-pin.png" style="width:12px;height:12px;object-fit:contain;" alt=""> Đặt vị trí chính</button>
                        <button type="button" class="btn-append-route-loc" data-idx="${idx}" style="flex:1; padding:4px 6px; font-size:11px; font-weight:700; border-radius:6px; border:1px solid #cbd5e1; background:#fff; color:#334155; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:4px;"><img src="/images/icons/plus.png" style="width:12px;height:12px;object-fit:contain;" alt=""> Thêm vào lộ trình</button>
                    </div>
                </div>
            `).join('');

            grid.querySelectorAll('.btn-set-primary-loc').forEach(btn => {
                btn.addEventListener('click', () => {
                    const loc = list[Number(btn.getAttribute('data-idx'))];
                    if (loc) setPrimaryLocation(loc);
                });
            });

            grid.querySelectorAll('.btn-append-route-loc').forEach(btn => {
                btn.addEventListener('click', () => {
                    const loc = list[Number(btn.getAttribute('data-idx'))];
                    if (!loc) return;
                    routeStops.push({ ...loc });
                    renderRouteStops();
                    syncRouteToMapUrl(false);
                });
            });
        }

        function renderRouteStops() {
            const listEl = document.getElementById('dtvRouteStopsList');
            const countEl = document.getElementById('dtvRouteCount');
            if (countEl) countEl.textContent = String(routeStops.length);
            if (!listEl) return;

            if (!routeStops.length) {
                listEl.innerHTML = '<div style="font-size:12px; color:#64748b; padding:6px;">Chưa có điểm nào trong lộ trình. Hãy chọn mẫu hoặc bấm "Thêm vào lộ trình".</div>';
                return;
            }

            listEl.innerHTML = routeStops.map((s, idx) => `
                <div class="dtv-stop-row">
                    <div>
                        <strong>Điểm ${idx + 1}: ${s.name}</strong>
                        <span style="color:#64748b; font-size:11.5px; margin-left:6px;">(${Number(s.coords[0]).toFixed(4)}, ${Number(s.coords[1]).toFixed(4)}) — ${s.desc || ''}</span>
                    </div>
                    <div style="display:flex; gap:4px; flex-shrink:0;">
                        <button type="button" class="btn-move-stop" data-idx="${idx}" data-dir="-1" style="border:1px solid #cbd5e1; background:#f8fafc; border-radius:5px; padding:2px 6px; cursor:pointer; font-size:11px;">↑</button>
                        <button type="button" class="btn-move-stop" data-idx="${idx}" data-dir="1" style="border:1px solid #cbd5e1; background:#f8fafc; border-radius:5px; padding:2px 6px; cursor:pointer; font-size:11px;">↓</button>
                        <button type="button" class="btn-del-stop" data-idx="${idx}" style="border:1px solid #fecaca; background:#fef2f2; color:#dc2626; border-radius:5px; padding:2px 7px; cursor:pointer; font-size:11px; font-weight:700;">✕</button>
                    </div>
                </div>
            `).join('');

            listEl.querySelectorAll('.btn-move-stop').forEach(btn => {
                btn.addEventListener('click', () => {
                    const i = Number(btn.getAttribute('data-idx'));
                    const dir = Number(btn.getAttribute('data-dir'));
                    const targetIdx = i + dir;
                    if (targetIdx < 0 || targetIdx >= routeStops.length) return;
                    const tmp = routeStops[i];
                    routeStops[i] = routeStops[targetIdx];
                    routeStops[targetIdx] = tmp;
                    renderRouteStops();
                    syncRouteToMapUrl(false);
                });
            });

            listEl.querySelectorAll('.btn-del-stop').forEach(btn => {
                btn.addEventListener('click', () => {
                    const i = Number(btn.getAttribute('data-idx'));
                    routeStops.splice(i, 1);
                    renderRouteStops();
                    syncRouteToMapUrl(false);
                });
            });
        }

        studio.querySelectorAll('.dtv-loc-cat-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                studio.querySelectorAll('.dtv-loc-cat-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                activeCat = tab.getAttribute('data-cat');
                renderPresets();
            });
        });

        studio.querySelectorAll('.dtv-btn-tpl').forEach(btn => {
            btn.addEventListener('click', () => {
                const tpl = ROUTE_TEMPLATES[Number(btn.getAttribute('data-tpl'))];
                if (!tpl) return;
                routeStops = tpl.stops.map(s => ({ ...s }));
                if (routeStops[0]) {
                    latInput.value = Number(routeStops[0].coords[0]).toFixed(6);
                    lngInput.value = Number(routeStops[0].coords[1]).toFixed(6);
                }
                renderRouteStops();
                syncRouteToMapUrl(true);
            });
        });

        document.getElementById('btnApplyRouteToMap')?.addEventListener('click', () => {
            syncRouteToMapUrl(true);
            if (window.Popup) Popup.show('Đã đồng bộ Hải Đồ', 'Tuyến lộ trình đa điểm đã được cập nhật lên Hải Đồ Cổ Điển One Piece và Bản đồ tương tác!', 'success');
        });

        document.getElementById('btnAddCustomStop')?.addEventListener('click', () => {
            const name = (document.getElementById('inpCustomStopName')?.value || '').trim();
            const desc = (document.getElementById('inpCustomStopDesc')?.value || '').trim() || 'Điểm dừng tham quan trên hải trình.';
            const lat = Number(document.getElementById('inpCustomStopLat')?.value) || Number(latInput.value) || 20.885;
            const lng = Number(document.getElementById('inpCustomStopLng')?.value) || Number(lngInput.value) || 107.055;
            if (!name) {
                if (window.Popup) Popup.show('Thiếu tên địa điểm', 'Vui lòng nhập tên địa điểm trước khi thêm vào lộ trình.', 'warning');
                return;
            }
            routeStops.push({
                name,
                desc,
                coords: [lat, lng],
                type: routeStops.length === 0 ? 'port' : 'stop'
            });
            document.getElementById('inpCustomStopName').value = '';
            document.getElementById('inpCustomStopDesc').value = '';
            renderRouteStops();
            syncRouteToMapUrl(false);
        });

        // Khởi tạo dữ liệu lộ trình ban đầu và theo dõi khi dữ liệu API tải xong
        setTimeout(() => {
            parseExistingStopsFromUrl();
            renderPresets();
            renderRouteStops();
        }, 350);
    }

    if (document.readyState !== 'loading') {
        initFastLocationAndRouteStudio();
    } else {
        document.addEventListener('DOMContentLoaded', initFastLocationAndRouteStudio);
    }

    window.DtvAmenities = {
        createPicker,
        openSystemIconModal,
        fetchSystemIcons,
        uploadIconFileToServer
    };
})();
