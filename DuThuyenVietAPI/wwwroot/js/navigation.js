// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Global Header Navigation & Template Loader Script
   ========================================================================== */

// 0. Embed Detection (Chống nháy header/footer/debug dock khi load trang con trong iframe Dashboard)
const isEmbeddedIframe = (function() {
    try { return window.self !== window.top; } catch { return true; }
})();
if (isEmbeddedIframe && !document.getElementById('dtv-iframe-embed-style')) {
    const embedSt = document.createElement('style');
    embedSt.id = 'dtv-iframe-embed-style';
    embedSt.textContent = `.main-header, .breadcrumbs-container, .main-footer, #dtvDebugDock { display: none !important; } body { background: #ffffff !important; } .content-wrapper, .container.py-5, .container.py-4 { padding-top: 12px !important; max-width: 100% !important; }`;
    (document.head || document.documentElement).appendChild(embedSt);
}

window.isAdminPathPermittedForRoles = function(path, roles) {
    const p = (path || '').toLowerCase();
    const r = Array.isArray(roles) ? roles : [];
    const has = (...allowed) => allowed.some(x => r.includes(x));
    if (p.includes('accounting.html')) return has('admin', 'manager', 'accountant');
    if (p.includes('it-system.html')) return has('admin', 'it');
    if (p.includes('users.html')) return has('admin', 'manager', 'it');
    if (p.includes('products-hub.html')) return has('admin', 'manager', 'merchandiser', 'it');
    if (p.includes('cruises.html') || p.includes('cruise-editor.html') || p.includes('hotel-editor.html') || p.includes('amenities.html') || p.includes('ads.html')) return has('admin', 'manager', 'merchandiser');
    if (p.includes('promotions.html')) return has('admin', 'manager', 'accountant', 'merchandiser', 'it', 'staff');
    if (p.includes('bookings.html')) return has('admin', 'manager', 'staff', 'accountant');
    if (p.includes('chat.html')) return has('admin', 'manager', 'staff');
    return true;
};

// 0.5 Global Auth Status & RBAC Helper (7 Roles + Multi-Role Debug Switcher)
window.getAuthStatus = function() {
    try {
        const token = localStorage.getItem('auth_token');
        if (!token || token === 'null' || token === 'undefined') {
            return { isLoggedIn: false, isAdmin: false, isStrictAdmin: false, isInternal: false, realIsInternal: false, roles: [], realRoles: [], primaryRole: 'guest', realPrimaryRole: 'guest', debugRole: null, defaultHomeUrl: '/index.html', user: null, token: null };
        }
        const parts = token.split('.');
        if (parts.length !== 3) {
            localStorage.removeItem('auth_token');
            return { isLoggedIn: false, isAdmin: false, isStrictAdmin: false, isInternal: false, realIsInternal: false, roles: [], realRoles: [], primaryRole: 'guest', realPrimaryRole: 'guest', debugRole: null, defaultHomeUrl: '/index.html', user: null, token: null };
        }
        const payload = JSON.parse(atob(parts[1]));
        if (payload.exp && payload.exp * 1000 < Date.now()) {
            localStorage.removeItem('auth_token');
            return { isLoggedIn: false, isAdmin: false, isStrictAdmin: false, isInternal: false, realIsInternal: false, roles: [], realRoles: [], primaryRole: 'guest', realPrimaryRole: 'guest', debugRole: null, defaultHomeUrl: '/index.html', user: null, token: null };
        }
        const rawRole = payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] || payload['role'] || [];
        const realRoles = (Array.isArray(rawRole) ? rawRole : [rawRole.toString()]).map(r => r.toLowerCase());
        const internalRoles = ['admin', 'manager', 'accountant', 'merchandiser', 'it', 'staff'];
        const realIsInternal = realRoles.some(r => internalRoles.includes(r));

        const resolvePrimary = (list) => list.includes('admin') ? 'admin'
            : list.includes('manager') ? 'manager'
            : list.includes('accountant') ? 'accountant'
            : list.includes('merchandiser') ? 'merchandiser'
            : list.includes('it') ? 'it'
            : list.includes('staff') ? 'staff'
            : 'customer';

        const realPrimaryRole = resolvePrimary(realRoles);

        const allowedDebugRoles = ['admin', 'manager', 'merchandiser', 'accountant', 'it', 'staff', 'customer'];
        const rawDebugRole = (localStorage.getItem('dtv_debug_role') || '').trim().toLowerCase();
        const isLegacyCustomerPreview = !rawDebugRole && localStorage.getItem('dtv_preview_customer_mode') === '1' && !window.location.pathname.toLowerCase().includes('/admin/');
        const activeDebugRole = realIsInternal
            ? (allowedDebugRoles.includes(rawDebugRole) ? rawDebugRole : (isLegacyCustomerPreview ? 'customer' : null))
            : null;

        const roles = activeDebugRole ? [activeDebugRole] : realRoles;
        const primaryRole = activeDebugRole || realPrimaryRole;
        const isInternal = activeDebugRole ? (activeDebugRole !== 'customer') : realIsInternal;

        const homeMap = {
            admin: '/admin/profile.html',
            manager: '/admin/profile.html',
            accountant: '/admin/profile.html',
            merchandiser: '/admin/profile.html',
            it: '/admin/profile.html',
            staff: '/admin/profile.html',
            customer: '/profile.html'
        };

        return {
            isLoggedIn: true,
            isAdmin: isInternal,
            isStrictAdmin: roles.includes('admin'),
            isInternal: isInternal,
            realIsInternal: realIsInternal,
            isManager: roles.includes('manager'),
            isMerchandiser: roles.includes('merchandiser'),
            isAccountant: roles.includes('accountant'),
            isIT: roles.includes('it'),
            isStaff: roles.includes('staff'),
            roles: roles,
            realRoles: realRoles,
            primaryRole: primaryRole,
            realPrimaryRole: realPrimaryRole,
            debugRole: activeDebugRole,
            defaultHomeUrl: homeMap[primaryRole] || '/index.html',
            user: payload,
            token: token
        };
    } catch (e) {
        localStorage.removeItem('auth_token');
        return { isLoggedIn: false, isAdmin: false, isStrictAdmin: false, isInternal: false, realIsInternal: false, roles: [], realRoles: [], primaryRole: 'guest', realPrimaryRole: 'guest', debugRole: null, defaultHomeUrl: '/index.html', user: null, token: null };
    }
};

