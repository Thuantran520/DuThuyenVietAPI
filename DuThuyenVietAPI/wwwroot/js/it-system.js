// @ts-nocheck
let seoAuditItems = [];
let systemUsers = [];

const ALL_SYSTEM_ROLES = ['Customer', 'Staff', 'Accountant', 'Merchandiser', 'IT', 'Manager', 'Admin'];

function itHeaders() {
    const token = localStorage.getItem('auth_token');
    return {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
}

function switchItTab(panelId, btn) {
    document.querySelectorAll('.it-panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.it-tab').forEach(t => {
        const isMatch = btn ? (t === btn) : (t.getAttribute('onclick') || '').includes(panelId);
        t.classList.toggle('active', isMatch);
    });
    document.getElementById(panelId)?.classList.add('active');
    if (panelId === 'it-debug-panel') {
        renderJwtInspector();
        runApiHealthCheck();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    renderJwtInspector();
    await Promise.all([loadDatabaseHealth(), loadSeoAudit(), loadSystemUsers()]);
});

async function loadDatabaseHealth() {
    try {
        const res = await fetch('/api/ItSystem/DatabaseHealth', { headers: itHeaders() });
        if (!res.ok) throw new Error('Không tải được sức khỏe database');
        const data = await res.json();

        document.getElementById('itDbName').textContent = data.databaseName || 'DuThuyenVietDB';
        document.getElementById('itDbStatus').textContent = `Trạng thái: ${data.status || 'Online'}`;
        document.getElementById('itFkCount').textContent = data.foreignKeys ?? 0;
        document.getElementById('itIdxViewCount').textContent = `${data.nonClusteredIndexes ?? 0} / ${data.viewsCount ?? 0}`;

        const tbody = document.getElementById('dbMetricsBody');
        const metrics = data.metrics || [];
        tbody.innerHTML = metrics.length
            ? metrics.map(m => `
                <tr>
                    <td><code>${m.tableName}</code></td>
                    <td style="text-align:right; font-weight:700;">${Number(m.rowCount || 0).toLocaleString('vi-VN')}</td>
                </tr>
            `).join('')
            : '<tr><td colspan="2" style="text-align:center;color:#64748b;">Không có dữ liệu bảng.</td></tr>';
        if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'it-db-metrics' });
    } catch (e) {
        console.error(e);
        document.getElementById('itDbStatus').textContent = 'Lỗi kết nối kiểm tra DB';
        document.getElementById('itDbStatus').style.color = '#dc2626';
    }
}

async function runSyncRatings() {
    try {
        const res = await fetch('/api/ItSystem/SyncRatings', { method: 'POST', headers: itHeaders() });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showPopup(data.message || 'Không thể chạy đồng bộ rating.', 'Lỗi');
            return;
        }
        showPopup(data.message || 'Đã đồng bộ rating thành công.', 'Thành công');
        await loadDatabaseHealth();
    } catch (e) {
        console.error(e);
        showPopup('Lỗi kết nối khi chạy sp_SyncCruiseRatings.', 'Lỗi');
    }
}

async function runOptimizeSeo() {
    try {
        const res = await fetch('/api/ItSystem/OptimizeAllSeo', { method: 'POST', headers: itHeaders() });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showPopup(data.message || 'Không thể tối ưu SEO.', 'Lỗi');
            return;
        }
        showPopup(data.message || 'Đã sinh tự động SEO metadata.', 'Hoàn tất');
        await Promise.all([loadDatabaseHealth(), loadSeoAudit()]);
    } catch (e) {
        console.error(e);
        showPopup('Lỗi khi chạy tối ưu SEO.', 'Lỗi');
    }
}

async function loadSeoAudit() {
    try {
        const res = await fetch('/api/Seo/Audit', { headers: itHeaders() });
        if (!res.ok) throw new Error('Không tải được SEO audit');
        const data = await res.json();

        document.getElementById('itSeoReady').textContent = `${data.completeSeoCount ?? 0} / ${data.totalProducts ?? 0}`;
        document.getElementById('itSeoMissingNote').textContent = `${data.missingSeoCount ?? 0} sản phẩm thiếu metadata`;

        seoAuditItems = data.items || [];
        renderSeoAuditTable();
    } catch (e) {
        console.error(e);
        document.getElementById('seoAuditBody').innerHTML = '<tr><td colspan="5" style="text-align:center;color:#dc2626;">Lỗi tải kiểm toán SEO.</td></tr>';
    }
}

