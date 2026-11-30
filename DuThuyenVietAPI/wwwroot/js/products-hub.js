// @ts-nocheck
const token = localStorage.getItem('auth_token');
let catalogItems = [];

window.switchHubTab = function (panelId, btn) {
    document.querySelectorAll('.hub-tab').forEach(b => {
        const isMatch = btn ? (b === btn) : (b.getAttribute('onclick') || '').includes(panelId);
        b.classList.toggle('active', isMatch);
    });
    document.querySelectorAll('.hub-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(panelId)?.classList.add('active');
};

window.closeModal = function (id) {
    document.getElementById(id).style.display = 'none';
};

let currentSeoProduct = null;

function computeProductSeoScore(p) {
    let score = 0;
    const title = (p.metaTitle || '').trim();
    const desc = (p.metaDescription || '').trim();
    const kw = (p.metaKeywords || '').trim();
    const canonical = (p.canonicalUrl || '').trim();
    const mapUrl = (p.mapUrl || '').trim();

    if (title.length >= 20) score += 35;
    else if (title.length > 0) score += 18;

    if (desc.length >= 60) score += 35;
    else if (desc.length > 0) score += 18;

    if (canonical.startsWith('/')) score += 15;
    if (kw.length > 0) score += 10;
    if (mapUrl.length > 0 || (p.latitude && p.longitude)) score += 5;

    return Math.min(100, score);
}

window.loadProductCatalog = async function () {
    const type = document.getElementById('catalogTypeFilter')?.value || 'All';
    const kw = (document.getElementById('catalogSearch')?.value || '').trim();
    const qs = new URLSearchParams({ includeInactive: 'true', productType: type });
    if (kw) qs.set('keyword', kw);

    const res = await fetch('/api/Products?' + qs.toString());
    if (!res.ok) return;
    const data = await res.json();
    catalogItems = data.items || [];

    if (type === 'All' && !kw) {
        const elTotal = document.getElementById('statTotalProducts');
        const elCruises = document.getElementById('statTotalCruises');
        const elHotels = document.getElementById('statTotalHotels');
        const elSeoReady = document.getElementById('statSeoReady');
        if (elTotal) elTotal.innerText = data.total || 0;
        if (elCruises) elCruises.innerText = data.cruiseCount || 0;
        if (elHotels) elHotels.innerText = data.hotelCount || 0;
        if (elSeoReady) {
            const readyCount = catalogItems.filter(p => computeProductSeoScore(p) >= 80).length;
            elSeoReady.innerText = `${readyCount} / ${catalogItems.length}`;
        }
    }

    window.renderProductCatalogTable();
};

window.renderProductCatalogTable = function () {
    const seoFilter = document.getElementById('catalogSeoFilter')?.value || 'All';
    const filtered = catalogItems.filter(p => {
        const sc = computeProductSeoScore(p);
        if (seoFilter === 'Ready') return sc >= 80;
        if (seoFilter === 'Missing') return sc < 80;
        return true;
    });

    const summaryBar = document.getElementById('catalogSeoSummaryBar');
    if (summaryBar) {
        const ready = catalogItems.filter(p => computeProductSeoScore(p) >= 80).length;
        const missing = catalogItems.length - ready;
        summaryBar.innerHTML = `Đang hiển thị <strong>${filtered.length}</strong> sản phẩm &bull; <span style="color:#15803d;font-weight:700;">${ready} đạt chuẩn SEO</span> &bull; <span style="color:${missing > 0 ? '#b45309' : '#64748b'};font-weight:700;">${missing} cần tối ưu thêm</span>`;
    }

    const tbody = document.getElementById('catalogTableBody');
    if (!tbody) return;

    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px;">Không có sản phẩm nào khớp bộ lọc SEO hiện tại.</td></tr>';
        if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'hub-catalog', resetPage: true });
        return;
    }

    tbody.innerHTML = filtered.map(p => {
        const isHotel = p.productType === 'Hotel';
        const score = computeProductSeoScore(p);
        const scoreBg = score >= 80 ? '#dcfce7' : (score >= 50 ? '#fef3c7' : '#fee2e2');
        const scoreColor = score >= 80 ? '#166534' : (score >= 50 ? '#92400e' : '#991b1b');
        const editorUrl = isHotel
            ? `/admin/hotel-editor.html?id=${p.hotelId || ''}`
            : `/admin/cruise-editor.html?id=${p.cruiseId || ''}`;
        const hasMap = !!(p.mapUrl || (p.latitude && p.longitude));

        return `
        <tr>
            <td style="white-space:nowrap;">
                <span class="badge-type ${isHotel ? 'badge-hotel' : 'badge-cruise'}">${isHotel ? 'Khách sạn' : 'Du thuyền'}</span>
                <div style="font-size:11px;color:#64748b;margin-top:3px;">#${p.productId}</div>
            </td>
            <td>
                <strong>${p.name}</strong>
                <div style="font-size:12px;color:#64748b;display:flex;align-items:center;gap:4px;"><img src="/images/icons/location-pin.png" style="width:13px;height:13px;object-fit:contain;" alt=""> ${p.destinationName || 'Vịnh Hạ Long'}</div>
            </td>
            <td>
                <a href="${p.detailUrl}" target="_blank" style="color:#0d9488;font-size:12.5px;font-weight:600;text-decoration:none;">${p.canonicalUrl || p.detailUrl}</a>
                <div style="font-size:11.5px; margin-top:3px; color:${hasMap ? '#0369a1' : '#94a3b8'}; display:flex; align-items:center; gap:4px;">
                    ${hasMap ? '<img src="/images/icons/globe-earth.png" style="width:13px;height:13px;object-fit:contain;" alt=""> Đã gắn tọa độ / Map' : '<img src="/images/icons/warning.png" style="width:13px;height:13px;object-fit:contain;" alt=""> Chưa có link Map'}
                </div>
            </td>
            <td style="font-size:12.5px; max-width:290px;">
                <div style="font-weight:700; color:#0f172a; margin-bottom:2px;">${p.metaTitle || '<span style="color:#ef4444;">Thiếu Meta Title</span>'}</div>
                <div style="color:#64748b; font-size:11.8px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${p.metaDescription || '<span style="color:#d97706;">Chưa có Meta Description</span>'}</div>
            </td>
            <td style="white-space:nowrap;">
                <span style="display:inline-block; white-space:nowrap; padding:4px 9px; border-radius:999px; font-size:11.5px; font-weight:800; background:${scoreBg}; color:${scoreColor};">
                    ${score}% ${score >= 80 ? 'Chuẩn' : 'Cần tối ưu'}
                </span>
            </td>
            <td style="white-space:nowrap;">${p.isActive ? '<span class="status-pill" style="background:#dcfce7;color:#15803d;">Đang mở</span>' : '<span class="status-pill" style="background:#fef3c7;color:#b45309;">Bảo trì</span>'}</td>
            <td style="text-align:right; white-space:nowrap;">
                <button class="btn-sm btn-primary" style="background:#0d9488;border-color:#0d9488;color:#fff;margin-right:4px;white-space:nowrap;" onclick="openSeoModal(${p.productId})">Studio SEO</button>
                <a href="${editorUrl}" class="btn-sm btn-outline" style="text-decoration:none;white-space:nowrap;">Setup</a>
            </td>
        </tr>
        `;
    }).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'hub-catalog', resetPage: true });
};