// Immediate Route Guard for Admin & Protected paths per Role
(function checkImmediateGuards() {
    const path = window.location.pathname.toLowerCase();
    const isAdminPath = path.includes('/admin/');
    const isHistoryPath = path.includes('history.html');
    const isCustomerProfile = (path.endsWith('/profile.html') || path.includes('/profile.html')) && !isAdminPath;

    const auth = window.getAuthStatus();

    if (isAdminPath) {
        if (!auth.isLoggedIn) {
            if (!isEmbeddedIframe) window.location.replace('/login.html');
            return;
        }
        // Khi đang nhúng trong iframe Dashboard, giao cho khung cha điều phối phân quyền & điều hướng
        if (isEmbeddedIframe) return;
        if (!auth.isInternal) {
            if (auth.realIsInternal && auth.debugRole === 'customer') {
                window.location.replace('/profile.html');
            } else {
                window.location.replace('/404.html');
            }
            return;
        }

        // Kiểm tra phân quyền chi tiết từng trang trong /admin/
        if (!window.isAdminPathPermittedForRoles(path, auth.roles)) {
            window.location.replace('/admin/profile.html');
            return;
        }
    }

    if ((isHistoryPath || isCustomerProfile) && !auth.isLoggedIn) {
        window.location.replace('/login.html');
        return;
    }
})();

