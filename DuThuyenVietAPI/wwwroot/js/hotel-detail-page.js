// @ts-nocheck
document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    let hotelId = params.get('id');
    if (!hotelId) {
        const match = window.location.pathname.match(/\/khach-san\/(\d+)/i);
        if (match) hotelId = match[1];
    }

    const root = document.getElementById('hotelDetailRoot');
    if (!hotelId) {
        root.innerHTML = '<p style="color:#ef4444; text-align:center;">Không tìm thấy mã khách sạn.</p>';
        return;
    }

    try {
        const res = await fetch(`/api/Hotels/${hotelId}`);
        if (!res.ok) throw new Error('Không tìm thấy khách sạn');
        const hotel = await res.json();

        const bc = document.getElementById('breadcrumb-hotel-name');
        if (bc) bc.innerText = hotel.name;

        if (typeof window.applySeoMetadata === 'function' && hotel.seo) {
            const minPrice = hotel.roomTypes && hotel.roomTypes.length > 0 ? hotel.roomTypes[0].pricePerNight : 0;
            window.applySeoMetadata({
                title: hotel.seo.metaTitle,
                description: hotel.seo.metaDescription,
                keywords: hotel.seo.metaKeywords,
                canonicalUrl: hotel.seo.canonicalUrl,
                image: hotel.seo.ogImageUrl || hotel.thumbnailUrl,
                ogType: 'website',
                schemaType: 'Hotel',
                schemaName: hotel.name,
                address: hotel.address,
                ratingValue: hotel.averageRating,
                reviewCount: hotel.reviewCount,
                price: minPrice
            });
        }

        const today = new Date();
        const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
        const dayAfter = new Date(today); dayAfter.setDate(today.getDate() + 2);
        const fmtDate = d => d.toISOString().split('T')[0];

        const galleryHtml = (hotel.images || [hotel.thumbnailUrl || '/images/hero-bg.jpg']).map((img, i) => `
            <img src="${img}" onerror="this.src='/images/hero-bg.jpg'" style="width:100%; height:${i === 0 ? '360px' : '150px'}; object-fit:cover; border-radius:12px; ${i === 0 ? 'grid-column:1/-1;' : ''}">
        `).join('');

        const amenitiesHtml = (hotel.amenities || []).map(a => `
            <div style="display:flex; align-items:center; gap:10px; padding:10px 12px; border:1px solid #e2e8f0; border-radius:10px; background:#f8fafc;">
                <img src="${a.iconClass || '/images/icons/check.png'}" class="app-icon" alt="">
                <span style="font-size:0.9rem; font-weight:500;">${a.name}</span>
            </div>
        `).join('');

        const roomsHtml = (hotel.roomTypes || []).map((r, idx) => `
            <div class="room-row ${idx === 0 ? 'selected' : ''}" data-room-id="${r.hotelRoomTypeId}" data-price="${r.pricePerNight}" data-name="${r.name}" data-occ="${r.maxOccupancy || 2}" onclick="selectHotelRoom(this)">
                <img src="${r.imageUrl || '/images/default-cabin.jpg'}" onerror="this.src='/images/default-cabin.jpg'">
                <div style="flex:1; display:flex; flex-direction:column; justify-content:space-between;">
                    <div>
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                            <h4 style="margin:0 0 6px; font-size:1.1rem; color:#0f172a;">${r.name}</h4>
                            ${r.seaView ? '<span style="background:#e0f2fe; color:#0369a1; font-size:0.75rem; font-weight:700; padding:3px 8px; border-radius:20px;">View Vịnh</span>' : ''}
                        </div>
                        <p style="font-size:0.85rem; color:#64748b; margin:0 0 6px;">${r.bedType || ''} · ${r.areaSqm || 35}m² · Tối đa ${r.maxOccupancy} khách ${r.breakfastIncluded ? '· Gồm ăn sáng' : ''}</p>
                        <p style="font-size:0.85rem; color:#475569; margin:0;">${r.description || ''}</p>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">
                        <span style="font-size:0.82rem; color:#64748b;">Còn ${r.totalRooms} phòng</span>
                        <span style="font-size:1.15rem; font-weight:700; color:var(--primary);">${Number(r.pricePerNight).toLocaleString('vi-VN')} đ <small style="font-weight:400; color:#64748b;">/đêm</small></span>
                    </div>
                </div>
            </div>
        `).join('');

        window.currentHotelDetail = hotel;
        const canonicalRel = (hotel.seo && hotel.seo.canonicalUrl) ? hotel.seo.canonicalUrl : (window.location.pathname + window.location.search);
        const shareUrl = canonicalRel.startsWith('http') ? canonicalRel : (window.location.origin + canonicalRel);

        root.innerHTML = `
            <div style="margin-bottom:24px;">
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
                    <span style="background:#fef3c7; color:#b45309; padding:4px 12px; border-radius:20px; font-weight:700; font-size:0.85rem;">★ Khách sạn ${hotel.starRating} Sao</span>
                    <span style="background:#ccfbf1; color:#0f766e; padding:4px 12px; border-radius:20px; font-weight:600; font-size:0.85rem;">${hotel.district || 'Hạ Long'}</span>
                    <span style="color:#f59e0b; font-weight:700;">${hotel.averageRating || 0} ★ (${hotel.reviewCount || 0} đánh giá)</span>
                </div>
                <h1 style="font-family:'Playfair Display',serif; font-size:2.2rem; color:#0f172a; margin:0 0 8px;">${hotel.name}</h1>
                <p style="color:#475569; margin:0 0 14px;"><img src="/images/icons/location-pin.png" class="app-icon-sm" alt=""> ${hotel.address} · Check-in: ${hotel.checkInTime} | Check-out: ${hotel.checkOutTime}</p>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:999px; background:#1877f2; color:#fff; font-size:13px; font-weight:700; text-decoration:none;">Chia sẻ Facebook</a>
                    <a href="https://zalo.me/share?url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:999px; background:#0068ff; color:#fff; font-size:13px; font-weight:700; text-decoration:none;">Chia sẻ Zalo</a>
                    <button type="button" onclick="window.copyHotelSeoLink('${shareUrl.replace(/'/g, "\\'")}')" style="display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:999px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; font-size:13px; font-weight:600; cursor:pointer;">Sao chép link SEO</button>
                </div>
            </div>

            <div class="hotel-detail-grid">
                <div>
                    <div class="hotel-box" style="padding:14px;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">${galleryHtml}</div>
                    </div>

                    <div class="hotel-box">
                        <h3 style="margin:0 0 12px; color:#0f172a;">Giới thiệu Khách sạn</h3>
                        <div style="line-height:1.8; color:#334155;">${hotel.description || hotel.shortDescription || ''}</div>
                    </div>

                    ${amenitiesHtml ? `
                    <div class="hotel-box">
                        <h3 style="margin:0 0 14px; color:#0f172a;">Tiện nghi nổi bật</h3>
                        <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:10px;">${amenitiesHtml}</div>
                    </div>` : ''}

                    <div class="hotel-box">
                        <h3 style="margin:0 0 14px; color:#0f172a;">Chọn Hạng Phòng Nghỉ</h3>
                        <div id="hotelRoomsList">${roomsHtml || '<p>Chưa có hạng phòng.</p>'}</div>
                    </div>

                    <div class="hotel-box">
                        <h3 style="margin:0 0 12px; color:#0f172a;">Bản Đồ Vị Trí &amp; Bến Du Thuyền Lân Cận</h3>
                        <div id="hotelInteractiveMap"></div>
                    </div>
                </div>

                <div class="hotel-box" style="position:sticky; top:100px;">
                    <h3 style="margin:0 0 16px; color:#0f172a; border-bottom:1px solid #e2e8f0; padding-bottom:12px;">Đặt Phòng Khách Sạn</h3>
                    <div id="selectedRoomLabel" style="background:#f0fdfa; border:1px solid #99f6e4; color:#0f766e; padding:10px 12px; border-radius:10px; font-weight:600; font-size:0.9rem; margin-bottom:16px;">
                        ${hotel.roomTypes && hotel.roomTypes[0] ? hotel.roomTypes[0].name : 'Chọn hạng phòng bên trái'}
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                        <div class="form-field">
                            <label>Ngày nhận phòng</label>
                            <input type="date" id="hbCheckIn" value="${fmtDate(tomorrow)}" min="${fmtDate(today)}" onchange="recalcHotelPrice()">
                        </div>
                        <div class="form-field">
                            <label>Ngày trả phòng</label>
                            <input type="date" id="hbCheckOut" value="${fmtDate(dayAfter)}" min="${fmtDate(tomorrow)}" onchange="recalcHotelPrice()">
                        </div>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                        <div class="form-field">
                            <label>Số phòng</label>
                            <input type="number" id="hbRooms" value="1" min="1" max="10" oninput="recalcHotelPrice()">
                        </div>
                        <div class="form-field">
                            <label id="hbGuestsLabel">Số khách</label>
                            <input type="number" id="hbGuests" value="2" min="1" max="30" oninput="clampHotelGuests()">
                        </div>
                    </div>
                    <div class="form-field">
                        <label>Họ tên người đặt *</label>
                        <input type="text" id="hbName" placeholder="Nguyễn Văn A">
                    </div>
                    <div class="form-field">
                        <label>Số điện thoại *</label>
                        <input type="tel" id="hbPhone" placeholder="09xx xxx xxx">
                    </div>
                    <div class="form-field">
                        <label>Email liên hệ *</label>
                        <input type="email" id="hbEmail" placeholder="email@example.com">
                    </div>
                    <div class="form-field">
                        <label>Mã ưu đãi (nếu có)</label>
                        <input type="text" id="hbPromo" placeholder="VD: HALONG2026">
                    </div>
                    <div class="form-field">
                        <label>Ghi chú thêm</label>
                        <textarea id="hbNote" rows="2" placeholder="Nhận phòng sớm, giường đôi..."></textarea>
                    </div>

                    <div style="background:#f8fafc; padding:14px; border-radius:10px; margin:16px 0; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <div style="font-size:0.82rem; color:#64748b;" id="hbCalcSummary">1 đêm × 1 phòng</div>
                            <div style="font-weight:700; color:#0f172a;">Tạm tính</div>
                        </div>
                        <div id="hbTotalPrice" style="font-size:1.35rem; font-weight:700; color:var(--primary);">0 đ</div>
                    </div>

                    <button class="btn-primary" style="width:100%; padding:14px; font-size:1rem; font-weight:700; border-radius:10px;" onclick="submitHotelBooking()">Tiến Hành Đặt &amp; Thanh Toán</button>
                    <button type="button" style="width:100%; margin-top:10px; padding:12px; font-size:0.95rem; font-weight:700; border-radius:10px; border:2px solid #0d9488; background:#f0fdfa; color:#0f766e; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:8px;" onclick="addHotelToCart()"><img src="/images/icons/cabin-bed.png" class="app-icon-sm" alt=""> + Lưu Phòng Vào Sổ Hải Trình</button>
                </div>
            </div>
        `;

        // Autofill logged-in customer profile if available
        const token = localStorage.getItem('auth_token');
        if (token) {
            fetch('/api/Account/profile', { headers: { 'Authorization': 'Bearer ' + token } })
                .then(r => r.ok ? r.json() : null)
                .then(u => {
                    if (!u) return;
                    if (u.fullName) document.getElementById('hbName').value = u.fullName;
                    if (u.phoneNumber) document.getElementById('hbPhone').value = u.phoneNumber;
                    if (u.email) document.getElementById('hbEmail').value = u.email;
                }).catch(() => {});
        }

        window.selectedHotelRoom = hotel.roomTypes && hotel.roomTypes[0]
            ? { id: hotel.roomTypes[0].hotelRoomTypeId, price: hotel.roomTypes[0].pricePerNight, name: hotel.roomTypes[0].name, maxOccupancy: hotel.roomTypes[0].maxOccupancy || 2 }
            : null;
        window.recalcHotelPrice();
        if (window.DtvMap && typeof window.DtvMap.render === 'function') {
            window.DtvMap.render({ containerId: 'hotelInteractiveMap', mode: 'hotel', hotel });
        }
    } catch (e) {
        root.innerHTML = `<p style="color:#ef4444; text-align:center;">Lỗi: ${e.message}</p>`;
    }
});