function renderSeoAuditTable() {
    const mode = document.getElementById('seoAuditFilter').value;
    const filtered = seoAuditItems.filter(it => {
        const isOk = it.hasMetaTitle && it.hasMetaDesc && it.hasCanonical;
        if (mode === 'Missing') return !isOk;
        if (mode === 'Complete') return isOk;
        return true;
    });

    const tbody = document.getElementById('seoAuditBody');
    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#64748b;">Không có mục nào khớp bộ lọc.</td></tr>';
        if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'it-seo-audit', resetPage: true });
        return;
    }

    tbody.innerHTML = filtered.map(it => {
        const isHotel = it.productType === 'Hotel';
        const isOk = it.hasMetaTitle && it.hasMetaDesc && it.hasCanonical;
        const editorUrl = isHotel
            ? `/admin/hotel-editor.html?id=${it.hotelId || ''}`
            : `/admin/cruise-editor.html?id=${it.cruiseId || ''}`;
        return `
            <tr>
                <td style="white-space:nowrap;"><span class="badge-type ${isHotel ? 'badge-hotel' : 'badge-cruise'}">${isHotel ? 'Khách sạn' : 'Du thuyền'}</span></td>
                <td>
                    <strong>${it.name}</strong>
                    <div style="font-size:0.78rem;color:#64748b;">slug: <code>${it.slug || '(trống)'}</code></div>
                </td>
                <td>
                    <a href="${it.canonicalUrl || '#'}" target="_blank" style="color:#0d9488;font-weight:600;text-decoration:none;white-space:nowrap;"><code>${it.canonicalUrl || '(chưa có)'}</code></a>
                    <div style="font-size:0.75rem; color:${it.mapUrl ? '#0369a1' : '#94a3b8'}; margin-top:2px; display:flex; align-items:center; gap:4px; white-space:nowrap;">${it.mapUrl ? '<img src="/images/icons/globe-earth.png" style="width:13px;height:13px;object-fit:contain;" alt=""> Đã gắn Google Maps' : '<img src="/images/icons/warning.png" style="width:13px;height:13px;object-fit:contain;" alt=""> Chưa có link Map'}</div>
                </td>
                <td>
                    <div style="font-size:0.85rem;font-weight:600;">${it.metaTitle || '<span style="color:#dc2626;">Thiếu Meta Title</span>'}</div>
                    <div style="font-size:0.78rem;color:#64748b;max-width:320px;">${it.metaDescription || 'Thiếu Meta Description'}</div>
                </td>
                <td class="seo-checklist" style="white-space:nowrap;">
                    <span class="${it.hasMetaTitle ? 'pill-ok' : 'pill-warn'}">Title</span>
                    <span class="${it.hasMetaDesc ? 'pill-ok' : 'pill-warn'}">Desc</span>
                    <span class="${isOk ? 'pill-ok' : 'pill-warn'}">${isOk ? 'Đạt chuẩn' : 'Cần bổ sung'}</span>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <button type="button" class="btn btn-primary" style="padding:5px 10px; font-size:12px; background:#0d9488; border-color:#0d9488; color:#fff; margin-right:4px; white-space:nowrap;" onclick="openItSeoModal(${it.productId})">Sửa SEO</button>
                    <a href="${editorUrl}" class="btn btn-outline" style="padding:5px 10px; font-size:12px; text-decoration:none; white-space:nowrap;">Setup</a>
                </td>
            </tr>
        `;
    }).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'it-seo-audit', resetPage: true });
}

let currentItSeoItem = null;