// Function to render top navigation links based on Role
function renderTopNav(keepDrawerOpen = false) {
    if (isEmbeddedIframe) return;
    const nav = document.getElementById('topNav');
    if (!nav) return;

    if (!document.getElementById('dtvHeaderWideStyle')) {
        const hStyle = document.createElement('style');
        hStyle.id = 'dtvHeaderWideStyle';
        hStyle.textContent = `
            .main-header .container,
            .breadcrumbs-container .container {
                max-width: 100% !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 36px !important;
                display: flex !important;
                justify-content: space-between !important;
                align-items: center !important;
                gap: 24px !important;
            }
            .main-header .logo {
                order: 1 !important;
                margin-right: auto !important;
                margin-left: 0 !important;
                flex-shrink: 0 !important;
            }
            @media (min-width: 961px) {
                .main-header nav#topNav {
                    order: 2 !important;
                    margin-left: auto !important;
                    display: flex !important;
                    align-items: center !important;
                    justify-content: flex-end !important;
                    gap: 22px !important;
                    flex-wrap: wrap !important;
                }
            }
            @media (max-width: 960px) {
                .main-header nav#topNav {
                    display: none !important;
                }
                .main-header nav#topNav.mobile-open {
                    display: flex !important;
                }
            }
            .main-header nav#topNav a {
                white-space: nowrap !important;
                margin: 0 !important;
            }
        `;
        document.head.appendChild(hStyle);
    }

    const auth = window.getAuthStatus();

    if (!auth.isLoggedIn) {
        nav.innerHTML = `
            <a href="/search.html">Tìm Du Thuyền</a>
            <a href="/hotels.html">Khách Sạn Hạ Long</a>
            <a href="/blog.html">Cẩm Nang</a>
            <a href="/cart.html" id="navCartLink" title="Sổ Hải Trình & Ví Đặt Chỗ Hợp Nhất" style="display:inline-flex;align-items:center;gap:5px;"><img src="/images/icons/cruise-yacht.png" class="app-icon-sm" alt=""> Sổ Hải Trình <span id="navCartBadge" class="nav-cart-badge" style="display:none;background:#f59e0b;color:#fff;font-size:11px;font-weight:700;padding:1px 6px;border-radius:999px;">0</span></a>
            <a href="/login.html" style="font-weight: 600;">Đăng nhập</a>
            <a href="/register.html" class="nav-btn-account">Đăng ký</a>
        `;
        if (window.DtvCart && typeof window.DtvCart.updateBadge === 'function') window.DtvCart.updateBadge();
        return;
    }

    const isAdminPage = window.location.pathname.toLowerCase().includes('/admin/');
    const isCustomerPreview = (auth.realIsInternal && auth.primaryRole === 'customer') || (auth.isInternal && localStorage.getItem('dtv_preview_customer_mode') === '1' && !isAdminPage);

    const customerMenuHtml = `
        <a href="/search.html">Tìm Du Thuyền</a>
        <a href="/hotels.html">Khách Sạn Hạ Long</a>
        <a href="/blog.html">Cẩm Nang</a>
        <a href="/cart.html" id="navCartLink" title="Sổ Hải Trình & Ví Đặt Chỗ Hợp Nhất" style="display:inline-flex;align-items:center;gap:5px;"><img src="/images/icons/cruise-yacht.png" class="app-icon-sm" alt=""> Sổ Hải Trình <span id="navCartBadge" class="nav-cart-badge" style="display:none;background:#f59e0b;color:#fff;font-size:11px;font-weight:700;padding:1px 6px;border-radius:999px;">0</span></a>
        <a href="/history.html">Lịch sử</a>
        <a href="/profile.html" class="nav-btn-account"><img src="/images/icons/user.png" class="app-icon-sm" alt=""> Tài khoản</a>
    `;

    let menuHtml = '';
    if (isCustomerPreview) {
        menuHtml = customerMenuHtml;
    } else {
        switch (auth.primaryRole) {
            case 'merchandiser':
                menuHtml = `
                    <a href="/admin/products-hub.html?v=3" class="nav-btn-admin"><img src="/images/icons/cruise-yacht.png" class="app-icon-sm" alt=""> Quản Lý Sản Phẩm</a>
                    <a href="/admin/amenities.html?v=3">Tiện Ích</a>
                    <a href="/admin/ads.html">Quảng Cáo</a>
                    <a href="/blog.html">Xem Cẩm Nang</a>
                    <a href="/admin/profile.html?v=3" class="nav-btn-account"><img src="/images/icons/user.png" class="app-icon-sm" alt=""> Hồ Sơ (Merchandiser)</a>
                `;
                break;
            case 'accountant':
                menuHtml = `
                    <a href="/admin/accounting.html" class="nav-btn-admin"><img src="/images/icons/revenue-chart.png" class="app-icon-sm" alt=""> Kế Toán & Doanh Thu</a>
                    <a href="/admin/bookings.html">Đối Soát Đơn</a>
                    <a href="/admin/profile.html" class="nav-btn-account"><img src="/images/icons/user.png" class="app-icon-sm" alt=""> Hồ Sơ (Kế Toán)</a>
                `;
                break;
            case 'it':
                menuHtml = `
                    <a href="/admin/it-system.html" class="nav-btn-admin"><img src="/images/icons/laptop.png" class="app-icon-sm" alt=""> Hệ Thống & Debug (IT)</a>
                    <a href="/admin/products-hub.html">Sản Phẩm & SEO</a>
                    <a href="/admin/users.html">Phân Quyền</a>
                    <a href="/admin/profile.html" class="nav-btn-account"><img src="/images/icons/user.png" class="app-icon-sm" alt=""> Hồ Sơ (IT)</a>
                `;
                break;
            case 'staff':
                menuHtml = `
                    <a href="/admin/bookings.html" class="nav-btn-admin"><img src="/images/icons/clipboard.png" class="app-icon-sm" alt=""> Đơn Đặt Phòng</a>
                    <a href="/admin/chat.html">Live Chat Khách</a>
                    <a href="/admin/profile.html" class="nav-btn-account"><img src="/images/icons/staff.png" class="app-icon-sm" alt=""> Hồ Sơ (CSKH)</a>
                `;
                break;
            case 'manager':
            case 'admin':
                menuHtml = `
                    <a href="/admin/profile.html" class="nav-btn-admin"><img src="/images/icons/admin-crown.png" class="app-icon-sm" alt=""> Dashboard</a>
                    <a href="/admin/products-hub.html">Sản Phẩm</a>
                    <a href="/admin/bookings.html">Đặt Phòng</a>
                    <a href="/admin/accounting.html">Kế Toán</a>
                    ${auth.primaryRole === 'admin' ? '<a href="/admin/it-system.html">IT & DB</a>' : '<a href="/admin/users.html">Nhân Sự</a>'}
                `;
                break;
            default: // customer
                menuHtml = customerMenuHtml;
                break;
        }
    }

    // Không nhúng nút chuyển chế độ vào #topNav để tránh làm nhảy/vỡ hàng các link trên thanh header.
    // Thay vào đó, khởi tạo bộ công cụ Debug & Chuyển Giao Diện nổi bên ngoài (góc trái dưới).
    nav.innerHTML = `${menuHtml}<a href="#" id="btnLogoutBtn" class="nav-btn-logout">Đăng xuất</a>`;
    if (window.DtvCart && typeof window.DtvCart.updateBadge === 'function') window.DtvCart.updateBadge();

    renderFloatingDebugDock(auth, isCustomerPreview, isAdminPage, keepDrawerOpen);

    const btnLogout = document.getElementById('btnLogoutBtn');
    if (btnLogout) {
        btnLogout.addEventListener('click', (e) => {
            e.preventDefault();
            localStorage.removeItem('auth_token');
            localStorage.removeItem('dtv_preview_customer_mode');
            localStorage.removeItem('dtv_debug_role');
            sessionStorage.clear();
            window.location.href = '/index.html';
        });
    }
}