window.selectHotelRoom = function (el) {
    document.querySelectorAll('.room-row').forEach(r => r.classList.remove('selected'));
    el.classList.add('selected');
    window.selectedHotelRoom = {
        id: Number(el.dataset.roomId),
        price: Number(el.dataset.price),
        name: el.dataset.name,
        maxOccupancy: Math.max(1, Number(el.dataset.occ) || 2)
    };
    document.getElementById('selectedRoomLabel').innerText = `${el.dataset.name} (Tối đa ${window.selectedHotelRoom.maxOccupancy} khách/phòng)`;
    window.recalcHotelPrice();
};

window.clampHotelGuests = function () {
    if (!window.selectedHotelRoom) return;
    const rooms = Math.max(1, Number(document.getElementById('hbRooms').value) || 1);
    const maxGuests = Math.max(1, Number(window.selectedHotelRoom.maxOccupancy) || 2) * rooms;
    const gEl = document.getElementById('hbGuests');
    if (!gEl) return;
    gEl.max = String(maxGuests);
    const val = Number(gEl.value) || 1;
    if (val > maxGuests) {
        gEl.value = String(maxGuests);
        if (window.Popup) {
            window.Popup.show('Giới hạn sức chứa phòng', `Tổng ${rooms} phòng "${window.selectedHotelRoom.name}" chứa tối đa ${maxGuests} khách (${window.selectedHotelRoom.maxOccupancy} khách/phòng).`, 'warning');
        }
    } else if (val < 1) {
        gEl.value = '1';
    }
};