window.openSeoModal = function (productId) {
    const p = catalogItems.find(x => x.productId === productId);
    if (!p) return;
    currentSeoProduct = p;
    const isHotel = p.productType === 'Hotel';

    document.getElementById('seoProductId').value = p.productId;
    document.getElementById('seoMetaTitle').value = p.metaTitle || '';
    document.getElementById('seoMetaDesc').value = p.metaDescription || '';
    document.getElementById('seoMetaKw').value = p.metaKeywords || '';
    document.getElementById('seoCanonical').value = p.canonicalUrl || p.detailUrl || '';
    const mapInput = document.getElementById('seoMapUrl');
    if (mapInput) mapInput.value = p.mapUrl || '';

    const badge = document.getElementById('seoModalBadge');
    if (badge) {
        badge.className = `badge-type ${isHotel ? 'badge-hotel' : 'badge-cruise'}`;
        badge.textContent = isHotel ? 'Khách sạn' : 'Du thuyền';
    }
    const titleEl = document.getElementById('seoModalTitle');
    if (titleEl) titleEl.textContent = `Studio SEO: ${p.name}`;

    const editorLink = document.getElementById('seoModalEditorLink');
    if (editorLink) {
        editorLink.href = isHotel
            ? `/admin/hotel-editor.html?id=${p.hotelId || ''}`
            : `/admin/cruise-editor.html?id=${p.cruiseId || ''}`;
    }
    const liveUrl = document.getElementById('seoModalLiveUrl');
    if (liveUrl) liveUrl.href = p.detailUrl || '#';

    const ogImg = document.getElementById('seoPreviewOgImg');
    if (ogImg) ogImg.src = p.thumbnailUrl || '/images/default-cruise.jpg';

    window.updateSeoStudioPreview();
    document.getElementById('seoModal').style.display = 'flex';
};

window.autoFillCurrentProductSeo = function () {
    const p = currentSeoProduct;
    if (!p) return;
    const isHotel = p.productType === 'Hotel';
    const dest = p.destinationName || 'Vịnh Hạ Long';
    const slug = p.slug || 'san-pham';

    const suggestedTitle = isHotel
        ? `${p.name} - Khách Sạn 5 Sao ${dest} Giá Tốt | DuThuyenViet`
        : `${p.name} - Du Thuyền 5 Sao ${dest} Trọn Gói | DuThuyenViet`;
    const suggestedDesc = (p.shortDescription && p.shortDescription.trim().length >= 50)
        ? p.shortDescription.trim()
        : `Đặt phòng ${p.name} tại ${dest} chính hãng giá ưu đãi nhất. Trải nghiệm kỳ nghỉ sang trọng, dịch vụ 5 sao, xác nhận tức thì tại Du Thuyền Việt.`;
    const suggestedKw = isHotel
        ? `${p.name.toLowerCase()}, khách sạn hạ long, đặt phòng khách sạn ${dest.toLowerCase()}, nghỉ dưỡng vịnh hạ long`
        : `${p.name.toLowerCase()}, du thuyền hạ long, du thuyền 5 sao ${dest.toLowerCase()}, tour du thuyền vịnh hạ long`;
    const suggestedCanonical = p.detailUrl && p.detailUrl !== '#'
        ? p.detailUrl
        : (isHotel ? `/khach-san/${p.hotelId || p.productId}-${slug}` : `/du-thuyen/${p.cruiseId || p.productId}-${slug}`);

    document.getElementById('seoMetaTitle').value = suggestedTitle;
    document.getElementById('seoMetaDesc').value = suggestedDesc;
    document.getElementById('seoMetaKw').value = suggestedKw;
    document.getElementById('seoCanonical').value = suggestedCanonical;
    const mapInput = document.getElementById('seoMapUrl');
    if (mapInput && !mapInput.value.trim()) {
        mapInput.value = 'https://www.google.com/maps/@20.9522,107.0195,14z';
    }
    window.updateSeoStudioPreview();
};