function openItSeoModal(productId) {
    const it = seoAuditItems.find(x => x.productId === productId);
    if (!it) return;
    currentItSeoItem = it;
    document.getElementById('itSeoProductId').value = it.productId;
    document.getElementById('itSeoModalHeader').textContent = `Chỉnh Sửa SEO: ${it.name}`;
    document.getElementById('itSeoTitle').value = it.metaTitle || '';
    document.getElementById('itSeoDesc').value = it.metaDescription || '';
    document.getElementById('itSeoKeywords').value = it.metaKeywords || '';
    document.getElementById('itSeoCanonical').value = it.canonicalUrl || '';
    document.getElementById('itSeoMapUrl').value = it.mapUrl || '';
    document.getElementById('itSeoModal').style.display = 'flex';
}

function closeItSeoModal() {
    const modal = document.getElementById('itSeoModal');
    if (modal) modal.style.display = 'none';
}

function autoFillItSeoModal() {
    if (!currentItSeoItem) return;
    const it = currentItSeoItem;
    const isHotel = it.productType === 'Hotel';
    const slug = it.slug || 'san-pham';
    document.getElementById('itSeoTitle').value = isHotel
        ? `${it.name} - Khách Sạn 5 Sao Vịnh Hạ Long | DuThuyenViet`
        : `${it.name} - Du Thuyền 5 Sao Vịnh Hạ Long | DuThuyenViet`;
    document.getElementById('itSeoDesc').value = (it.shortDescription && it.shortDescription.length >= 40)
        ? it.shortDescription
        : `Đặt phòng ${it.name} chính hãng giá ưu đãi nhất tại Du Thuyền Việt. Hỗ trợ 24/7, xác nhận đặt chỗ tức thì.`;
    document.getElementById('itSeoKeywords').value = isHotel
        ? `${it.name.toLowerCase()}, khách sạn hạ long, nghỉ dưỡng vịnh hạ long`
        : `${it.name.toLowerCase()}, du thuyền hạ long, tour du thuyền 5 sao`;
    document.getElementById('itSeoCanonical').value = isHotel
        ? `/khach-san/${it.hotelId || it.productId}-${slug}`
        : `/du-thuyen/${it.cruiseId || it.productId}-${slug}`;
    const mapEl = document.getElementById('itSeoMapUrl');
    if (mapEl && !mapEl.value.trim()) {
        mapEl.value = 'https://www.google.com/maps/@20.9522,107.0195,14z';
    }
}

async function saveItSeoModal() {
    const productId = document.getElementById('itSeoProductId').value;
    try {
        const res = await fetch(`/api/Products/${productId}/seo`, {
            method: 'PUT',
            headers: itHeaders(),
            body: JSON.stringify({
                metaTitle: document.getElementById('itSeoTitle').value,
                metaDescription: document.getElementById('itSeoDesc').value,
                metaKeywords: document.getElementById('itSeoKeywords').value,
                canonicalUrl: document.getElementById('itSeoCanonical').value,
                mapUrl: document.getElementById('itSeoMapUrl').value || null
            })
        });
        if (!res.ok) {
            showPopup('Không thể cập nhật SEO sản phẩm.', 'Lỗi');
            return;
        }
        closeItSeoModal();
        showPopup('Đã lưu cấu hình SEO thành công.', 'Thành công');
        await Promise.all([loadSeoAudit(), loadDatabaseHealth()]);
    } catch (e) {
        console.error(e);
        showPopup('Lỗi kết nối khi lưu SEO.', 'Lỗi');
    }
}