window.recalcHotelPrice = function () {
    if (!window.selectedHotelRoom) return;
    const d1 = new Date(document.getElementById('hbCheckIn').value);
    const d2 = new Date(document.getElementById('hbCheckOut').value);
    const rooms = Math.max(1, Number(document.getElementById('hbRooms').value) || 1);
    const nights = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
    const total = window.selectedHotelRoom.price * nights * rooms;
    const maxGuests = Math.max(1, Number(window.selectedHotelRoom.maxOccupancy) || 2) * rooms;

    const gLabel = document.getElementById('hbGuestsLabel');
    if (gLabel) gLabel.innerText = `Số khách (Tối đa ${maxGuests})`;
    window.clampHotelGuests();

    document.getElementById('hbCalcSummary').innerText = `${nights} đêm × ${rooms} phòng (Tối đa ${maxGuests} khách)`;
    document.getElementById('hbTotalPrice').innerText = total.toLocaleString('vi-VN') + ' đ';
};

window.submitHotelBooking = async function () {
    const token = localStorage.getItem('auth_token');
    if (!token) {
        window.location.href = '/login.html?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search);
        return;
    }
    if (!window.selectedHotelRoom) {
        alert('Vui lòng chọn hạng phòng.');
        return;
    }

    const payload = {
        hotelRoomTypeId: window.selectedHotelRoom.id,
        checkInDate: document.getElementById('hbCheckIn').value,
        checkOutDate: document.getElementById('hbCheckOut').value,
        numberOfRooms: Number(document.getElementById('hbRooms').value) || 1,
        numberOfGuests: Number(document.getElementById('hbGuests').value) || 2,
        contactName: document.getElementById('hbName').value.trim(),
        contactPhone: document.getElementById('hbPhone').value.trim(),
        contactEmail: document.getElementById('hbEmail').value.trim(),
        promotionCode: document.getElementById('hbPromo').value.trim() || null,
        note: document.getElementById('hbNote').value.trim()
    };

    if (!payload.contactName || !payload.contactPhone || !payload.contactEmail) {
        alert('Vui lòng nhập đầy đủ họ tên, số điện thoại và email.');
        return;
    }

    const res = await fetch('/api/Bookings/Hotel', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) {
        alert(data.message || 'Đặt phòng thất bại.');
        return;
    }

    window.location.href = `/checkout.html?bookingCode=${encodeURIComponent(data.bookingCode)}`;
};