window.updateSeoStudioPreview = function () {
    const title = (document.getElementById('seoMetaTitle')?.value || '').trim();
    const desc = (document.getElementById('seoMetaDesc')?.value || '').trim();
    const kw = (document.getElementById('seoMetaKw')?.value || '').trim();
    const canonical = (document.getElementById('seoCanonical')?.value || '').trim();
    const mapUrl = (document.getElementById('seoMapUrl')?.value || '').trim();

    const titleCountEl = document.getElementById('seoTitleCount');
    if (titleCountEl) {
        titleCountEl.textContent = `${title.length} / 65 ký tự`;
        titleCountEl.style.color = (title.length >= 25 && title.length <= 70) ? '#15803d' : '#b45309';
    }
    const descCountEl = document.getElementById('seoDescCount');
    if (descCountEl) {
        descCountEl.textContent = `${desc.length} / 160 ký tự`;
        descCountEl.style.color = (desc.length >= 70 && desc.length <= 180) ? '#15803d' : '#b45309';
    }

    const fallbackName = currentSeoProduct ? currentSeoProduct.name : 'Sản phẩm DuThuyenViet';
    const previewTitle = title || `${fallbackName} | Du Thuyền Việt`;
    const previewDesc = desc || 'Đặt phòng du thuyền & khách sạn 5 sao Vịnh Hạ Long chính hãng với ưu đãi tốt nhất tại DuThuyenViet.';
    const previewUrl = `https://duthuyenviet.vn${canonical.startsWith('/') ? canonical : '/' + canonical}`;

    const gUrl = document.getElementById('seoPreviewGoogleUrl');
    const gTitle = document.getElementById('seoPreviewGoogleTitle');
    const gDesc = document.getElementById('seoPreviewGoogleDesc');
    const ogTitle = document.getElementById('seoPreviewOgTitle');
    const ogDesc = document.getElementById('seoPreviewOgDesc');

    if (gUrl) gUrl.textContent = previewUrl;
    if (gTitle) gTitle.textContent = previewTitle;
    if (gDesc) gDesc.textContent = previewDesc;
    if (ogTitle) ogTitle.textContent = previewTitle;
    if (ogDesc) ogDesc.textContent = previewDesc;

    const score = computeProductSeoScore({
        metaTitle: title,
        metaDescription: desc,
        metaKeywords: kw,
        canonicalUrl: canonical,
        mapUrl: mapUrl,
        latitude: currentSeoProduct?.latitude,
        longitude: currentSeoProduct?.longitude
    });

    const badge = document.getElementById('seoLiveScoreBadge');
    if (badge) {
        badge.textContent = `${score}/100 ${score >= 80 ? 'Chuẩn SEO' : 'Cần bổ sung'}`;
        badge.style.background = score >= 80 ? '#dcfce7' : (score >= 50 ? '#fef3c7' : '#fee2e2');
        badge.style.color = score >= 80 ? '#166534' : (score >= 50 ? '#92400e' : '#991b1b');
    }

    const checklist = document.getElementById('seoLiveChecklist');
    if (checklist) {
        const pill = (ok, label) => `<span style="padding:3px 8px;border-radius:999px;font-weight:700;background:${ok ? '#dcfce7' : '#fee2e2'};color:${ok ? '#166534' : '#991b1b'};">${ok ? '✓' : '✕'} ${label}</span>`;
        checklist.innerHTML = [
            pill(title.length >= 20, 'Meta Title'),
            pill(desc.length >= 60, 'Meta Description'),
            pill(canonical.startsWith('/'), 'URL Friendly'),
            pill(kw.length > 0, 'Keywords'),
            pill(mapUrl.length > 0 || !!(currentSeoProduct?.latitude), 'Google Maps')
        ].join('');
    }
};

window.saveProductSeo = async function () {
    const productId = document.getElementById('seoProductId').value;
    const res = await fetch(`/api/Products/${productId}/seo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({
            metaTitle: document.getElementById('seoMetaTitle').value,
            metaDescription: document.getElementById('seoMetaDesc').value,
            metaKeywords: document.getElementById('seoMetaKw').value,
            canonicalUrl: document.getElementById('seoCanonical').value,
            mapUrl: document.getElementById('seoMapUrl') ? document.getElementById('seoMapUrl').value : null
        })
    });
    if (res.ok) {
        closeModal('seoModal');
        await loadProductCatalog();
        if (typeof showPopup === 'function') showPopup('Đã lưu cấu hình SEO & OpenGraph cho sản phẩm!', 'Thành công');
    } else {
        if (typeof showPopup === 'function') showPopup('Không thể lưu cấu hình SEO. Kiểm tra quyền đăng nhập.', 'Lỗi');
        else alert('Lỗi lưu SEO');
    }
};

window.optimizeAllCatalogSeo = async function () {
    const res = await fetch('/api/ItSystem/OptimizeAllSeo', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + token }
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
        await loadProductCatalog();
        if (typeof showPopup === 'function') showPopup(data.message || 'Đã chuẩn hóa tự động SEO cho toàn bộ sản phẩm!', 'Hoàn tất SEO');
    } else {
        if (typeof showPopup === 'function') showPopup(data.message || 'Không thể chạy tối ưu SEO tự động.', 'Lỗi');
    }
};

async function loadHubCruises() {
    const res = await fetch('/api/Cruises?includeInactive=true&pageSize=200');
    if (!res.ok) return;
    const data = await res.json();
    const tbody = document.getElementById('hubCruisesBody');
    tbody.innerHTML = (data.data || []).map(c => `
        <tr>
            <td style="white-space:nowrap;">#${c.cruiseId}</td>
            <td><strong>${c.name}</strong></td>
            <td style="white-space:nowrap;">${c.destinationName}</td>
            <td style="white-space:nowrap; font-weight:600;">${Number(c.startingPrice || 0).toLocaleString('vi-VN')} ₫</td>
            <td style="white-space:nowrap;">${c.averageRating} ★ (${c.reviewCount})</td>
            <td style="white-space:nowrap;">${c.isActive ? '<span class="status-pill" style="background:#dcfce7;color:#15803d;">Hoạt động</span>' : '<span class="status-pill" style="background:#fef3c7;color:#b45309;">Bảo trì</span>'}</td>
            <td style="text-align:right; white-space:nowrap;">
                <a href="/admin/cruise-editor.html?id=${c.cruiseId}" class="btn-sm btn-outline" style="text-decoration:none;white-space:nowrap;">Sửa</a>
                <button class="btn-sm btn-outline" style="white-space:nowrap;" onclick="toggleCruiseMaint(${c.cruiseId})">${c.isActive ? 'Bảo trì' : 'Mở lại'}</button>
            </td>
        </tr>
    `).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'hub-cruises' });
}

window.toggleCruiseMaint = async function (id) {
    await fetch(`/api/Cruises/${id}/toggle-maintenance`, { method: 'PUT', headers: { 'Authorization': 'Bearer ' + token } });
    loadHubCruises();
    loadProductCatalog();
};

async function loadHubHotels() {
    const res = await fetch('/api/Hotels?includeInactive=true&pageSize=200');
    if (!res.ok) return;
    const data = await res.json();
    const tbody = document.getElementById('hubHotelsBody');
    tbody.innerHTML = (data.data || []).map(h => `
        <tr>
            <td style="white-space:nowrap;">#${h.hotelId}</td>
            <td><strong>${h.name}</strong><div style="font-size:12px;color:#64748b;">${h.address}</div></td>
            <td style="white-space:nowrap;">${h.district || 'Hạ Long'} · ★ ${h.starRating}</td>
            <td style="white-space:nowrap; font-weight:600;">${Number(h.startingPrice || 0).toLocaleString('vi-VN')} ₫</td>
            <td style="white-space:nowrap;">${h.roomTypeCount} hạng phòng</td>
            <td style="white-space:nowrap;">${h.isActive ? '<span class="status-pill" style="background:#dcfce7;color:#15803d;">Đang mở</span>' : '<span class="status-pill" style="background:#fef3c7;color:#b45309;">Tạm ngưng</span>'}</td>
            <td style="text-align:right; white-space:nowrap;">
                <a href="/admin/hotel-editor.html?id=${h.hotelId}" class="btn-sm btn-outline" style="text-decoration:none; color:#b45309; border-color:#f59e0b; white-space:nowrap;">Sửa Setup</a>
                <button class="btn-sm btn-outline" style="white-space:nowrap;" onclick="openRoomModal(${h.hotelId})">+ Phòng</button>
                <button class="btn-sm btn-outline" style="white-space:nowrap;" onclick="toggleHotelMaint(${h.hotelId})">${h.isActive ? 'Bảo trì' : 'Mở lại'}</button>
                <button class="btn-sm btn-outline" style="color:#ef4444; white-space:nowrap;" onclick="deleteHotelItem(${h.hotelId})">Xóa</button>
            </td>
        </tr>
    `).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'hub-hotels' });
}

window.openHotelModal = function () { document.getElementById('hotelModal').style.display = 'flex'; };
window.createNewHotel = async function () {
    const payload = {
        destinationId: 1,
        name: document.getElementById('hName').value.trim(),
        district: document.getElementById('hDistrict').value.trim(),
        starRating: Number(document.getElementById('hStar').value) || 5,
        totalRooms: Number(document.getElementById('hRooms').value) || 30,
        address: document.getElementById('hAddress').value.trim(),
        thumbnailUrl: document.getElementById('hThumb').value.trim(),
        shortDescription: document.getElementById('hShort').value.trim(),
        description: document.getElementById('hDesc').value.trim()
    };
    if (!payload.name || !payload.address) { alert('Nhập tên và địa chỉ khách sạn'); return; }
    const res = await fetch('/api/Hotels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(payload)
    });
    if (res.ok) {
        closeModal('hotelModal');
        loadHubHotels();
        loadProductCatalog();
    } else {
        const err = await res.json();
        alert(err.message || 'Lỗi tạo khách sạn');
    }
};

window.openRoomModal = function (hotelId) {
    document.getElementById('rmHotelId').value = hotelId;
    document.getElementById('roomModal').style.display = 'flex';
};
window.saveNewRoom = async function () {
    const hotelId = document.getElementById('rmHotelId').value;
    const payload = {
        name: document.getElementById('rmName').value.trim(),
        pricePerNight: Number(document.getElementById('rmPrice').value) || 0,
        totalRooms: Number(document.getElementById('rmTotal').value) || 5,
        bedType: document.getElementById('rmBed').value.trim(),
        areaSqm: Number(document.getElementById('rmArea').value) || 35,
        breakfastIncluded: document.getElementById('rmBreakfast').checked,
        seaView: document.getElementById('rmSeaView').checked
    };
    if (!payload.name) { alert('Nhập tên hạng phòng'); return; }
    const res = await fetch(`/api/Hotels/${hotelId}/Rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(payload)
    });
    if (res.ok) {
        closeModal('roomModal');
        loadHubHotels();
        loadProductCatalog();
    } else alert('Lỗi thêm phòng');
};

