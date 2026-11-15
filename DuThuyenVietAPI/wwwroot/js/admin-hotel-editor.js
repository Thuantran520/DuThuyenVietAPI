// @ts-nocheck
document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('auth_token');
    if (!token) { window.location.replace('/login.html'); return; }

    const params = new URLSearchParams(window.location.search);
    const hotelId = params.get('id');
    const isEdit = !!hotelId;
    let isHotelActive = true;
    let loadedRooms = [];
    const hotelAmenityPicker = window.DtvAmenities
        ? window.DtvAmenities.createPicker({
            containerId: 'hotel-amenities-checklist',
            inputId: 'new-hotel-amenity-name',
            addBtnId: 'btn-add-hotel-amenity',
            token
        })
        : null;

    function renderHotelMapPreview() {
        if (!window.DtvMap) return;
        const latVal = parseFloat(document.getElementById('hotel-lat')?.value || '');
        const lngVal = parseFloat(document.getElementById('hotel-lng')?.value || '');
        window.DtvMap.render({
            containerId: 'hotelEditorMapPreview',
            mode: 'hotel',
            hotel: {
                name: document.getElementById('hotel-name')?.value || 'Khách sạn Hạ Long',
                district: document.getElementById('hotel-district')?.value || 'Bãi Cháy',
                address: document.getElementById('hotel-address')?.value || 'Hạ Long, Quảng Ninh',
                checkInTime: document.getElementById('hotel-checkin')?.value || '14:00',
                checkOutTime: document.getElementById('hotel-checkout')?.value || '12:00',
                mapUrl: document.getElementById('hotel-map-url')?.value.trim() || null,
                latitude: isNaN(latVal) ? null : latVal,
                longitude: isNaN(lngVal) ? null : lngVal
            }
        });
    }

    function updateMaintenanceBtn() {
        const btn = document.getElementById('btn-hotel-maintenance');
        const delBtn = document.getElementById('btn-hotel-delete');
        if (!isEdit) {
            if (btn) btn.style.display = 'none';
            if (delBtn) delBtn.style.display = 'none';
            return;
        }
        if (btn) {
            btn.style.display = 'inline-flex';
            if (isHotelActive) {
                btn.textContent = 'Đưa vào Bảo Trì';
                btn.style.background = '#fff';
                btn.style.color = '#b45309';
                btn.style.borderColor = '#f59e0b';
            } else {
                btn.textContent = 'Bật Hoạt Động Lại';
                btn.style.background = '#059669';
                btn.style.color = '#fff';
                btn.style.borderColor = '#059669';
            }
        }
        if (delBtn) delBtn.style.display = 'inline-flex';
    }

    async function loadDestinations() {
        try {
            const res = await fetch('/api/Destinations');
            if (!res.ok) return;
            const dests = await res.json();
            const sel = document.getElementById('hotel-dest');
            if (sel && dests.length) {
                sel.innerHTML = dests.map(d => `<option value="${d.destinationId}">${d.name}</option>`).join('');
            }
        } catch {}
    }

    function renderRoomsGrid() {
        const grid = document.getElementById('hotel-rooms-grid');
        if (!grid) return;
        if (!loadedRooms.length) {
            grid.innerHTML = '<p style="color:#64748b;">Chưa có hạng phòng nào. Bấm "+ Thêm Hạng Phòng" để tạo.</p>';
            return;
        }
        grid.innerHTML = loadedRooms.map(r => `
            <div style="border:1px solid #e2e8f0; border-radius:14px; padding:16px; background:#fff; display:flex; flex-direction:column; gap:8px;">
                <img src="${r.imageUrl || '/images/default-cabin.jpg'}" onerror="this.src='/images/default-cabin.jpg'" style="width:100%; height:140px; object-fit:cover; border-radius:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong style="font-size:1.05rem; color:#0f172a;">${r.name}</strong>
                    <span style="color:#0d9488; font-weight:700;">${Number(r.pricePerNight).toLocaleString('vi-VN')} đ/đêm</span>
                </div>
                <div style="font-size:12.5px; color:#64748b;">${r.bedType || ''} · ${r.areaSqm || 35}m² · Tối đa ${r.maxOccupancy} khách · ${r.totalRooms} phòng</div>
                <div style="display:flex; gap:8px; margin-top:auto; padding-top:8px;">
                    <button type="button" class="btn btn-outline" style="flex:1; padding:7px;" onclick="window.editHotelRoomItem(${r.hotelRoomTypeId})">Sửa phòng</button>
                    <button type="button" class="btn btn-outline" style="color:#dc2626; border-color:#fecaca; padding:7px 12px;" onclick="window.deleteHotelRoomItem(${r.hotelRoomTypeId})">Xóa</button>
                </div>
            </div>
        `).join('');
    }

    async function loadHotel() {
        const res = await fetch(`/api/Hotels/${hotelId}`);
        if (!res.ok) {
            Popup.show('Lỗi', 'Không tìm thấy khách sạn.', 'error');
            return;
        }
        const h = await res.json();
        document.getElementById('hotel-editor-title').innerText = 'Chỉnh sửa: ' + h.name;
        document.getElementById('breadcrumb-hotel-editor').innerText = h.name;
        document.getElementById('hotel-name').value = h.name || '';
        document.getElementById('hotel-dest').value = h.destinationId || '1';
        if (h.district) document.getElementById('hotel-district').value = h.district;
        document.getElementById('hotel-star').value = h.starRating || 5;
        document.getElementById('hotel-address').value = h.address || '';
        document.getElementById('hotel-total-rooms').value = h.totalRooms || 30;
        document.getElementById('hotel-checkin').value = h.checkInTime || '14:00';
        document.getElementById('hotel-checkout').value = h.checkOutTime || '12:00';
        document.getElementById('hotel-distance').value = h.distanceToBayKm != null ? h.distanceToBayKm : 0.5;
        document.getElementById('hotel-shortdesc').value = h.shortDescription || '';
        document.getElementById('hotel-desc').value = h.description || '';
        document.getElementById('hotel-thumb').value = h.thumbnailUrl || '/images/hero-bg.jpg';
        document.getElementById('preview-hotel-thumb').src = h.thumbnailUrl || '/images/hero-bg.jpg';
        document.getElementById('hotel-map-url').value = h.mapUrl || '';
        document.getElementById('hotel-lat').value = h.latitude != null ? h.latitude : '';
        document.getElementById('hotel-lng').value = h.longitude != null ? h.longitude : '';

        if (h.seo) {
            document.getElementById('hotel-meta-title').value = h.seo.metaTitle || '';
            document.getElementById('hotel-meta-desc').value = h.seo.metaDescription || '';
            document.getElementById('hotel-meta-keywords').value = h.seo.metaKeywords || '';
            const seoLink = document.getElementById('hotel-seo-preview-link');
            if (seoLink && h.seo.canonicalUrl) {
                seoLink.href = h.seo.canonicalUrl;
                seoLink.style.display = 'inline-flex';
            }
        }

        isHotelActive = h.isActive !== undefined ? h.isActive : true;
        updateMaintenanceBtn();

        loadedRooms = h.roomTypes || [];
        document.getElementById('section-hotel-rooms').style.display = 'block';
        renderRoomsGrid();
        if (hotelAmenityPicker && h.amenities) {
            hotelAmenityPicker.setSelected(h.amenities);
        }
        renderHotelMapPreview();
    }

    async function saveHotel() {
        const latRaw = parseFloat(document.getElementById('hotel-lat').value);
        const lngRaw = parseFloat(document.getElementById('hotel-lng').value);
        const distRaw = parseFloat(document.getElementById('hotel-distance').value);

        const payload = {
            destinationId: parseInt(document.getElementById('hotel-dest').value) || 1,
            name: document.getElementById('hotel-name').value.trim(),
            district: document.getElementById('hotel-district').value,
            starRating: parseInt(document.getElementById('hotel-star').value) || 5,
            address: document.getElementById('hotel-address').value.trim(),
            totalRooms: parseInt(document.getElementById('hotel-total-rooms').value) || 20,
            checkInTime: document.getElementById('hotel-checkin').value.trim() || '14:00',
            checkOutTime: document.getElementById('hotel-checkout').value.trim() || '12:00',
            distanceToBayKm: isNaN(distRaw) ? null : distRaw,
            shortDescription: document.getElementById('hotel-shortdesc').value.trim(),
            description: document.getElementById('hotel-desc').value.trim(),
            thumbnailUrl: document.getElementById('hotel-thumb').value.trim() || '/images/hero-bg.jpg',
            isActive: isHotelActive,
            mapUrl: document.getElementById('hotel-map-url').value.trim() || null,
            latitude: isNaN(latRaw) ? null : latRaw,
            longitude: isNaN(lngRaw) ? null : lngRaw,
            metaTitle: document.getElementById('hotel-meta-title').value.trim() || null,
            metaDescription: document.getElementById('hotel-meta-desc').value.trim() || null,
            metaKeywords: document.getElementById('hotel-meta-keywords').value.trim() || null,
            amenityIds: hotelAmenityPicker ? hotelAmenityPicker.getSelectedIds() : null
        };

        if (!payload.name || !payload.address) {
            Popup.show('Thiếu thông tin', 'Vui lòng nhập Tên khách sạn và Địa chỉ chi tiết.', 'warning');
            return;
        }

        const btn = document.getElementById('btn-save-hotel');
        btn.disabled = true;
        btn.textContent = 'Đang lưu...';
        try {
            const res = await fetch(isEdit ? `/api/Hotels/${hotelId}` : '/api/Hotels', {
                method: isEdit ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                body: JSON.stringify(payload)
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                if (!isEdit) {
                    const newId = data.hotelId || data.HotelId;
                    Popup.show('Thành công', 'Tạo khách sạn thành công! Đang chuyển sang bước thêm hạng phòng...', 'success');
                    setTimeout(() => { window.location.href = `/admin/hotel-editor.html?id=${newId}`; }, 1000);
                } else {
                    Popup.show('Thành công', 'Đã lưu cập nhật khách sạn!', 'success');
                    await loadHotel();
                }
            } else {
                Popup.show('Lỗi', data.message || 'Không thể lưu khách sạn.', 'error');
            }
        } catch {
            Popup.show('Lỗi', 'Lỗi kết nối máy chủ.', 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Lưu Khách Sạn';
        }
    }

    // Upload Thumbnail
    document.getElementById('hotel-thumb').addEventListener('input', () => {
        document.getElementById('preview-hotel-thumb').src = document.getElementById('hotel-thumb').value || '/images/hero-bg.jpg';
    });
    document.getElementById('btn-upload-hotel-thumb').addEventListener('click', () => {
        document.getElementById('file-hotel-thumb').click();
    });
    document.getElementById('file-hotel-thumb').addEventListener('change', async (e) => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('file', e.target.files[0]);
        const res = await fetch('/api/Upload/image', { method: 'POST', headers: { 'Authorization': 'Bearer ' + token }, body: fd });
        if (res.ok) {
            const d = await res.json();
            const u = d.url || d.Url;
            document.getElementById('hotel-thumb').value = u;
            document.getElementById('preview-hotel-thumb').src = u;
            Popup.show('Thành công', 'Tải ảnh đại diện thành công!', 'success');
        } else {
            Popup.show('Lỗi', 'Tải ảnh thất bại.', 'error');
        }
        e.target.value = '';
    });

    // Map tools
    document.getElementById('btn-parse-hotel-map').addEventListener('click', () => {
        const url = document.getElementById('hotel-map-url').value.trim();
        const parsed = window.DtvMap ? window.DtvMap.parseCoordsFromUrl(url) : null;
        if (parsed) {
            document.getElementById('hotel-lat').value = parsed.lat;
            document.getElementById('hotel-lng').value = parsed.lng;
            renderHotelMapPreview();
            Popup.show('Thành công', `Đã tách tọa độ: ${parsed.lat}, ${parsed.lng}`, 'success');
        } else {
            Popup.show('Không tách được tọa độ', 'Link Google Maps chưa có @lat,lng hoặc ?q=lat,lng. Bạn vẫn có thể lưu link hoặc nhập tay tọa độ.', 'warning');
        }
    });
    document.getElementById('btn-preview-hotel-map').addEventListener('click', renderHotelMapPreview);

    // Toolbar actions
    document.getElementById('btn-save-hotel').addEventListener('click', saveHotel);
    document.getElementById('btn-hotel-maintenance').addEventListener('click', async () => {
        if (!isEdit) return;
        const res = await fetch(`/api/Hotels/${hotelId}/toggle-maintenance`, {
            method: 'PUT',
            headers: { 'Authorization': 'Bearer ' + token }
        });
        if (res.ok) {
            const d = await res.json();
            isHotelActive = d.isActive;
            updateMaintenanceBtn();
            Popup.show('Thành công', d.message || 'Đã đổi trạng thái.', 'success');
        }
    });
    document.getElementById('btn-hotel-delete').addEventListener('click', () => {
        if (!isEdit) return;
        Popup.confirm('Xác nhận xóa', 'Bạn chắc chắn muốn xóa khách sạn này?', async () => {
            const res = await fetch(`/api/Hotels/${hotelId}`, {
                method: 'DELETE',
                headers: { 'Authorization': 'Bearer ' + token }
            });
            if (res.ok) {
                window.location.href = '/admin/cruises.html?tab=hotels';
            } else {
                Popup.show('Lỗi', 'Không thể xóa khách sạn.', 'error');
            }
        });
    });

    // Room Type modal handlers
    document.getElementById('btn-add-hotel-room').addEventListener('click', () => {
        document.getElementById('hotel-room-modal-title').innerText = 'Thêm Hạng Phòng Mới';
        document.getElementById('hrm-id').value = '';
        document.getElementById('hrm-name').value = '';
        document.getElementById('hrm-price').value = '2000000';
        document.getElementById('hrm-total').value = '10';
        document.getElementById('hrm-bed').value = '1 Giường King';
        document.getElementById('hrm-area').value = '38';
        document.getElementById('hrm-occ').value = '2';
        document.getElementById('hrm-breakfast').checked = true;
        document.getElementById('hrm-seaview').checked = true;
        document.getElementById('hrm-desc').value = '';
        document.getElementById('hrm-img').value = '/images/default-cabin.jpg';
        document.getElementById('hotel-room-modal').classList.add('active');
    });

    window.editHotelRoomItem = function (roomId) {
        const r = loadedRooms.find(x => x.hotelRoomTypeId === roomId);
        if (!r) return;
        document.getElementById('hotel-room-modal-title').innerText = 'Chỉnh sửa: ' + r.name;
        document.getElementById('hrm-id').value = String(r.hotelRoomTypeId);
        document.getElementById('hrm-name').value = r.name || '';
        document.getElementById('hrm-price').value = r.pricePerNight || 0;
        document.getElementById('hrm-total').value = r.totalRooms || 5;
        document.getElementById('hrm-bed').value = r.bedType || '';
        document.getElementById('hrm-area').value = r.areaSqm || 35;
        document.getElementById('hrm-occ').value = r.maxOccupancy || 2;
        document.getElementById('hrm-breakfast').checked = !!r.breakfastIncluded;
        document.getElementById('hrm-seaview').checked = !!r.seaView;
        document.getElementById('hrm-desc').value = r.description || '';
        document.getElementById('hrm-img').value = r.imageUrl || '/images/default-cabin.jpg';
        document.getElementById('hotel-room-modal').classList.add('active');
    };

    document.getElementById('btn-save-hotel-room').addEventListener('click', async () => {
        const roomId = document.getElementById('hrm-id').value;
        const payload = {
            name: document.getElementById('hrm-name').value.trim(),
            pricePerNight: Number(document.getElementById('hrm-price').value) || 0,
            totalRooms: Number(document.getElementById('hrm-total').value) || 5,
            bedType: document.getElementById('hrm-bed').value.trim(),
            areaSqm: Number(document.getElementById('hrm-area').value) || 35,
            maxOccupancy: Number(document.getElementById('hrm-occ').value) || 2,
            breakfastIncluded: document.getElementById('hrm-breakfast').checked,
            seaView: document.getElementById('hrm-seaview').checked,
            description: document.getElementById('hrm-desc').value.trim(),
            imageUrl: document.getElementById('hrm-img').value.trim() || '/images/default-cabin.jpg'
        };
        if (!payload.name) { Popup.show('Thiếu thông tin', 'Nhập tên hạng phòng.', 'warning'); return; }

        const url = roomId ? `/api/Hotels/Rooms/${roomId}` : `/api/Hotels/${hotelId}/Rooms`;
        const method = roomId ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
            body: JSON.stringify(payload)
        });
        if (res.ok) {
            document.getElementById('hotel-room-modal').classList.remove('active');
            Popup.show('Thành công', roomId ? 'Đã cập nhật hạng phòng.' : 'Đã thêm hạng phòng mới.', 'success');
            await loadHotel();
        } else {
            Popup.show('Lỗi', 'Không thể lưu hạng phòng.', 'error');
        }
    });

    window.deleteHotelRoomItem = function (roomId) {
        Popup.confirm('Xác nhận xóa', 'Xóa hoặc ngưng hạng phòng này?', async () => {
            const res = await fetch(`/api/Hotels/Rooms/${roomId}`, {
                method: 'DELETE',
                headers: { 'Authorization': 'Bearer ' + token }
            });
            if (res.ok) {
                Popup.show('Thành công', 'Đã xóa hạng phòng.', 'success');
                await loadHotel();
            }
        });
    };

    // Init
    (async function init() {
        await Promise.all([
            loadDestinations(),
            hotelAmenityPicker ? hotelAmenityPicker.load() : Promise.resolve()
        ]);
        if (isEdit) await loadHotel();
        else renderHotelMapPreview();
    })();
});