function renderFloatingDebugDock(auth, isCustomerPreview, isAdminPage, keepDrawerOpen = false) {
    const existing = document.getElementById('dtvDebugDock');
    if (isEmbeddedIframe || !auth || (!auth.isInternal && !auth.realIsInternal)) {
        if (existing) existing.remove();
        return;
    }
    const wasDrawerOpen = keepDrawerOpen === true || !!document.getElementById('dtvDebugDrawer')?.classList.contains('open');

    if (!document.getElementById('dtvDebugDockStyle')) {
        const st = document.createElement('style');
        st.id = 'dtvDebugDockStyle';
        st.textContent = `
            .dtv-debug-dock { position:fixed; left:18px; bottom:18px; z-index:9998; font-family:'Inter',sans-serif; }
            .dtv-debug-bar { display:inline-flex; align-items:center; gap:4px; background:#0f172a; color:#f8fafc; padding:5px; border-radius:999px; box-shadow:0 10px 25px rgba(15,23,42,0.32); border:1px solid rgba(148,163,184,0.28); }
            .dtv-debug-icon-btn { width:34px; height:34px; border-radius:50%; border:none; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; transition:all 0.15s; color:#ffffff; }
            .dtv-debug-icon-btn:hover { transform:scale(1.06); filter:brightness(1.08); }
            .dtv-debug-menu-btn { background:transparent; border:none; color:#e2e8f0; font-size:11.5px; font-weight:700; padding:0 10px 0 6px; cursor:pointer; display:inline-flex; align-items:center; gap:5px; white-space:nowrap; }
            .dtv-debug-menu-btn:hover { color:#38bdf8; }
            .dtv-debug-drawer { display:none; position:absolute; left:0; bottom:50px; width:326px; max-width:92vw; max-height:80vh; overflow-y:auto; background:#ffffff; color:#0f172a; border-radius:16px; box-shadow:0 20px 45px rgba(15,23,42,0.26); border:1px solid #cbd5e1; padding:15px; }
            .dtv-debug-drawer.open { display:block; }
            .dtv-role-grid { display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:8px; }
            .dtv-role-btn { text-align:left; padding:7px 9px; border-radius:9px; border:1px solid #e2e8f0; background:#f8fafc; color:#1e293b; cursor:pointer; transition:all 0.15s; font-family:inherit; }
            .dtv-role-btn:hover { border-color:#0d9488; background:#f0fdfa; }
            .dtv-role-btn.is-active { border-color:#0d9488; background:#0f766e; color:#ffffff; box-shadow:0 3px 10px rgba(13,148,136,0.24); }
            .dtv-role-btn.is-active .dtv-role-sub { color:rgba(255,255,255,0.85); }
            .dtv-role-title { font-size:11.5px; font-weight:800; letter-spacing:0.2px; display:block; }
            .dtv-role-sub { font-size:10.5px; color:#64748b; display:block; margin-top:1px; }
            .dtv-debug-links { display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:8px; }
            .dtv-debug-links a { text-decoration:none; font-size:12px; font-weight:600; color:#334155; background:#f8fafc; border:1px solid #e2e8f0; padding:7px 9px; border-radius:8px; transition:all 0.15s; display:block; }
            .dtv-debug-links a:hover { border-color:#0d9488; color:#0f766e; background:#f0fdfa; }
        `;
        document.head.appendChild(st);
    }

    const roleMeta = {
        admin: { label: 'ADMIN', desc: 'Tối cao (12/12 tab)', color: '#0d9488' },
        manager: { label: 'MANAGER', desc: 'Điều hành (11/12 tab)', color: '#0284c7' },
        merchandiser: { label: 'MERCHANDISER', desc: 'SP, SEO, MKT, KM', color: '#7c3aed' },
        accountant: { label: 'ACCOUNTANT', desc: 'Kế toán & Đặt phòng', color: '#d97706' },
        it: { label: 'IT', desc: 'Hệ thống, DB & SEO', color: '#2563eb' },
        staff: { label: 'STAFF', desc: 'CSKH, Đơn & Chat', color: '#059669' },
        customer: { label: 'CUSTOMER', desc: 'Giao diện Khách hàng', color: '#475569' }
    };

    const currentRole = (auth.primaryRole || 'staff').toLowerCase();
    const realRoleUpper = (auth.realPrimaryRole || currentRole).toUpperCase();
    const activeMeta = roleMeta[currentRole] || roleMeta.admin;

    const dock = existing || document.createElement('div');
    dock.id = 'dtvDebugDock';
    dock.className = 'dtv-debug-dock';

    const eyeSvg = isCustomerPreview
        ? `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
        : `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;

    const roleButtonsHtml = Object.keys(roleMeta).map(rKey => {
        const m = roleMeta[rKey];
        const isActive = currentRole === rKey;
        const spanStyle = rKey === 'customer' ? 'grid-column: span 2;' : '';
        return `
            <button type="button" class="dtv-role-btn ${isActive ? 'is-active' : ''}" data-debug-role="${rKey}" style="${spanStyle}">
                <span class="dtv-role-title">${m.label}</span>
                <span class="dtv-role-sub">${m.desc}</span>
            </button>
        `;
    }).join('');

    dock.innerHTML = `
        <div class="dtv-debug-drawer ${wasDrawerOpen ? 'open' : ''}" id="dtvDebugDrawer">
            <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:8px; border-bottom:1px solid #e2e8f0;">
                <div>
                    <div style="font-size:10.5px; color:#64748b; font-weight:700; text-transform:uppercase;">Debug Phân Quyền Đa Tầng</div>
                    <div style="font-size:13px; font-weight:800; color:#0f172a; margin-top:2px;">Đang xem: <span style="color:${activeMeta.color};">${activeMeta.label}</span></div>
                </div>
                <span style="font-size:10.5px; font-weight:700; padding:3px 8px; border-radius:999px; background:${auth.debugRole ? '#fef3c7' : '#ccfbf1'}; color:${auth.debugRole ? '#92400e' : '#0f766e'};">
                    ${auth.debugRole ? 'Giả lập' : 'Token gốc'}
                </span>
            </div>

            <div style="font-size:11px; font-weight:700; color:#475569; margin-top:10px;">Chuyển nhanh 7 Role (ẩn/hiện tab tự động):</div>
            <div class="dtv-role-grid">
                ${roleButtonsHtml}
            </div>

            ${auth.debugRole ? `
                <button type="button" id="btnResetDebugRole" style="width:100%; margin-top:8px; padding:7px 10px; border-radius:8px; border:1px dashed #94a3b8; background:#f8fafc; color:#334155; font-size:11.5px; font-weight:700; cursor:pointer;">
                    Khôi phục Role gốc (${realRoleUpper})
                </button>
            ` : ''}

            <div style="font-size:11px; font-weight:700; color:#64748b; margin-top:12px;">Lối tắt nghiệp vụ &amp; Debug:</div>
            <div class="dtv-debug-links">
                <a href="/admin/products-hub.html">Sản Phẩm &amp; MKT</a>
                <a href="/admin/cruises.html">Du Thuyền &amp; KS</a>
                <a href="/admin/it-system.html">IT &amp; Debug Hệ Thống</a>
                <a href="/admin/profile.html">Admin Dashboard</a>
                <a href="/admin/bookings.html">Đơn Đặt Phòng</a>
                <a href="/admin/accounting.html">Kế Toán &amp; DT</a>
                <a href="/index.html">Trang Chủ Khách</a>
                <a href="/sitemap.xml" target="_blank">Sitemap XML</a>
            </div>
        </div>
        <div class="dtv-debug-bar">
            <button type="button" id="btnSwitchViewMode" class="dtv-debug-icon-btn" style="background:${activeMeta.color};" title="${isCustomerPreview ? 'Bấm để quay về giao diện Quản trị (' + realRoleUpper + ')' : 'Bấm để chuyển nhanh sang Giao diện Khách hàng'}">
                ${eyeSvg}
            </button>
            <button type="button" id="btnToggleDebugDrawer" class="dtv-debug-menu-btn" title="Mở bảng chuyển 7 Role & Debug">
                <span>${activeMeta.label}${auth.debugRole ? ' *' : ''}</span>
                <span style="font-size:10px; opacity:0.8;">▲</span>
            </button>
        </div>
    `;

    if (!existing) document.body.appendChild(dock);

    const switchDebugRole = (nextRole) => {
        if (!nextRole) {
            localStorage.removeItem('dtv_debug_role');
            localStorage.removeItem('dtv_preview_customer_mode');
        } else if (nextRole === 'customer') {
            localStorage.setItem('dtv_debug_role', 'customer');
            localStorage.setItem('dtv_preview_customer_mode', '1');
        } else {
            localStorage.setItem('dtv_debug_role', nextRole);
            localStorage.removeItem('dtv_preview_customer_mode');
        }

        const pathNow = window.location.pathname.toLowerCase();
        const nextAuth = window.getAuthStatus();

        if (nextAuth.primaryRole === 'customer') {
            if (isAdminPage) {
                window.location.href = '/index.html';
            } else {
                renderTopNav(false);
            }
            return;
        }

        if (pathNow.includes('/admin/profile.html')) {
            if (typeof window.applyRoleWorkspaceLayout === 'function') {
                window.applyRoleWorkspaceLayout();
            }
            renderTopNav(true);
            return;
        }

        if (pathNow.includes('/admin/') && !window.isAdminPathPermittedForRoles(pathNow, nextAuth.roles)) {
            window.location.href = '/admin/profile.html';
            return;
        }

        renderTopNav(true);
    };

    dock.querySelectorAll('[data-debug-role]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            switchDebugRole(btn.getAttribute('data-debug-role'));
        });
    });

    document.getElementById('btnResetDebugRole')?.addEventListener('click', (e) => {
        e.stopPropagation();
        switchDebugRole(null);
    });

    document.getElementById('btnSwitchViewMode')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isCustomerPreview) {
            switchDebugRole(null);
        } else {
            switchDebugRole('customer');
        }
    });

    document.getElementById('btnToggleDebugDrawer')?.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('dtvDebugDrawer')?.classList.toggle('open');
    });

    if (!window._dtvDebugOutsideBound) {
        window._dtvDebugOutsideBound = true;
        document.addEventListener('click', (e) => {
            const d = document.getElementById('dtvDebugDock');
            const drawer = document.getElementById('dtvDebugDrawer');
            if (drawer && drawer.classList.contains('open') && d && !d.contains(e.target)) {
                drawer.classList.remove('open');
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    // Làm mới Disk Cache trình duyệt 1 lần sau bản cập nhật bỏ max-age=86400 cho HTML/CSS/JS
    try {
        if (!localStorage.getItem('dtv_cache_purged_v3')) {
            localStorage.setItem('dtv_cache_purged_v3', '1');
            const purgeUrls = [
                '/css/admin.css',
                '/css/promotions.css',
                '/admin/amenities.html',
                '/admin/accounting.html',
                '/admin/it-system.html',
                '/admin/products-hub.html',
                '/admin/promotions.html',
                '/admin/profile.html'
            ];
            purgeUrls.forEach(u => fetch(u, { cache: 'reload' }).catch(() => {}));
            if (window.location.pathname.toLowerCase().includes('/admin/amenities.html') && !document.getElementById('dtv-embed-style') && !window.location.search.includes('v=3')) {
                const modalCheck = document.getElementById('amenity-modal');
                if (modalCheck && getComputedStyle(modalCheck).display !== 'none') {
                    window.location.replace('/admin/amenities.html?v=3');
                    return;
                }
            }
        }
    } catch {}
    if (isEmbeddedIframe) return;
    // 1. Initial Top Nav attempt if DOM already contains #topNav
    renderTopNav();

    // 2 & 3. Load Header and Footer Templates in parallel with sessionStorage cache
    async function loadTemplateCached(url, storageKey) {
        try {
            const cached = sessionStorage.getItem(storageKey);
            if (cached) return cached;
        } catch {}
        const res = await fetch(url);
        if (!res.ok) return null;
        const html = await res.text();
        try {
            sessionStorage.setItem(storageKey, html);
        } catch {}
        return html;
    }

    const headerContainer = document.querySelector('header.main-header');
    const footerContainer = document.querySelector('footer.main-footer');

    await Promise.all([
        (async () => {
            if (!headerContainer) return;
            try {
                const html = await loadTemplateCached('/header.html', 'dtv_tpl_header_v3');
                if (html !== null) {
                    headerContainer.innerHTML = html;
                    // Render Top Nav after header template is injected
                    renderTopNav();
                    const toggleBtn = document.getElementById('mobileMenuToggle');
                    const topNavEl = document.getElementById('topNav');
                    if (toggleBtn && topNavEl) {
                        toggleBtn.addEventListener('click', (ev) => {
                            ev.stopPropagation();
                            const opened = topNavEl.classList.toggle('mobile-open');
                            toggleBtn.setAttribute('aria-expanded', opened ? 'true' : 'false');
                        });
                        topNavEl.addEventListener('click', (ev) => {
                            if (ev.target && ev.target.closest('a')) {
                                topNavEl.classList.remove('mobile-open');
                                toggleBtn.setAttribute('aria-expanded', 'false');
                            }
                        });
                        document.addEventListener('click', (ev) => {
                            if (topNavEl.classList.contains('mobile-open') && !headerContainer.contains(ev.target)) {
                                topNavEl.classList.remove('mobile-open');
                                toggleBtn.setAttribute('aria-expanded', 'false');
                            }
                        });
                    }
                }
            } catch (e) {
                console.error('Error loading header template:', e);
            } finally {
                // Always make header visible (fade in)
                headerContainer.style.opacity = '1';
            }
        })(),
        (async () => {
            if (!footerContainer) return;
            try {
                const html = await loadTemplateCached('/footer.html', 'dtv_tpl_footer_v3');
                if (html !== null) {
                    footerContainer.innerHTML = html;
                    // Toggle auth-dependent items in footer
                    const auth = window.getAuthStatus();
                    const footerHistory = document.getElementById('footerHistoryItem');
                    if (footerHistory) {
                        footerHistory.style.display = auth.isLoggedIn ? 'block' : 'none';
                    }
                }
            } catch (e) {
                console.error('Error loading footer template:', e);
            }
        })()
    ]);

    // 3.5 Clean any rogue breadcrumb separator elements or empty items
    document.querySelectorAll('.breadcrumbs li').forEach(li => {
        const cleanText = li.textContent.replace(/[\/\s\\]/g, '');
        if (!cleanText && !li.querySelector('img, svg, a')) {
            li.remove();
        }
    });

    // 4. Dynamic Back Button Injection
    const container = document.querySelector('.breadcrumbs-container .container');
    if (container) {
        container.style.display = 'flex';
        container.style.justifyContent = 'space-between';
        container.style.alignItems = 'center';
        
        const backBtn = document.createElement('button');
        backBtn.className = 'btn-back';
        backBtn.innerHTML = '<img src="/images/icons/arrow-left.png" class="app-icon-sm" alt="←"> Quay lại';
        backBtn.style.background = 'transparent';
        backBtn.style.border = '1px solid var(--border)';
        backBtn.style.padding = '6px 14px';
        backBtn.style.borderRadius = '8px';
        backBtn.style.cursor = 'pointer';
        backBtn.style.fontSize = '0.9rem';
        backBtn.style.fontWeight = '600';
        backBtn.style.color = 'var(--text-dark)';
        backBtn.style.display = 'flex';
        backBtn.style.alignItems = 'center';
        backBtn.style.gap = '6px';
        backBtn.style.transition = 'all 0.2s';
        
        backBtn.addEventListener('mouseenter', () => {
            backBtn.style.background = 'var(--bg-light)';
            backBtn.style.borderColor = 'var(--primary)';
            backBtn.style.color = 'var(--primary)';
        });
        backBtn.addEventListener('mouseleave', () => {
            backBtn.style.background = 'transparent';
            backBtn.style.borderColor = 'var(--border)';
            backBtn.style.color = 'var(--text-dark)';
        });
        
        backBtn.addEventListener('click', () => {
            if (document.referrer && document.referrer.includes(window.location.host)) {
                window.history.back();
            } else {
                window.location.href = '/index.html';
            }
        });
        
        container.appendChild(backBtn);
    }

    // 5. Path history tracker for breadcrumbs
    const referrer = document.referrer || '';
    if (referrer.includes('search.html')) {
        sessionStorage.setItem('came_from_search', 'true');
    } else if (referrer.includes('index.html') || referrer === '') {
        sessionStorage.setItem('came_from_search', 'false');
    }
    
    // Hide Search item in breadcrumbs if not coming from search journey
    const searchItem = document.getElementById('breadcrumb-search-item');
    if (searchItem && sessionStorage.getItem('came_from_search') !== 'true') {
        searchItem.remove();
    }

    // Dynamic injection of Live Chat & Popup Ads on customer pages
    if (!window.location.pathname.toLowerCase().includes('/admin/')) {
        if (!document.querySelector('script[src*="cart.js"]')) {
            const cartScript = document.createElement('script');
            cartScript.src = '/js/cart.js?v=1';
            document.body.appendChild(cartScript);
        }
        if (!document.querySelector('script[src*="live-chat.js"]')) {
            const chatScript = document.createElement('script');
            chatScript.src = '/js/live-chat.js?v=33';
            document.body.appendChild(chatScript);
        }
        if (!document.querySelector('script[src*="popup-ad.js"]')) {
            const adScript = document.createElement('script');
            adScript.src = '/js/popup-ad.js?v=4';
            document.body.appendChild(adScript);
        }
    }
});

// Global Footer Newsletter Handler (Email Marketing Subscription)
window.submitFooterNewsletter = async function(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const form = e && e.currentTarget ? e.currentTarget : document.querySelector('.newsletter-form');
    const emailInput = form ? form.querySelector('input[type="email"]') : null;
    const email = emailInput ? emailInput.value.trim() : '';

    if (!email) {
        if (window.Popup && typeof window.Popup.show === 'function') {
            window.Popup.show('Thiếu thông tin', 'Vui lòng nhập địa chỉ email của bạn.', 'warning');
        }
        return false;
    }

    try {
        const res = await fetch('/api/Marketing/Subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            localStorage.setItem('dtv_newsletter_subscribed', '1');
            localStorage.setItem('dtv_newsletter_email', email.toLowerCase());
            if (window.DTVNewsletterPopup && typeof window.DTVNewsletterPopup.refreshVisibility === 'function') {
                window.DTVNewsletterPopup.refreshVisibility();
            }
            if (window.Popup && typeof window.Popup.show === 'function') {
                window.Popup.show('Đăng ký thành công', data.message || 'Cảm ơn bạn đã đăng ký nhận ưu đãi qua Email!', 'success');
            }
            if (form && typeof form.reset === 'function') form.reset();
        } else {
            if (window.Popup && typeof window.Popup.show === 'function') {
                window.Popup.show('Thông báo', data.message || 'Không thể đăng ký lúc này.', 'error');
            }
        }
    } catch {
        if (window.Popup && typeof window.Popup.show === 'function') {
            window.Popup.show('Lỗi kết nối', 'Vui lòng thử lại sau.', 'error');
        }
    }
    return false;
};

// Global Helper to Generate SEO Slugs
window.generateSlug = function(text) {
    if (!text) return '';
    return text.toString().toLowerCase()
        .normalize('NFD') 
        .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
        .replace(/[đĐ]/g, 'd')
        .replace(/[^a-z0-9\s-]/g, '') // Keep letters, numbers, spaces, hyphens
        .trim()
        .replace(/\s+/g, '-') // Replace spaces with hyphens
        .replace(/-+/g, '-'); // Remove duplicate hyphens
};

// Shared Compact Pagination Helper (max 8 numeric buttons + '...' ellipsis, default 5 rows/page)
window.DtvPaginate = (function () {
    const pageState = {};

    function getPageTokens(currentPage, totalPages, maxButtons = 8) {
        if (totalPages <= maxButtons) {
            return Array.from({ length: totalPages }, (_, i) => i + 1);
        }
        const innerBudget = Math.max(1, maxButtons - 2);
        let start = Math.max(2, currentPage - Math.floor(innerBudget / 2));
        let end = start + innerBudget - 1;
        if (end >= totalPages) {
            end = totalPages - 1;
            start = Math.max(2, end - innerBudget + 1);
        }
        const tokens = [1];
        if (start > 2) tokens.push('...');
        for (let p = start; p <= end; p++) tokens.push(p);
        if (end < totalPages - 1) tokens.push('...');
        tokens.push(totalPages);
        return tokens;
    }

    function renderBar({ container, currentPage, totalItems, pageSize = 5, maxButtons = 8, onPageChange }) {
        if (!container) return;
        if (!totalItems || totalItems <= 0) {
            container.innerHTML = '';
            container.style.display = 'none';
            return;
        }
        const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
        const cur = Math.min(Math.max(1, currentPage), totalPages);
        const startRow = (cur - 1) * pageSize + 1;
        const endRow = Math.min(totalItems, cur * pageSize);
        const tokens = getPageTokens(cur, totalPages, maxButtons);

        const btnsHtml = tokens.map(tok => {
            if (tok === '...') {
                return `<span style="padding:0 6px; color:#64748b; font-weight:700; user-select:none;">...</span>`;
            }
            const isCur = tok === cur;
            return `<button type="button" data-dtv-page="${tok}" style="min-width:34px;height:34px;padding:0 8px;border-radius:8px;border:1px solid ${isCur ? '#0d9488' : '#cbd5e1'};background:${isCur ? '#0d9488' : '#fff'};color:${isCur ? '#fff' : '#334155'};font-weight:700;font-size:13px;cursor:pointer;">${tok}</button>`;
        }).join('');

        container.style.display = 'flex';
        container.style.justifyContent = 'space-between';
        container.style.alignItems = 'center';
        container.style.flexWrap = 'wrap';
        container.style.gap = '10px';
        container.style.marginTop = '16px';
        container.style.paddingTop = '12px';
        container.style.borderTop = '1px solid #e2e8f0';

        container.innerHTML = `
            <div style="font-size:13px; color:#64748b;">
                Hiển thị <strong>${startRow}–${endRow}</strong> / <strong>${totalItems}</strong> mục (Trang ${cur}/${totalPages})
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <button type="button" data-dtv-page="${Math.max(1, cur - 1)}" ${cur <= 1 ? 'disabled' : ''} style="padding:6px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:13px;font-weight:600;cursor:${cur <= 1 ? 'not-allowed' : 'pointer'};opacity:${cur <= 1 ? '0.5' : '1'};">« Trước</button>
                ${btnsHtml}
                <button type="button" data-dtv-page="${Math.min(totalPages, cur + 1)}" ${cur >= totalPages ? 'disabled' : ''} style="padding:6px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:13px;font-weight:600;cursor:${cur >= totalPages ? 'not-allowed' : 'pointer'};opacity:${cur >= totalPages ? '0.5' : '1'};">Sau »</button>
            </div>
        `;

        container.querySelectorAll('button[data-dtv-page]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.disabled) return;
                const p = parseInt(btn.getAttribute('data-dtv-page') || '1', 10);
                if (typeof onPageChange === 'function') onPageChange(p);
            });
        });
    }

    function getRealItems(container) {
        if (!container) return [];
        const children = Array.from(container.children);
        if (children.length === 1) {
            const first = children[0];
            if (first.tagName === 'TR' && first.querySelector('td[colspan]')) return [];
            if (first.tagName === 'P' || (first.tagName === 'DIV' && first.style.gridColumn && first.style.gridColumn.includes('-1'))) return [];
        }
        return children;
    }

    function ensurePagerEl(container, stateKey) {
        const host = container.closest('.table-responsive') || container;
        const next = host.nextElementSibling;
        if (next && next.classList && next.classList.contains('dtv-pager') && next.dataset.pagerFor === stateKey) {
            return next;
        }
        const pager = document.createElement('div');
        pager.className = 'dtv-pager';
        pager.dataset.pagerFor = stateKey;
        host.insertAdjacentElement('afterend', pager);
        return pager;
    }

    function paginateList({ container, pageSize = 5, maxButtons = 8, stateKey, resetPage = false }) {
        if (!container) return;
        const key = stateKey || container.id || 'default';
        if (resetPage || !pageState[key]) pageState[key] = 1;

        const items = getRealItems(container);
        const pagerEl = ensurePagerEl(container, key);
        const totalItems = items.length;

        if (!totalItems) {
            renderBar({ container: pagerEl, currentPage: 1, totalItems: 0, pageSize, maxButtons });
            return;
        }

        const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
        if (pageState[key] > totalPages) pageState[key] = totalPages;
        if (pageState[key] < 1) pageState[key] = 1;

        const cur = pageState[key];
        const startIdx = (cur - 1) * pageSize;
        const endIdx = startIdx + pageSize;

        items.forEach((el, idx) => {
            if (idx >= startIdx && idx < endIdx) {
                if (el.dataset.dtvOrigDisplay !== undefined) {
                    el.style.display = el.dataset.dtvOrigDisplay;
                } else {
                    el.style.display = '';
                }
            } else {
                if (el.dataset.dtvOrigDisplay === undefined) {
                    el.dataset.dtvOrigDisplay = el.style.display || '';
                }
                el.style.display = 'none';
            }
        });

        renderBar({
            container: pagerEl,
            currentPage: cur,
            totalItems,
            pageSize,
            maxButtons,
            onPageChange: (nextPage) => {
                pageState[key] = nextPage;
                paginateList({ container, pageSize, maxButtons, stateKey: key, resetPage: false });
            }
        });
    }

    return { getPageTokens, renderBar, paginateList };
})();