window.toggleHotelMaint = async function (id) {
    await fetch(`/api/Hotels/${id}/toggle-maintenance`, { method: 'PUT', headers: { 'Authorization': 'Bearer ' + token } });
    loadHubHotels();
    loadProductCatalog();
};

window.deleteHotelItem = async function (id) {
    if (!confirm('Xác nhận xóa khách sạn này?')) return;
    await fetch(`/api/Hotels/${id}`, { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + token } });
    loadHubHotels();
    loadProductCatalog();
};

async function loadHubBlogs() {
    const res = await fetch('/api/BlogPosts?pageSize=200');
    if (!res.ok) return;
    const data = await res.json();
    document.getElementById('statTotalBlogs').innerText = data.total || (data.posts ? data.posts.length : 0);
    const tbody = document.getElementById('hubBlogsBody');
    tbody.innerHTML = (data.posts || []).map(b => `
        <tr>
            <td style="white-space:nowrap;">#${b.blogPostId}</td>
            <td><strong>${b.title}</strong></td>
            <td><a href="/cam-nang/${b.slug}" target="_blank" style="color:#0d9488;">/cam-nang/${b.slug}</a></td>
            <td style="white-space:nowrap;">${new Date(b.publishedAt).toLocaleDateString('vi-VN')}</td>
            <td style="text-align:right; white-space:nowrap;"><button class="btn-sm btn-outline" style="color:#ef4444; white-space:nowrap;" onclick="deleteBlog(${b.blogPostId})">Xóa</button></td>
        </tr>
    `).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'hub-blogs' });
}

window.openBlogModal = function () { document.getElementById('blogModal').style.display = 'flex'; };
window.saveNewBlog = async function () {
    const payload = {
        title: document.getElementById('blTitle').value.trim(),
        summary: document.getElementById('blSummary').value.trim(),
        thumbnailUrl: document.getElementById('blThumb').value.trim(),
        content: document.getElementById('blContent').value.trim(),
        isPublished: true
    };
    if (!payload.title) { alert('Nhập tiêu đề bài viết'); return; }
    const res = await fetch('/api/BlogPosts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(payload)
    });
    if (res.ok) {
        closeModal('blogModal');
        loadHubBlogs();
    } else alert('Lỗi đăng bài');
};

window.deleteBlog = async function (id) {
    if (!confirm('Xóa bài viết này?')) return;
    await fetch(`/api/BlogPosts/${id}`, { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + token } });
    loadHubBlogs();
};

document.addEventListener('DOMContentLoaded', () => {
    loadProductCatalog();
    loadHubCruises();
    loadHubHotels();
    loadHubBlogs();
    if (typeof loadMarketingSubscribers === 'function') loadMarketingSubscribers();
    if (typeof loadMailchimpStatus === 'function') loadMailchimpStatus();
    if (typeof fillMarketingSampleTemplate === 'function') fillMarketingSampleTemplate();
});