function renderJwtInspector() {
    const box = document.getElementById('jwtInspectorBox');
    if (!box) return;
    const token = localStorage.getItem('auth_token');
    const previewMode = localStorage.getItem('dtv_preview_customer_mode') === '1';
    if (!token) {
        box.innerHTML = '<div style="color:#dc2626;font-weight:700;">Chưa tìm thấy JWT Token trong localStorage.</div>';
        return;
    }
    const payload = typeof parseJwt === 'function' ? parseJwt(token) : null;
    const auth = typeof window.getAuthStatus === 'function' ? window.getAuthStatus() : { roles: [], primaryRole: 'unknown' };
    const expTime = payload?.exp ? new Date(payload.exp * 1000).toLocaleString('vi-VN') : 'Không xác định';
    const userName = payload?.['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] || payload?.unique_name || payload?.sub || 'Tài khoản nội bộ';

    box.innerHTML = `
        <div><strong>Tài khoản (Claim Name):</strong> <code>${userName}</code></div>
        <div><strong>Vai trò hiệu lực (Roles):</strong> <span style="color:#0d9488;font-weight:800;">${(auth.roles || []).join(', ').toUpperCase() || auth.primaryRole.toUpperCase()}</span></div>
        <div><strong>Thời hạn JWT Token:</strong> <span>${expTime}</span></div>
        <div><strong>Chế độ hiển thị Header:</strong> <span style="font-weight:700;color:${previewMode ? '#0284c7' : '#15803d'};">${previewMode ? 'Đang giả lập Khách hàng' : 'Giao diện Quản trị chuẩn'}</span></div>
    `;
}

function toggleDebugPreviewFromIt() {
    localStorage.setItem('dtv_preview_customer_mode', '1');
    window.location.href = '/index.html';
}

async function runApiHealthCheck() {
    const tbody = document.getElementById('itApiDebugBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#0284c7;font-weight:600;">Đang gửi request kiểm thử các API nghiệp vụ...</td></tr>';

    const endpoints = [
        { name: 'Danh mục Hợp nhất & SEO (Products)', url: '/api/Products?includeInactive=true' },
        { name: 'Nhánh Du Thuyền (Cruises)', url: '/api/Cruises?includeInactive=true&pageSize=50' },
        { name: 'Nhánh Khách Sạn Hạ Long (Hotels)', url: '/api/Hotels?includeInactive=true&pageSize=50' },
        { name: 'Tiện Ích Hệ Thống (Amenities)', url: '/api/Amenities' },
        { name: 'Mã Giảm Giá Đang Mở (Promotions)', url: '/api/Promotions/Active' },
        { name: 'Kiểm Toán SEO (Seo Audit)', url: '/api/Seo/Audit' },
        { name: 'Sức Khỏe SQL Server (DatabaseHealth)', url: '/api/ItSystem/DatabaseHealth' },
        { name: 'Sơ Đồ Trang Web (Sitemap XML)', url: '/sitemap.xml' }
    ];

    const rows = [];
    for (const ep of endpoints) {
        const t0 = performance.now();
        try {
            const res = await fetch(ep.url, { headers: itHeaders() });
            const ms = Math.round(performance.now() - t0);
            let summary = 'OK';
            const ct = res.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
                const json = await res.json().catch(() => null);
                if (Array.isArray(json)) summary = `${json.length} bản ghi`;
                else if (json && Array.isArray(json.items)) summary = `${json.items.length} sản phẩm`;
                else if (json && Array.isArray(json.data)) summary = `${json.data.length} mục`;
                else if (json && json.status) summary = `DB: ${json.status}`;
            } else {
                const txt = await res.text().catch(() => '');
                summary = `${txt.length.toLocaleString('vi-VN')} bytes XML/Text`;
            }
            const ok = res.ok;
            rows.push(`
                <tr>
                    <td style="white-space:nowrap;"><strong>${ep.name}</strong></td>
                    <td style="white-space:nowrap;"><code>${ep.url}</code></td>
                    <td style="white-space:nowrap;"><span class="${ok ? 'pill-ok' : 'pill-warn'}">HTTP ${res.status}</span></td>
                    <td style="font-weight:700; white-space:nowrap; color:${ms < 300 ? '#15803d' : '#b45309'};">${ms} ms</td>
                    <td style="white-space:nowrap;">${summary}</td>
                </tr>
            `);
        } catch (err) {
            rows.push(`
                <tr>
                    <td style="white-space:nowrap;"><strong>${ep.name}</strong></td>
                    <td style="white-space:nowrap;"><code>${ep.url}</code></td>
                    <td style="white-space:nowrap;"><span class="pill-warn">Lỗi kết nối</span></td>
                    <td style="white-space:nowrap;">-</td>
                    <td style="color:#dc2626; white-space:nowrap;">Không phản hồi</td>
                </tr>
            `);
        }
    }

    tbody.innerHTML = rows.join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'it-api-debug', resetPage: true });
}

