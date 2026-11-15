// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Popup Ads & Email Marketing Modal Client Engine
   ========================================================================== */

(function initPopupAdsEngine() {
    const path = window.location.pathname.toLowerCase();
    if (path.includes('/admin/') || path.includes('/login.html') || path.includes('/register.html') || path.includes('/checkout.html')) {
        return;
    }

    const STORAGE_SUBSCRIBED_KEY = 'dtv_newsletter_subscribed';
    const STORAGE_EMAIL_KEY = 'dtv_newsletter_email';
    const SESSION_DISMISSED_KEY = 'dtv_newsletter_dismissed';

    function onReady(fn) {
        if (document.readyState !== 'loading') {
            fn();
        } else {
            document.addEventListener('DOMContentLoaded', fn);
        }
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function decodeJwtPayload(token) {
        try {
            if (!token || token === 'null' || token === 'undefined') return null;
            const parts = token.split('.');
            if (parts.length !== 3) return null;
            const base64Url = parts[1] || '';
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=');
            const jsonStr = decodeURIComponent(escape(atob(padded)));
            return JSON.parse(jsonStr);
        } catch {
            return null;
        }
    }

    function isUserLoggedIn() {
        if (typeof window.getAuthStatus === 'function') {
            return Boolean(window.getAuthStatus().isLoggedIn);
        }
        const token = localStorage.getItem('auth_token');
        const payload = decodeJwtPayload(token);
        if (!payload) return false;
        return !payload.exp || payload.exp * 1000 > Date.now();
    }

    function isNewsletterSubscribed() {
        return localStorage.getItem(STORAGE_SUBSCRIBED_KEY) === '1';
    }

    function shouldShowNewsletterGuestOffer() {
        return !isUserLoggedIn() && !isNewsletterSubscribed();
    }

    function getPrefilledIdentity() {
        let name = '';
        let email = localStorage.getItem(STORAGE_EMAIL_KEY) || '';
        const token = localStorage.getItem('auth_token');
        const payload = decodeJwtPayload(token);
        if (payload) {
            name = payload.fullname || payload.unique_name || payload.name || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] || '';
            email = payload.email || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] || email;
        }
        return { name, email };
    }

    function computeLeftStackBottom() {
        const debugDock = document.getElementById('dtvDebugDock');
        return debugDock ? '68px' : '20px';
    }

    function ensureLeftFloatingStack() {
        let stack = document.getElementById('dtv-left-floating-stack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'dtv-left-floating-stack';
            stack.style.cssText = `
                position: fixed;
                left: 20px;
                bottom: ${computeLeftStackBottom()};
                z-index: 99985;
                display: flex;
                flex-direction: column;
                align-items: flex-start;
                gap: 10px;
                pointer-events: none;
                max-width: calc(100vw - 40px);
                font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            `;
            document.body.appendChild(stack);
            setTimeout(() => {
                if (stack) stack.style.bottom = computeLeftStackBottom();
            }, 400);
        } else {
            stack.style.bottom = computeLeftStackBottom();
        }
        return stack;
    }

    function injectNewsletterPill() {
        if (!document.body || !shouldShowNewsletterGuestOffer()) {
            const existingPill = document.getElementById('dtv-newsletter-pill');
            if (existingPill) existingPill.remove();
            return;
        }
        if (document.getElementById('dtv-newsletter-pill')) return;
        const stack = ensureLeftFloatingStack();

        const pill = document.createElement('button');
        pill.id = 'dtv-newsletter-pill';
        pill.type = 'button';
        pill.title = 'Đăng ký Email nhận ưu đãi Du Thuyền 5 Sao';
        pill.style.cssText = `
            order: 2;
            pointer-events: auto;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 9px 15px;
            border: 1px solid rgba(255, 255, 255, 0.25);
            border-radius: 999px;
            background: linear-gradient(135deg, #0f766e 0%, #0284c7 100%);
            color: #ffffff;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 8px 20px rgba(15, 118, 110, 0.34);
            transition: transform 0.2s ease, filter 0.2s ease;
        `;
        pill.innerHTML = `
            <img src="/images/icons/envelope.png" alt="" style="width:15px; height:15px; object-fit:contain; filter:brightness(0) invert(1);">
            <span id="dtv-newsletter-pill-label">Nhận Ưu Đãi Email</span>
        `;
        pill.addEventListener('mouseenter', () => { pill.style.transform = 'translateY(-1px)'; });
        pill.addEventListener('mouseleave', () => { pill.style.transform = 'translateY(0)'; });
        pill.addEventListener('click', () => {
            openNewsletterModal('subscribe');
        });

        stack.appendChild(pill);
    }

    function syncNewsletterPillVisibility() {
        const existingPill = document.getElementById('dtv-newsletter-pill');
        if (!shouldShowNewsletterGuestOffer()) {
            if (existingPill) existingPill.remove();
            return;
        }
        if (!existingPill) {
            injectNewsletterPill();
        }
    }

    function scheduleNewsletterPromptIfNeeded() {
        if (!shouldShowNewsletterGuestOffer()) return;
        if (sessionStorage.getItem(SESSION_DISMISSED_KEY) === '1') return;
        if (document.getElementById('dutuyen-ad-overlay')) return;
        if (document.getElementById('dtv-newsletter-overlay')) return;
        openNewsletterModal('subscribe');
    }

    function openNewsletterModal(initialMode = 'subscribe', prefillEmail = '') {
        if (initialMode !== 'unsubscribe' && !shouldShowNewsletterGuestOffer()) return;
        if (document.getElementById('dtv-newsletter-overlay')) return;

        // Không chồng chéo 2 modal giữa màn hình
        if (document.getElementById('dutuyen-ad-overlay')) return;

        let mode = initialMode === 'unsubscribe' ? 'unsubscribe' : 'subscribe';
        const identity = getPrefilledIdentity();
        const startEmail = (prefillEmail && !prefillEmail.includes('*|')) ? prefillEmail : identity.email;

        const overlay = document.createElement('div');
        overlay.id = 'dtv-newsletter-overlay';
        overlay.style.cssText = `
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.62);
            backdrop-filter: blur(7px);
            -webkit-backdrop-filter: blur(7px);
            z-index: 999999;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 18px;
            animation: adFadeIn 0.25s ease-out;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        `;

        const card = document.createElement('div');
        card.style.cssText = `
            position: relative;
            width: 100%;
            max-width: 460px;
            background: #ffffff;
            border-radius: 20px;
            overflow: hidden;
            box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.4);
            animation: adPopIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        `;

        card.innerHTML = `
            <button id="btnCloseNewsletterModal" type="button" title="Đóng" style="
                position: absolute; top: 14px; right: 14px; width: 32px; height: 32px;
                padding: 0 !important; margin: 0 !important; line-height: 0; box-sizing: border-box;
                border-radius: 50%; border: 1px solid rgba(255,255,255,0.28);
                background: rgba(15, 23, 42, 0.35); cursor: pointer;
                display: flex; align-items: center; justify-content: center; z-index: 10;
            ">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>

            <div id="dtvNewsHeaderBanner" style="background: linear-gradient(135deg, #042f2e 0%, #0f766e 60%, #0284c7 100%); padding: 26px 24px 22px; color: #ffffff;">
                <div style="display: inline-flex; align-items: center; gap: 7px; background: rgba(255,255,255,0.16); padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; margin-bottom: 10px;">
                    <img id="dtvNewsBadgeIcon" src="/images/icons/special-offer.png" alt="" style="width: 14px; height: 14px; object-fit: contain; filter: brightness(0) invert(1);">
                    <span id="dtvNewsBadgeText">Bản Tin Ưu Đãi Du Thuyền Việt</span>
                </div>
                <h3 id="dtvNewsTitle" style="margin: 0 0 6px; font-size: 20px; font-weight: 700; line-height: 1.3; color: #ffffff;">
                    Nhận Ưu Đãi &amp; Hải Trình Du Thuyền 5 Sao
                </h3>
                <p id="dtvNewsSub" style="margin: 0; font-size: 13px; color: #ccfbf1; line-height: 1.5;">
                    Nhập Email / Gmail để nhận thông báo khuyến mãi đặc quyền, lịch tàu mới và cẩm nang Hạ Long từ Du Thuyền Việt.
                </p>
            </div>

            <div style="padding: 22px 24px 24px;">
                <div id="dtvNewsSubscribePane">
                    <div style="margin-bottom: 12px;">
                        <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 5px;">Họ và tên (tùy chọn)</label>
                        <input id="dtvNewsName" type="text" value="${escapeHtml(identity.name)}" placeholder="VD: Trần Phan Minh Thuận" style="width: 100%; padding: 10px 13px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; outline: none; box-sizing: border-box;">
                    </div>
                    <div style="margin-bottom: 14px;">
                        <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 5px;">Địa chỉ Email / Gmail *</label>
                        <input id="dtvNewsEmail" type="email" value="${escapeHtml(startEmail)}" placeholder="VD: thuaneknek@gmail.com" style="width: 100%; padding: 10px 13px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; outline: none; box-sizing: border-box;">
                    </div>
                    <button id="btnSubmitNewsletter" type="button" style="
                        width: 100%; padding: 12px 16px; border: none; border-radius: 10px;
                        background: linear-gradient(135deg, #0d9488 0%, #0284c7 100%);
                        color: #ffffff; font-size: 14px; font-weight: 700; cursor: pointer;
                        display: flex; align-items: center; justify-content: center; gap: 8px;
                        box-shadow: 0 6px 16px rgba(13, 148, 136, 0.28);
                    ">
                        <img src="/images/icons/envelope.png" alt="" style="width: 15px; height: 15px; object-fit: contain; filter: brightness(0) invert(1);">
                        <span>Đăng Ký Nhận Quảng Cáo &amp; Ưu Đãi</span>
                    </button>
                    <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <button id="btnSwitchToUnsubscribe" type="button" style="background: none; border: none; padding: 0; color: #64748b; font-size: 12px; text-decoration: underline; cursor: pointer; text-align: left;">
                            Không muốn nhận thông báo nữa? Hủy nhận tin
                        </button>
                        <button id="btnDismissNewsletterLater" type="button" style="background: none; border: none; padding: 0; color: #94a3b8; font-size: 12px; cursor: pointer;">
                            Để sau
                        </button>
                    </div>
                </div>

                <div id="dtvNewsUnsubscribePane" style="display: none;">
                    <div style="margin-bottom: 14px;">
                        <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 5px;">Địa chỉ Email / Gmail muốn hủy nhận tin *</label>
                        <input id="dtvNewsUnsubEmail" type="email" value="${escapeHtml(startEmail)}" placeholder="VD: ban@gmail.com" style="width: 100%; padding: 10px 13px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; outline: none; box-sizing: border-box;">
                    </div>
                    <button id="btnSubmitUnsubscribe" type="button" style="
                        width: 100%; padding: 12px 16px; border: none; border-radius: 10px;
                        background: #dc2626; color: #ffffff; font-size: 14px; font-weight: 700; cursor: pointer;
                        display: flex; align-items: center; justify-content: center; gap: 8px;
                        box-shadow: 0 6px 16px rgba(220, 38, 38, 0.25);
                    ">
                        <img src="/images/icons/notification-bell.png" alt="" style="width: 15px; height: 15px; object-fit: contain; filter: brightness(0) invert(1);">
                        <span>Xác Nhận Hủy Nhận Thông Báo</span>
                    </button>
                    <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                        <button id="btnSwitchToSubscribe" type="button" style="background: none; border: none; padding: 0; color: #0f766e; font-size: 12.5px; font-weight: 600; cursor: pointer;">
                            ← Quay lại đăng ký nhận ưu đãi
                        </button>
                        <button id="btnDismissNewsletterUnsub" type="button" style="background: none; border: none; padding: 0; color: #94a3b8; font-size: 12px; cursor: pointer;">
                            Đóng
                        </button>
                    </div>
                </div>

                <div id="dtvNewsFeedback" style="display: none; margin-top: 12px; padding: 10px 12px; border-radius: 10px; font-size: 12.5px; line-height: 1.45;"></div>
            </div>
        `;

        overlay.appendChild(card);
        document.body.appendChild(overlay);

        const subPane = document.getElementById('dtvNewsSubscribePane');
        const unsubPane = document.getElementById('dtvNewsUnsubscribePane');
        const headerBanner = document.getElementById('dtvNewsHeaderBanner');
        const badgeIcon = document.getElementById('dtvNewsBadgeIcon');
        const badgeText = document.getElementById('dtvNewsBadgeText');
        const titleEl = document.getElementById('dtvNewsTitle');
        const subEl = document.getElementById('dtvNewsSub');
        const feedbackEl = document.getElementById('dtvNewsFeedback');
        const nameInput = document.getElementById('dtvNewsName');
        const emailInput = document.getElementById('dtvNewsEmail');
        const unsubEmailInput = document.getElementById('dtvNewsUnsubEmail');

        function showFeedback(text, isError) {
            if (!feedbackEl) return;
            feedbackEl.style.display = 'flex';
            feedbackEl.style.alignItems = 'center';
            feedbackEl.style.gap = '8px';
            feedbackEl.style.background = isError ? '#fef2f2' : '#ecfdf5';
            feedbackEl.style.border = isError ? '1px solid #fecaca' : '1px solid #a7f3d0';
            feedbackEl.style.color = isError ? '#991b1b' : '#065f46';
            const iconPath = isError ? '/images/icons/warning.png' : '/images/icons/success.png';
            feedbackEl.innerHTML = `<img src="${iconPath}" alt="" style="width:16px;height:16px;object-fit:contain;flex-shrink:0;"><span>${escapeHtml(text)}</span>`;
        }

        function applyMode(nextMode) {
            mode = nextMode;
            if (feedbackEl) feedbackEl.style.display = 'none';
            if (mode === 'unsubscribe') {
                if (emailInput && emailInput.value.trim() && unsubEmailInput && !unsubEmailInput.value.trim()) {
                    unsubEmailInput.value = emailInput.value.trim();
                }
                subPane.style.display = 'none';
                unsubPane.style.display = 'block';
                headerBanner.style.background = 'linear-gradient(135deg, #334155 0%, #0f172a 100%)';
                badgeIcon.src = '/images/icons/notification-bell.png';
                badgeText.textContent = 'Cài Đặt Thông Báo Email';
                titleEl.textContent = 'Hủy Nhận Thông Báo Quảng Cáo';
                subEl.textContent = 'Nhập Email / Gmail của bạn để ngừng nhận email quảng cáo. Hệ thống sẽ đồng bộ trạng thái lên Du Thuyền Việt và Mailchimp.';
            } else {
                if (unsubEmailInput && unsubEmailInput.value.trim() && emailInput && !emailInput.value.trim()) {
                    emailInput.value = unsubEmailInput.value.trim();
                }
                unsubPane.style.display = 'none';
                subPane.style.display = 'block';
                headerBanner.style.background = 'linear-gradient(135deg, #042f2e 0%, #0f766e 60%, #0284c7 100%)';
                badgeIcon.src = '/images/icons/special-offer.png';
                badgeText.textContent = 'Bản Tin Ưu Đãi Du Thuyền Việt';
                titleEl.textContent = 'Nhận Ưu Đãi & Hải Trình Du Thuyền 5 Sao';
                subEl.textContent = 'Nhập Email / Gmail để nhận thông báo khuyến mãi đặc quyền, lịch tàu mới và cẩm nang Hạ Long từ Du Thuyền Việt.';
            }
        }

        function closeNewsletterModal() {
            sessionStorage.setItem(SESSION_DISMISSED_KEY, '1');
            overlay.style.animation = 'adFadeOut 0.2s ease forwards';
            setTimeout(() => overlay.remove(), 200);
        }

        applyMode(mode);

        document.getElementById('btnCloseNewsletterModal').addEventListener('click', closeNewsletterModal);
        document.getElementById('btnDismissNewsletterLater').addEventListener('click', closeNewsletterModal);
        document.getElementById('btnDismissNewsletterUnsub').addEventListener('click', closeNewsletterModal);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closeNewsletterModal();
        });

        document.getElementById('btnSwitchToUnsubscribe').addEventListener('click', () => applyMode('unsubscribe'));
        document.getElementById('btnSwitchToSubscribe').addEventListener('click', () => applyMode('subscribe'));

        const btnSubscribe = document.getElementById('btnSubmitNewsletter');
        btnSubscribe.addEventListener('click', async () => {
            const email = (emailInput.value || '').trim();
            const fullName = (nameInput.value || '').trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showFeedback('Vui lòng nhập địa chỉ Email / Gmail hợp lệ.', true);
                emailInput.focus();
                return;
            }
            btnSubscribe.disabled = true;
            try {
                const res = await fetch('/api/Marketing/Subscribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, fullName: fullName || null })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    localStorage.setItem(STORAGE_SUBSCRIBED_KEY, '1');
                    localStorage.setItem(STORAGE_EMAIL_KEY, email.toLowerCase());
                    sessionStorage.setItem(SESSION_DISMISSED_KEY, '1');
                    syncNewsletterPillVisibility();
                    showFeedback(data.message || 'Đăng ký nhận email quảng cáo & ưu đãi thành công!', false);
                    setTimeout(closeNewsletterModal, 1500);
                } else {
                    showFeedback(data.message || 'Không thể đăng ký lúc này. Vui lòng thử lại.', true);
                }
            } catch {
                showFeedback('Lỗi kết nối máy chủ. Vui lòng thử lại sau.', true);
            } finally {
                btnSubscribe.disabled = false;
            }
        });

        const btnUnsub = document.getElementById('btnSubmitUnsubscribe');
        btnUnsub.addEventListener('click', async () => {
            const email = (unsubEmailInput.value || '').trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showFeedback('Vui lòng nhập đúng địa chỉ Email / Gmail cần hủy.', true);
                unsubEmailInput.focus();
                return;
            }
            btnUnsub.disabled = true;
            try {
                const res = await fetch('/api/Marketing/Unsubscribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    localStorage.removeItem(STORAGE_SUBSCRIBED_KEY);
                    localStorage.setItem(STORAGE_EMAIL_KEY, email.toLowerCase());
                    sessionStorage.setItem(SESSION_DISMISSED_KEY, '1');
                    syncNewsletterPillVisibility();
                    showFeedback(data.message || 'Đã hủy nhận thông báo quảng cáo và đồng bộ hệ thống.', false);
                    setTimeout(closeNewsletterModal, 1700);
                } else {
                    showFeedback(data.message || 'Không thể hủy nhận thông báo lúc này.', true);
                }
            } catch {
                showFeedback('Lỗi kết nối máy chủ. Vui lòng thử lại sau.', true);
            } finally {
                btnUnsub.disabled = false;
            }
        });
    }

    function renderPopupAd(ad) {
        if (document.getElementById('dutuyen-ad-overlay') || document.getElementById('dutuyen-ad-floating') || document.getElementById('dutuyen-ad-topbanner')) {
            return;
        }

        let position = (ad.position || 'center').toLowerCase();
        if (position === 'top-banner') position = 'bottom-right';
        const font = ad.fontFamily || "'Inter', sans-serif";
        const titleColor = ad.titleColor || '#0f172a';
        const bg = ad.backgroundColor || '#ffffff';
        const isDark = bg.includes('#042f2e') || bg.includes('#0f172a');
        const bodyColor = isDark ? '#cbd5e1' : '#475569';
        const linkUrl = ad.linkUrl || '/search.html';
        const linkText = ad.linkText || 'Khám Phá Ngay';

        if (position === 'center') {
            const overlay = document.createElement('div');
            overlay.id = 'dutuyen-ad-overlay';
            overlay.style.cssText = `
                position: fixed;
                top: 0; left: 0; width: 100vw; height: 100vh;
                background: rgba(15, 23, 42, 0.65);
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
                z-index: 999999;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 20px;
                animation: adFadeIn 0.3s ease-out;
            `;

            const card = document.createElement('div');
            card.style.cssText = `
                position: relative;
                width: 100%;
                max-width: 520px;
                background: ${bg};
                border-radius: 20px;
                box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(255, 255, 255, 0.15);
                overflow: hidden;
                font-family: ${font};
                color: ${bodyColor};
                animation: adPopIn 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275);
            `;

            card.innerHTML = `
                <button id="btnCloseAdModal" type="button" style="
                    position: absolute; top: 14px; right: 14px; width: 36px; height: 36px;
                    padding: 0 !important; margin: 0 !important; line-height: 0; box-sizing: border-box;
                    border-radius: 50%; border: 1px solid rgba(0,0,0,0.1);
                    background: #ffffff; color: #475569;
                    display: flex; align-items: center; justify-content: center;
                    cursor: pointer; z-index: 10; box-shadow: 0 4px 12px rgba(0,0,0,0.15);
                " title="Đóng quảng cáo">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>

                ${ad.imageUrl ? `
                    <div style="width: 100%; max-height: 240px; overflow: hidden; background: #0f172a;">
                        <img src="${escapeHtml(ad.imageUrl)}" alt="Banner" style="width: 100%; height: 100%; object-fit: cover; display: block;">
                    </div>
                ` : ''}

                <div style="padding: 28px;">
                    <div style="display: inline-block; background: #0d9488; color: #ffffff; padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px;">
                        Ưu Đãi Đặc Quyền
                    </div>
                    <h3 style="margin: 0 0 10px; font-size: 22px; font-weight: 700; color: ${titleColor}; line-height: 1.35;">
                        ${escapeHtml(ad.title)}
                    </h3>
                    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: ${bodyColor};">
                        ${escapeHtml(ad.description || '')}
                    </p>

                    ${ad.promoCode ? `
                        <div style="background: rgba(13,148,136,0.1); border: 1.5px dashed #0d9488; border-radius: 10px; padding: 10px 16px; margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
                            <div>
                                <span style="font-size: 12px; color: #0f766e; font-weight: 600; display: block;">MÃ VOUCHER DÀNH CHO BẠN</span>
                                <strong style="font-family: monospace; font-size: 18px; color: #0d9488; letter-spacing: 1.5px;">${escapeHtml(ad.promoCode)}</strong>
                            </div>
                            <button id="btnCopyVoucher" type="button" style="background: #ffffff; border: 1px solid #14b8a6; color: #0d9488; padding: 6px 14px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
                                <img src="/images/icons/clipboard.png" class="app-icon-sm" alt=""> Sao chép mã
                            </button>
                        </div>
                    ` : ''}

                    <div style="display: flex; gap: 12px; justify-content: flex-end; align-items: center;">
                        <button id="btnDismissAd" type="button" style="background: transparent; border: none; color: #64748b; font-size: 14px; font-weight: 500; cursor: pointer; padding: 10px 16px;">
                            Bỏ qua
                        </button>
                        <a href="${escapeHtml(linkUrl)}" id="btnGoToAd" style="
                            background: linear-gradient(135deg, #0d9488 0%, #0284c7 100%);
                            color: #ffffff; text-decoration: none; padding: 11px 24px; border-radius: 10px;
                            font-weight: 600; font-size: 14px; display: inline-flex; align-items: center; gap: 8px;
                            box-shadow: 0 4px 14px rgba(13, 148, 136, 0.35);
                        ">
                            <img src="/images/icons/cruise-yacht.png" class="app-icon-sm" alt="" style="filter: brightness(0) invert(1);">
                            ${escapeHtml(linkText)}
                        </a>
                    </div>
                </div>
            `;

            overlay.appendChild(card);
            document.body.appendChild(overlay);

            const closeAd = () => {
                sessionStorage.setItem('dismissed_ad_' + ad.id, '1');
                overlay.style.animation = 'adFadeOut 0.25s ease forwards';
                setTimeout(() => {
                    overlay.remove();
                    setTimeout(scheduleNewsletterPromptIfNeeded, 500);
                }, 240);
            };

            document.getElementById('btnCloseAdModal').addEventListener('click', closeAd);
            document.getElementById('btnDismissAd').addEventListener('click', closeAd);
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) closeAd();
            });

            const btnCopy = document.getElementById('btnCopyVoucher');
            if (btnCopy) {
                btnCopy.addEventListener('click', () => {
                    navigator.clipboard.writeText(ad.promoCode).then(() => {
                        btnCopy.innerHTML = '<img src="/images/icons/check.png" class="app-icon-sm" alt=""> Đã chép!';
                        btnCopy.style.background = '#dcfce7';
                        btnCopy.style.color = '#15803d';
                        btnCopy.style.borderColor = '#86efac';
                    });
                });
            }
        } else {
            // Chuyển popup quảng cáo nổi sang góc dưới bên trái để không bao giờ đè lên cụm Tawk.to + Zalo + Lời chào bên phải
            const stack = ensureLeftFloatingStack();
            const floatBox = document.createElement('div');
            floatBox.id = 'dutuyen-ad-floating';
            floatBox.style.cssText = `
                order: 1;
                pointer-events: auto;
                position: relative;
                width: 320px;
                max-width: calc(100vw - 40px);
                background: ${bg};
                border-radius: 16px;
                box-shadow: 0 16px 36px rgba(0, 0, 0, 0.18), 0 0 0 1px rgba(0, 0, 0, 0.06);
                overflow: hidden;
                font-family: ${font};
                color: ${bodyColor};
                animation: adSlideUp 0.35s ease-out;
            `;

            floatBox.innerHTML = `
                <button id="btnCloseAdFloat" type="button" style="
                    position: absolute; top: 10px; right: 10px; width: 28px; height: 28px;
                    padding: 0 !important; margin: 0 !important; line-height: 0; box-sizing: border-box;
                    border-radius: 50%; border: none; background: rgba(15,23,42,0.68);
                    display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 10;
                " title="Đóng">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>

                ${ad.imageUrl ? `<img src="${escapeHtml(ad.imageUrl)}" style="width: 100%; max-height: 132px; object-fit: cover; display: block;" alt="Banner">` : ''}

                <div style="padding: 15px;">
                    <h4 style="margin: 0 0 6px; font-size: 15.5px; font-weight: 700; color: ${titleColor};">${escapeHtml(ad.title)}</h4>
                    <p style="margin: 0 0 12px; font-size: 12.8px; line-height: 1.45;">${escapeHtml(ad.description || '')}</p>
                    ${ad.promoCode ? `
                        <div style="font-size: 12px; margin-bottom: 12px; color: #0d9488; font-weight: 600;">
                            Mã: <span style="background: #f0fdfa; border: 1px dashed #0d9488; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${escapeHtml(ad.promoCode)}</span>
                        </div>
                    ` : ''}
                    <div style="display: flex; justify-content: flex-end;">
                        <a href="${escapeHtml(linkUrl)}" style="background: #0d9488; color: white; text-decoration: none; padding: 8px 15px; border-radius: 8px; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px;">
                            ${escapeHtml(linkText)}
                        </a>
                    </div>
                </div>
            `;

            stack.appendChild(floatBox);

            document.getElementById('btnCloseAdFloat').addEventListener('click', () => {
                sessionStorage.setItem('dismissed_ad_' + ad.id, '1');
                floatBox.remove();
            });
        }
    }

    onReady(async () => {
        syncNewsletterPillVisibility();

        const params = new URLSearchParams(window.location.search);
        const unsubParam = params.get('unsubscribe');
        const wantsUnsub = unsubParam !== null || window.location.hash.toLowerCase() === '#unsubscribe';

        if (wantsUnsub) {
            const cleanUnsubEmail = (unsubParam && !unsubParam.includes('*|')) ? unsubParam.trim() : '';
            setTimeout(() => openNewsletterModal('unsubscribe', cleanUnsubEmail), 350);
            return;
        }

        let showedCenterAd = false;
        try {
            let usedPromoCodes = [];
            try {
                const storedUsed = localStorage.getItem('used_promotions');
                if (storedUsed) usedPromoCodes = JSON.parse(storedUsed);
            } catch {}

            const token = localStorage.getItem('auth_token');
            if (token && token !== 'null') {
                try {
                    const resBookings = await fetch('/api/Bookings/MyBookings', {
                        headers: { 'Authorization': 'Bearer ' + token }
                    });
                    if (resBookings.ok) {
                        const myBookings = await resBookings.json();
                        myBookings.forEach(b => {
                            if (b.status !== 'Cancelled' && b.promotionCode) {
                                usedPromoCodes.push(b.promotionCode.toUpperCase());
                            }
                        });
                        localStorage.setItem('used_promotions', JSON.stringify([...new Set(usedPromoCodes)]));
                    }
                } catch {}
            }

            const res = await fetch('/api/PopupAds/Active');
            if (res.ok) {
                const activeAds = await res.json();
                if (Array.isArray(activeAds) && activeAds.length > 0) {
                    const eligibleAds = activeAds.filter(ad => {
                        if (sessionStorage.getItem('dismissed_ad_' + ad.id)) return false;
                        if (ad.promoCode && ad.promoCode.trim() !== '') {
                            const codeUpper = ad.promoCode.trim().toUpperCase();
                            if (usedPromoCodes.includes(codeUpper)) return false;
                        }
                        return true;
                    });

                    if (eligibleAds.length > 0) {
                        const chosen = eligibleAds[0];
                        const pos = (chosen.position || 'center').toLowerCase();
                        if (pos === 'center') showedCenterAd = true;
                        setTimeout(() => {
                            renderPopupAd(chosen);
                        }, 800);
                    }
                }
            }
        } catch (e) {
            console.warn('Popup Ads engine notice:', e);
        }

        if (!showedCenterAd) {
            setTimeout(scheduleNewsletterPromptIfNeeded, 1200);
        }
    });

    window.DTVNewsletterPopup = {
        open: openNewsletterModal,
        refreshVisibility: syncNewsletterPillVisibility
    };

    const styleEl = document.createElement('style');
    styleEl.innerHTML = `
        @keyframes adFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes adFadeOut { from { opacity: 1; } to { opacity: 0; } }
        @keyframes adPopIn {
            0% { opacity: 0; transform: scale(0.9) translateY(20px); }
            100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes adSlideUp {
            from { opacity: 0; transform: translateY(30px); }
            to { opacity: 1; transform: translateY(0); }
        }
    `;
    document.head.appendChild(styleEl);
})();