window.updateMarketingPreview = function () {
    const bodyEl = document.getElementById('mktHtmlBody');
    const previewEl = document.getElementById('mktEmailPreview');
    if (!bodyEl || !previewEl) return;
    let html = bodyEl.value || '';
    // Hiển thị mẫu thân thiện khi xem trước trên trang admin
    html = html
        .replace(/\*\|FNAME\|\*/g, 'Quý khách')
        .replace(/\*\|EMAIL\|\*/g, 'khachhang@example.com')
        .replace(/\*\|UNSUB\|\*/g, '#unsubscribe');
    previewEl.innerHTML = html;
};

window.fillMarketingSampleTemplate = function () {
    const bodyEl = document.getElementById('mktHtmlBody');
    const subjectEl = document.getElementById('mktSubject');
    if (!bodyEl) return;
    if (subjectEl && (!subjectEl.value || subjectEl.value.includes('Giảm 20%'))) {
        subjectEl.value = '[Du Thuyền Việt] Hải Trình Di Sản: Bộ Sưu Tập Du Thuyền 5 Sao Vịnh Hạ Long & Lan Hạ';
    }
    const baseUrl = window.location.origin && window.location.origin.startsWith('http')
        ? window.location.origin
        : 'https://duthuyenviet.vn';

    bodyEl.value = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Du Thuyền Việt - Hải Trình Di Sản 5 Sao</title>
</head>
<body style="margin:0;padding:24px 10px;background-color:#e2e8f0;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;margin:0 auto;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 12px 32px rgba(15,23,42,0.12);">
    <!-- MASTHEAD -->
    <tr>
      <td style="background:#042f2e;padding:28px 28px 24px;text-align:center;">
        <div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#facc15;font-weight:700;">DU THUYỀN VIỆT · LUXURY CRUISE COLLECTION</div>
        <h1 style="margin:10px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.25;color:#ffffff;font-weight:700;">
          Chạm Vào Kỳ Quan Vịnh Hạ Long &amp; Lan Hạ
        </h1>
        <p style="margin:0;font-size:14px;color:#ccfbf1;line-height:1.5;">
          Hành trình nghỉ dưỡng 5 sao giữa hàng nghìn đảo đá vôi kỳ vĩ, nơi thời gian chậm lại theo từng nhịp sóng.
        </p>
      </td>
    </tr>

    <!-- HERO IMAGE -->
    <tr>
      <td style="padding:0;background:#0f172a;">
        <a href="${baseUrl}/cruise-detail.html?id=31" target="_blank" style="display:block;text-decoration:none;">
          <img src="https://minio.fares.vn/mixivivu-dev/tour/stellar-of-the-seas-cruise/images/l8nlyrfiwtp8lnpv.jpg" alt="Du thuyền 5 sao Stellar of the Seas giữa Vịnh Lan Hạ" width="620" style="width:100%;max-width:620px;height:auto;display:block;border:0;">
        </a>
        <div style="background:#0f766e;color:#ffffff;padding:10px 24px;font-size:12px;letter-spacing:0.5px;text-align:center;">
          <strong>STELLAR OF THE SEAS</strong> · Du thuyền siêu sang với bể bơi vô cực bốn mùa giữa vịnh ngọc
        </div>
      </td>
    </tr>

    <!-- EDITORIAL INTRO -->
    <tr>
      <td style="padding:28px 28px 18px;">
        <p style="margin:0 0 12px;font-size:15px;line-height:1.7;color:#334155;">
          Kính gửi <strong>*|FNAME|*</strong>,
        </p>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#334155;">
          Nếu bạn đang tìm kiếm một kỳ nghỉ tách biệt hoàn toàn khỏi nhịp sống hối hả, nơi mỗi sớm mai thức dậy đều là khung cảnh núi đá vôi trập trùng phản chiếu trên mặt biển xanh ngọc bích — bộ sưu tập <strong>Du Thuyền 5 Sao</strong> của Du Thuyền Việt chính là hành trình dành riêng cho bạn.
        </p>

        <!-- 3 HIGHLIGHTS -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <tr>
            <td width="33.33%" style="padding:14px 10px;text-align:center;border-right:1px solid #e2e8f0;vertical-align:top;">
              <div style="font-size:13px;font-weight:700;color:#0f766e;">Cabin Ban Công Riêng</div>
              <div style="font-size:12px;color:#64748b;margin-top:4px;">Tầm nhìn toàn cảnh Vịnh di sản từ giường ngủ</div>
            </td>
            <td width="33.33%" style="padding:14px 10px;text-align:center;border-right:1px solid #e2e8f0;vertical-align:top;">
              <div style="font-size:13px;font-weight:700;color:#0f766e;">Ẩm Thực Fine Dining</div>
              <div style="font-size:12px;color:#64748b;margin-top:4px;">Hải sản Hạ Long tươi sống &amp; thực đơn Âu - Á</div>
            </td>
            <td width="33.33%" style="padding:14px 10px;text-align:center;vertical-align:top;">
              <div style="font-size:13px;font-weight:700;color:#0f766e;">Trải Nghiệm Độc Bản</div>
              <div style="font-size:12px;color:#64748b;margin-top:4px;">Chèo Kayak hang động, Tai Chi bình minh &amp; Jacuzzi</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- SECTION TITLE -->
    <tr>
      <td style="padding:12px 28px 8px;text-align:center;">
        <div style="font-size:11px;letter-spacing:2px;color:#0d9488;font-weight:700;text-transform:uppercase;">TUYỂN CHỌN HÀNG ĐẦU</div>
        <h2 style="margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#0f172a;">
          4 Siêu Du Thuyền 5 Sao Được Yêu Thích Nhất
        </h2>
      </td>
    </tr>

    <!-- CRUISE GRID ROW 1 -->
    <tr>
      <td style="padding:14px 24px 8px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
          <tr>
            <!-- CARD 1 -->
            <td width="48%" style="vertical-align:top;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
              <a href="${baseUrl}/cruise-detail.html?id=31" target="_blank" style="text-decoration:none;display:block;">
                <img src="https://minio.fares.vn/mixivivu-dev/tour/stellar-of-the-seas-cruise/images/luextpcth1eady8i.jpg" alt="Du thuyền Stellar of the Seas" width="275" style="width:100%;height:175px;object-fit:cover;display:block;border:0;">
              </a>
              <div style="padding:14px;">
                <div style="font-size:11px;font-weight:700;color:#0d9488;text-transform:uppercase;">Vịnh Lan Hạ · 5 Sao Siêu Sang</div>
                <div style="font-size:16px;font-weight:700;color:#0f172a;margin:4px 0 6px;">Du Thuyền Stellar of the Seas</div>
                <div style="font-size:12.5px;color:#475569;line-height:1.5;margin-bottom:10px;">
                  Hồ bơi vô cực 50m², sân golf mini, hầm rượu vang &amp; 22 phòng Suite đẳng cấp.
                </div>
                <div style="font-size:13px;font-weight:700;color:#0f766e;margin-bottom:10px;">Từ 6.410.000đ / khách</div>
                <a href="${baseUrl}/cruise-detail.html?id=31" target="_blank" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:8px 14px;border-radius:6px;font-size:12px;font-weight:700;">Xem chi tiết &rarr;</a>
              </div>
            </td>
            <td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>
            <!-- CARD 2 -->
            <td width="48%" style="vertical-align:top;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
              <a href="${baseUrl}/cruise-detail.html?id=20" target="_blank" style="text-decoration:none;display:block;">
                <img src="https://minio.fares.vn/mixivivu-dev/tour/le-theatre-cruises/images/i6pbmi9ej7kmb2bb.jpg" alt="Du thuyền Le Theatre" width="275" style="width:100%;height:175px;object-fit:cover;display:block;border:0;">
              </a>
              <div style="padding:14px;">
                <div style="font-size:11px;font-weight:700;color:#0d9488;text-transform:uppercase;">Vịnh Lan Hạ · Làng Việt Hải</div>
                <div style="font-size:16px;font-weight:700;color:#0f172a;margin:4px 0 6px;">Du Thuyền Le Theatre</div>
                <div style="font-size:12.5px;color:#475569;line-height:1.5;margin-bottom:10px;">
                  Thiết kế nhà hát đương đại tinh tế, 100% cabin có ban công riêng ngắm vịnh xanh.
                </div>
                <div style="font-size:13px;font-weight:700;color:#0f766e;margin-bottom:10px;">Từ 3.700.000đ / khách</div>
                <a href="${baseUrl}/cruise-detail.html?id=20" target="_blank" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:8px 14px;border-radius:6px;font-size:12px;font-weight:700;">Xem chi tiết &rarr;</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- CRUISE GRID ROW 2 -->
    <tr>
      <td style="padding:8px 24px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
          <tr>
            <!-- CARD 3 -->
            <td width="48%" style="vertical-align:top;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
              <a href="${baseUrl}/cruise-detail.html?id=13" target="_blank" style="text-decoration:none;display:block;">
                <img src="https://minio.fares.vn/mixivivu-dev/tour/duthuyenNostalgia/images/o1yb951kooraw6g7.jpg" alt="Du thuyền Nostalgia" width="275" style="width:100%;height:175px;object-fit:cover;display:block;border:0;">
              </a>
              <div style="padding:14px;">
                <div style="font-size:11px;font-weight:700;color:#0d9488;text-transform:uppercase;">Phong Cách Đông Dương</div>
                <div style="font-size:16px;font-weight:700;color:#0f172a;margin:4px 0 6px;">Du Thuyền Nostalgia</div>
                <div style="font-size:12.5px;color:#475569;line-height:1.5;margin-bottom:10px;">
                  Vẻ đẹp cung đình hoàng gia kết hợp hải trình khám phá Vịnh Lan Hạ tĩnh lặng.
                </div>
                <div style="font-size:13px;font-weight:700;color:#0f766e;margin-bottom:10px;">Từ 4.850.000đ / khách</div>
                <a href="${baseUrl}/cruise-detail.html?id=13" target="_blank" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:8px 14px;border-radius:6px;font-size:12px;font-weight:700;">Xem chi tiết &rarr;</a>
              </div>
            </td>
            <td width="4%" style="font-size:0;line-height:0;">&nbsp;</td>
            <!-- CARD 4 -->
            <td width="48%" style="vertical-align:top;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
              <a href="${baseUrl}/cruise-detail.html?id=11" target="_blank" style="text-decoration:none;display:block;">
                <img src="https://minio.fares.vn/mixivivu-dev/tour/azalea-cruise/images/wwx6jm4y5ekgfiur.jpg" alt="Du thuyền Orchid Trendy" width="275" style="width:100%;height:175px;object-fit:cover;display:block;border:0;">
              </a>
              <div style="padding:14px;">
                <div style="font-size:11px;font-weight:700;color:#0d9488;text-transform:uppercase;">Bể Sục Jacuzzi Ngoài Trời</div>
                <div style="font-size:16px;font-weight:700;color:#0f172a;margin:4px 0 6px;">Du Thuyền Orchid Trendy</div>
                <div style="font-size:12.5px;color:#475569;line-height:1.5;margin-bottom:10px;">
                  Không gian sang trọng ấm cúng, thăm Hang Trung Trang &amp; bãi tắm Ao Ếch tuyệt đẹp.
                </div>
                <div style="font-size:13px;font-weight:700;color:#0f766e;margin-bottom:10px;">Từ 4.150.000đ / khách</div>
                <a href="${baseUrl}/cruise-detail.html?id=11" target="_blank" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:8px 14px;border-radius:6px;font-size:12px;font-weight:700;">Xem chi tiết &rarr;</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- GALLERY: MOMENTS ON BOARD -->
    <tr>
      <td style="background:#f8fafc;padding:24px;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">
        <div style="text-align:center;margin-bottom:14px;">
          <div style="font-size:11px;letter-spacing:2px;color:#0d9488;font-weight:700;text-transform:uppercase;">THƯ VIỆN HÌNH ẢNH THỰC TẾ</div>
          <h3 style="margin:5px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:19px;color:#0f172a;">
            24 Giờ Trọn Vẹn Cảm Xúc Trên Vịnh Di Sản
          </h3>
        </div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
          <tr>
            <td width="32%" style="vertical-align:top;">
              <img src="https://minio.fares.vn/mixivivu-dev/tour/stellar-of-the-seas-cruise/images/sjrttlzidufn174b.jpg" alt="Boong tàu đón hoàng hôn" width="180" style="width:100%;height:120px;object-fit:cover;border-radius:8px;display:block;border:0;">
              <div style="font-size:12px;font-weight:600;color:#334155;margin-top:6px;text-align:center;">Sundeck đón hoàng hôn</div>
            </td>
            <td width="2%">&nbsp;</td>
            <td width="32%" style="vertical-align:top;">
              <img src="https://minio.fares.vn/mixivivu-dev/tour/le-theatre-cruises/images/7zftopapat47jlus.jpg" alt="Phòng nghỉ Suite sang trọng" width="180" style="width:100%;height:120px;object-fit:cover;border-radius:8px;display:block;border:0;">
              <div style="font-size:12px;font-weight:600;color:#334155;margin-top:6px;text-align:center;">Phòng Suite cửa kính lớn</div>
            </td>
            <td width="2%">&nbsp;</td>
            <td width="32%" style="vertical-align:top;">
              <img src="https://minio.fares.vn/mixivivu-dev/tour/le-theatre-cruises/images/utnxysuq4i1rwlzo.jpg" alt="Nhà hàng ẩm thực thượng hạng" width="180" style="width:100%;height:120px;object-fit:cover;border-radius:8px;display:block;border:0;">
              <div style="font-size:12px;font-weight:600;color:#334155;margin-top:6px;text-align:center;">Nhà hàng Fine Dining</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- FEATURED WIDE SHOWCASE & CTA -->
    <tr>
      <td style="padding:24px 28px 28px;text-align:center;">
        <img src="https://minio.fares.vn/mixivivu-dev/tour/duthuyenNostalgia/images/84brh1cv8a595oc0.jpg" alt="Toàn cảnh hải trình du thuyền trên vịnh" width="564" style="width:100%;height:220px;object-fit:cover;border-radius:12px;display:block;border:0;margin-bottom:18px;">
        <h3 style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:21px;color:#0f172a;">
          Sẵn Sàng Cho Chuyến Hải Trình Tiếp Theo Của Bạn?
        </h3>
        <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.6;">
          Đội ngũ chuyên viên của <strong>Du Thuyền Việt</strong> luôn sẵn sàng thiết kế lịch trình riêng phù hợp cho cặp đôi, gia đình hoặc đoàn doanh nghiệp.
        </p>
        <a href="${baseUrl}/search.html" target="_blank" style="display:inline-block;background:#0d9488;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:999px;font-size:15px;font-weight:700;letter-spacing:0.3px;">
          KHÁM PHÁ TOÀN BỘ DU THUYỀN 5 SAO
        </a>
        <div style="margin-top:12px;">
          <a href="https://m.me/duthuyenviethalong" target="_blank" style="font-size:13px;color:#0f766e;font-weight:600;text-decoration:underline;">
            Hoặc trò chuyện trực tiếp với chuyên viên qua Facebook Messenger (24/7)
          </a>
        </div>
      </td>
    </tr>

    <!-- FOOTER (BẮT BUỘC VỚI MAILCHIMP FREE) -->
    <tr>
      <td style="background:#0f172a;padding:22px 24px;text-align:center;font-size:12px;color:#94a3b8;line-height:1.6;">
        <div style="color:#ffffff;font-weight:700;font-size:13px;margin-bottom:4px;">DU THUYỀN VIỆT · TINH HOA NGHỈ DƯỠNG VỊNH HẠ LONG</div>
        <div>Hotline &amp; Zalo Tư Vấn 24/7: 0363606327 · Website: <a href="${baseUrl}" style="color:#2dd4bf;text-decoration:none;">duthuyenviet.vn</a></div>
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid #1e293b;">
          Email này được gửi tới *|EMAIL|* vì bạn đã đăng ký nhận cẩm nang &amp; lịch trình du thuyền mới nhất.<br>
          <a href="${baseUrl}/index.html?unsubscribe=*|EMAIL|*" style="color:#2dd4bf;text-decoration:underline;">Hủy nhận thông báo trên Website</a> ·
          <a href="*|UNSUB|*" style="color:#2dd4bf;text-decoration:underline;">Hủy đăng ký qua Mailchimp</a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
    if (typeof window.updateMarketingPreview === 'function') window.updateMarketingPreview();
};

function escapeMktHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showMarketingBanner(htmlContent, isError = false) {
    const banner = document.getElementById('mktResultBanner');
    if (!banner) return;
    banner.style.display = 'block';
    banner.style.background = isError ? '#fef2f2' : '#ecfdf5';
    banner.style.border = isError ? '1px solid #fecaca' : '1px solid #a7f3d0';
    banner.style.color = isError ? '#991b1b' : '#065f46';
    banner.innerHTML = htmlContent;
}

window._mktSubscribersAll = [];

function renderMarketingSubscribersTable(items) {
    const tbody = document.getElementById('mktSubscribersBody');
    if (!tbody) return;
    tbody.innerHTML = items.length ? items.map(s => `
        <tr>
            <td style="white-space:nowrap; font-weight:600; color:#0f172a;">
                <span>${escapeMktHtml(s.email)}</span>
                ${s.fullName ? `<div style="font-size:12px; font-weight:400; color:#64748b; margin-top:2px;">${escapeMktHtml(s.fullName)}</div>` : ''}
            </td>
            <td style="white-space:nowrap;">${s.isActive ? '<span class="badge-type" style="display:inline-block;white-space:nowrap;background:#dcfce7;color:#166534;">Đang nhận tin</span>' : '<span class="badge-type" style="display:inline-block;white-space:nowrap;background:#fee2e2;color:#991b1b;">Đã hủy nhận tin</span>'}</td>
            <td style="white-space:nowrap;">${new Date(s.subscribedAt).toLocaleDateString('vi-VN')}</td>
            <td style="text-align:right; white-space:nowrap;">
                <button type="button" class="btn-sm btn-outline" data-mkt-action="toggle" data-id="${s.subscriberId}" data-next-active="${!s.isActive}" style="margin-right:6px;">
                    ${s.isActive ? 'Hủy nhận' : 'Kích hoạt'}
                </button>
                <button type="button" class="btn-sm btn-outline" data-mkt-action="delete" data-id="${s.subscriberId}" data-email="${escapeMktHtml(s.email)}" style="color:#dc2626; border-color:#fecaca; background:#fef2f2;">
                    Xóa
                </button>
            </td>
        </tr>
    `).join('') : '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:24px;">Không có khách hàng nào khớp bộ lọc nhận tin.</td></tr>';

    tbody.querySelectorAll('button[data-mkt-action]').forEach(btn => {
        btn.addEventListener('click', () => {
            const action = btn.dataset.mktAction;
            const id = parseInt(btn.dataset.id || '0', 10);
            if (!id) return;
            if (action === 'toggle') {
                const nextActive = btn.dataset.nextActive === 'true';
                window.toggleMarketingSubscriberStatus(id, nextActive);
            } else if (action === 'delete') {
                window.deleteMarketingSubscriber(id, btn.dataset.email || '');
            }
        });
    });

    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 8, stateKey: 'hub-subscribers' });
}