window.copyHotelSeoLink = async function (url) {
    try {
        await navigator.clipboard.writeText(url);
        if (window.Popup) window.Popup.show('Đã sao chép', 'Đã sao chép đường dẫn SEO: ' + url, 'success');
        else alert('Đã sao chép: ' + url);
    } catch {
        prompt('Sao chép đường dẫn SEO:', url);
    }
};

window.addHotelToCart = function () {
    if (!window.selectedHotelRoom || !window.currentHotelDetail) {
        alert('Vui lòng chọn hạng phòng.');
        return;
    }
    const hotel = window.currentHotelDetail;
    const checkInDate = document.getElementById('hbCheckIn').value;
    const checkOutDate = document.getElementById('hbCheckOut').value;
    if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
        alert('Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.');
        return;
    }
    if (!window.DtvCart) return;

    window.DtvCart.addHotelRoom({
        hotelId: hotel.hotelId,
        hotelRoomTypeId: window.selectedHotelRoom.id,
        name: hotel.name,
        roomName: window.selectedHotelRoom.name,
        thumbnailUrl: hotel.thumbnailUrl || (hotel.images && hotel.images[0]) || '/images/hero-bg.jpg',
        seoUrl: (hotel.seo && hotel.seo.canonicalUrl) ? hotel.seo.canonicalUrl : (window.location.pathname + window.location.search),
        unitPrice: window.selectedHotelRoom.price,
        checkInDate,
        checkOutDate,
        quantity: Number(document.getElementById('hbRooms').value) || 1,
        maxOccupancy: Math.max(1, Number(window.selectedHotelRoom.maxOccupancy) || 2),
        numberOfGuests: Number(document.getElementById('hbGuests').value) || 2
    });

    if (window.Popup) {
        window.Popup.show('Đã lưu vào Sổ Hải Trình', `Phòng "${window.selectedHotelRoom.name}" tại ${hotel.name} đã được thêm vào Sổ Hải Trình & Ví Đặt Chỗ.`, 'success');
    } else {
        window.location.href = '/cart.html';
    }
};