async function loadSystemUsers() {
    try {
        const res = await fetch('/api/Users', { headers: itHeaders() });
        if (!res.ok) throw new Error('Không tải được danh sách người dùng');
        systemUsers = await res.json();
        renderUsersTable();
    } catch (e) {
        console.error(e);
        document.getElementById('itUsersBody').innerHTML = '<tr><td colspan="5" style="text-align:center;color:#dc2626;">Lỗi tải tài khoản.</td></tr>';
    }
}

function renderUsersTable() {
    const q = (document.getElementById('itUserSearch').value || '').trim().toLowerCase();
    const callerRole = (window.getAuthStatus ? window.getAuthStatus().primaryRole : 'guest').toLowerCase();
    const isAdmin = callerRole === 'admin';

    const filtered = systemUsers.filter(u => {
        if (!q) return true;
        return `${u.fullName || ''} ${u.userName || ''} ${u.email || ''}`.toLowerCase().includes(q);
    });

    const tbody = document.getElementById('itUsersBody');
    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;">Không tìm thấy tài khoản nào.</td></tr>';
        if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'it-users', resetPage: true });
        return;
    }

    tbody.innerHTML = filtered.map(u => {
        const role = (u.roles && u.roles[0]) || 'Customer';
        const targetIsAdmin = role === 'Admin';
        const roleOptions = ALL_SYSTEM_ROLES
            .filter(r => isAdmin || r !== 'Admin')
            .map(r => `<option value="${r}" ${r === role ? 'selected' : ''}>${r}</option>`)
            .join('');

        return `
            <tr>
                <td>
                    <strong>${u.fullName || u.userName}</strong>
                    <div style="font-size:0.78rem;color:#64748b;">@${u.userName}</div>
                </td>
                <td style="white-space:nowrap;">${u.email || '-'}</td>
                <td style="white-space:nowrap;"><span class="pill-ok">${role}</span></td>
                <td style="white-space:nowrap;">
                    <div style="display:flex; gap:6px; align-items:center; flex-wrap:nowrap;">
                        <select id="roleSel_${u.id}" ${!isAdmin && targetIsAdmin ? 'disabled' : ''} style="padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;">
                            ${roleOptions}
                        </select>
                        <button class="btn btn-outline" style="padding:6px 10px; white-space:nowrap;" ${!isAdmin && targetIsAdmin ? 'disabled' : ''} onclick="assignUserRole('${u.id}')">Lưu</button>
                    </div>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                    <button class="btn btn-outline" style="padding:6px 12px; white-space:nowrap;" ${!isAdmin && targetIsAdmin ? 'disabled' : ''} onclick="resetUserPassword('${u.id}', '${(u.email || u.userName).replace(/'/g, '')}')">Đổi Mật Khẩu</button>
                </td>
            </tr>
        `;
    }).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'it-users', resetPage: true });
}

async function assignUserRole(userId) {
    const sel = document.getElementById(`roleSel_${userId}`);
    if (!sel) return;
    try {
        const res = await fetch(`/api/Users/${userId}/assign-role`, {
            method: 'POST',
            headers: itHeaders(),
            body: JSON.stringify({ role: sel.value })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showPopup(data.message || 'Không đủ quyền đổi vai trò tài khoản này.', 'Từ chối');
            return;
        }
        showPopup(data.message || 'Đã cập nhật vai trò.', 'Thành công');
        await loadSystemUsers();
    } catch (e) {
        console.error(e);
        showPopup('Lỗi khi cập nhật vai trò.', 'Lỗi');
    }
}

async function resetUserPassword(userId, label) {
    const newPassword = prompt(`Nhập mật khẩu mới cho tài khoản ${label} (tối thiểu 6 ký tự, có chữ hoa, thường, số, ký tự đặc biệt):`);
    if (!newPassword) return;
    try {
        const res = await fetch(`/api/Users/${userId}/reset-password`, {
            method: 'POST',
            headers: itHeaders(),
            body: JSON.stringify({ newPassword })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showPopup(data.message || 'Mật khẩu chưa đạt chuẩn bảo mật hoặc không đủ quyền.', 'Lỗi');
            return;
        }
        showPopup(data.message || `Đã đặt lại mật khẩu cho ${label}.`, 'Thành công');
    } catch (e) {
        console.error(e);
        showPopup('Lỗi kết nối khi đặt lại mật khẩu.', 'Lỗi');
    }
}