window.filterMarketingSubscribersUI = function () {
    const q = (document.getElementById('mktSubSearchInput')?.value || '').trim().toLowerCase();
    const status = document.getElementById('mktSubStatusFilter')?.value || 'all';
    const filtered = (window._mktSubscribersAll || []).filter(s => {
        const matchText = !q || (s.email || '').toLowerCase().includes(q) || (s.fullName || '').toLowerCase().includes(q);
        const matchStatus = status === 'all' ? true : (status === 'active' ? !!s.isActive : !s.isActive);
        return matchText && matchStatus;
    });
    renderMarketingSubscribersTable(filtered);
};

window.loadMarketingSubscribers = async function () {
    const tbody = document.getElementById('mktSubscribersBody');
    const countEl = document.getElementById('mktSubCount');
    if (!tbody) return;
    const res = await fetch('/api/Marketing/Subscribers', {
        headers: { 'Authorization': 'Bearer ' + token }
    });
    if (!res.ok) return;
    const data = await res.json();
    if (countEl) countEl.innerText = String(data.activeCount ?? data.total ?? 0);
    window._mktSubscribersAll = data.items || [];
    window.filterMarketingSubscribersUI();
};

window.toggleMarketingSubscriberStatus = async function (id, isActive) {
    try {
        const res = await fetch(`/api/Marketing/Subscribers/${id}/Status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
            body: JSON.stringify({ isActive: !!isActive })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            showMarketingBanner(`<strong>Cập nhật trạng thái:</strong> ${escapeMktHtml(data.message || 'Thành công.')}`, false);
            await window.loadMarketingSubscribers();
        } else {
            showMarketingBanner(escapeMktHtml(data.message || 'Không thể cập nhật trạng thái nhận tin.'), true);
        }
    } catch {
        showMarketingBanner('Lỗi kết nối máy chủ khi cập nhật trạng thái email.', true);
    }
};

window.deleteMarketingSubscriber = async function (id, email) {
    if (!confirm(`Bạn có chắc muốn xóa email "${email}" khỏi danh sách Email Marketing & Mailchimp Audience?`)) {
        return;
    }
    try {
        const res = await fetch(`/api/Marketing/Subscribers/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            showMarketingBanner(`<strong>Đã xóa email:</strong> ${escapeMktHtml(data.message || 'Xóa thành công.')}`, false);
            await window.loadMarketingSubscribers();
        } else {
            showMarketingBanner(escapeMktHtml(data.message || 'Không thể xóa email lúc này.'), true);
        }
    } catch {
        showMarketingBanner('Lỗi kết nối máy chủ khi xóa email.', true);
    }
};

window.loadMailchimpStatus = async function () {
    const badge = document.getElementById('mktMailchimpBadge');
    if (!badge) return;
    try {
        const res = await fetch('/api/Marketing/MailchimpStatus', {
            headers: { 'Authorization': 'Bearer ' + token }
        });
        if (!res.ok) {
            badge.innerHTML = '<span style="color:#64748b;">Không thể kiểm tra trạng thái Mailchimp.</span>';
            return;
        }
        const st = await res.json();
        if (st.configured) {
            badge.innerHTML = `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#dcfce7;color:#166534;font-weight:700;">Mailchimp đã kết nối (${st.serverPrefix} · List ${st.audienceIdMasked})</span>`;
        } else {
            badge.innerHTML = '<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:600;">Chưa cấu hình Mailchimp (đang dùng SMTP / Mô phỏng)</span>';
        }
    } catch {
        badge.innerHTML = '<span style="color:#64748b;">Không thể kiểm tra trạng thái Mailchimp.</span>';
    }
};

window.syncMarketingToMailchimp = async function () {
    const btn = document.getElementById('btnSyncMailchimp');
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Đang đồng bộ...';
    }
    try {
        const res = await fetch('/api/Marketing/SyncMailchimp', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token }
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            showMarketingBanner(`<strong>Đồng bộ Mailchimp:</strong> ${escapeMktHtml(data.message || 'Hoàn tất.')}`, false);
            await window.loadMarketingSubscribers();
        } else {
            showMarketingBanner(escapeMktHtml(data.message || 'Đồng bộ Mailchimp thất bại.'), true);
        }
    } catch {
        showMarketingBanner('Lỗi kết nối máy chủ khi đồng bộ Mailchimp.', true);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = 'Đồng bộ Mailchimp';
        }
    }
};

window.sendMarketingCampaign = async function () {
    const subject = (document.getElementById('mktSubject')?.value || '').trim();
    const htmlBody = (document.getElementById('mktHtmlBody')?.value || '').trim();
    const testEmail = (document.getElementById('mktTestEmail')?.value || '').trim();
    const provider = (document.getElementById('mktProvider')?.value || 'auto').trim();
    const btn = document.getElementById('btnSendMarketingCampaign');
    if (!subject || !htmlBody) {
        alert('Vui lòng nhập tiêu đề và nội dung email.');
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Đang gửi chiến dịch...';
    }

    try {
        const res = await fetch('/api/Marketing/SendCampaign', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
            body: JSON.stringify({ subject, htmlBody, testEmail: testEmail || null, provider })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            const modeLabel = data.sentViaMailchimp
                ? 'Đã gửi qua Mailchimp'
                : (data.sentViaSmtp ? 'Đã gửi SMTP thật' : 'Đã ghi nhận &amp; xem trước');
            showMarketingBanner(`<strong>${modeLabel}:</strong> ${escapeMktHtml(data.message || 'Hoàn tất.')} (${data.recipientCount || 0} người nhận)`, false);
        } else {
            showMarketingBanner(escapeMktHtml(data.message || 'Gửi chiến dịch thất bại.'), true);
        }
    } catch {
        showMarketingBanner('Lỗi kết nối máy chủ khi gửi chiến dịch.', true);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = 'Gửi 01 Chiến Dịch Email Marketing';
        }
    }
};

