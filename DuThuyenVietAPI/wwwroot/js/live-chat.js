// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Customer Floating Live Chat Widget (Upgraded Professional)
   ========================================================================== */

(function initCustomerLiveChat() {
    // Only on customer-facing pages (skip admin area)
    if (window.location.pathname.toLowerCase().includes('/admin/')) return;

    // Tạm thời tắt Live Chat nội bộ để dùng trực tiếp widget & box chat gốc của Tawk.to
    const USE_NATIVE_TAWKTO_ONLY = true;
    const MESSENGER_URL = window.DTV_MESSENGER_URL || 'https://m.me/duthuyenviethalong';
    const HOTLINE_TEL = 'tel:0363606327';

    function decodeJwtPayload(token) {
        try {
            if (!token || token === 'null') return null;
            const base64Url = token.split('.')[1] || '';
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=');
            const jsonStr = decodeURIComponent(escape(atob(padded)));
            return JSON.parse(jsonStr);
        } catch {
            return null;
        }
    }

    function setupChatBridge() {
        if (window.DTVChatBridge) return window.DTVChatBridge;

        const GUEST_STORAGE_KEY = 'dutuyen_guest_lead';
        const SESSION_STORAGE_KEY = 'dutuyen_chat_session_id';

        function getOrCreateSessionId() {
            let sid = localStorage.getItem(SESSION_STORAGE_KEY);
            if (!sid) {
                sid = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
                localStorage.setItem(SESSION_STORAGE_KEY, sid);
            }
            return sid;
        }

        const state = {
            identity: {
                isLoggedIn: false,
                isVerified: false,
                name: '',
                email: '',
                phone: '',
                avatar: ''
            },
            sessionId: getOrCreateSessionId(),
            conversationId: 0,
            status: 'Open',
            assignedStaff: {
                id: null,
                name: '',
                role: 'Chuyên viên hỗ trợ',
                avatar: '/images/icons/staff.png',
                hasReplied: false
            },
            messages: [],
            isLoading: false,
            isSending: false,
            error: '',
            needsIdentitySignal: 0
        };

        const listeners = new Set();
        let pollTimer = null;
        let isPolling = false;
        let ensurePromise = null;

        function getSnapshot() {
            return {
                identity: { ...state.identity },
                sessionId: state.sessionId,
                conversationId: state.conversationId,
                status: state.status,
                assignedStaff: { ...state.assignedStaff },
                messages: state.messages.map(m => ({ ...m })),
                isLoading: state.isLoading,
                isSending: state.isSending,
                error: state.error,
                needsIdentitySignal: state.needsIdentitySignal
            };
        }

        function notify() {
            const snap = getSnapshot();
            listeners.forEach(fn => {
                try { fn(snap); } catch (e) { console.warn('ChatBridge listener error:', e); }
            });
        }

        function syncTawkAttributes() {
            try {
                if (window.Tawk_API && typeof window.Tawk_API.setAttributes === 'function' && state.identity.isVerified) {
                    window.Tawk_API.setAttributes({
                        name: state.identity.name || 'Khách hàng',
                        email: state.identity.email || ''
                    }, function () {});
                }
            } catch {}
        }

        function mergeMessages(serverMessages) {
            if (!Array.isArray(serverMessages)) return;
            state.messages = serverMessages.map(m => ({
                messageId: m.messageId,
                senderType: m.senderType,
                senderName: m.senderName || (m.senderType === 'Staff' ? 'Chuyên viên hỗ trợ' : state.identity.name),
                messageText: m.messageText,
                sentAt: m.sentAt,
                isRead: !!m.isRead,
                senderAvatar: m.senderAvatar || (m.senderType === 'Staff' ? state.assignedStaff.avatar : null),
                senderRole: m.senderRole || (m.senderType === 'Staff' ? state.assignedStaff.role : null)
            }));
        }

        function applyStaffMetadata(data) {
            if (!data) return;
            const hasStaff = !!(data.assignedStaffName && String(data.assignedStaffName).trim());
            state.assignedStaff = {
                id: data.assignedStaffId || null,
                name: hasStaff ? String(data.assignedStaffName).trim() : '',
                role: data.assignedStaffRole || 'Chuyên viên tư vấn',
                avatar: data.assignedStaffAvatar || '/images/icons/staff.png',
                hasReplied: hasStaff
            };
        }

        function startPolling() {
            if (pollTimer || !state.conversationId) return;
            pollTimer = setInterval(() => {
                pollMessages();
            }, 2500);
        }

        async function pollMessages() {
            if (!state.conversationId || isPolling) return;
            isPolling = true;
            try {
                const res = await fetch(`/api/Chat/Messages/${state.conversationId}`);
                if (res.status === 404) {
                    state.conversationId = 0;
                    state.messages = [];
                    notify();
                    return;
                }
                if (!res.ok) return;
                const data = await res.json();
                const prevLen = state.messages.length;
                const prevLastId = prevLen > 0 ? state.messages[prevLen - 1].messageId : 0;
                const prevStaff = state.assignedStaff.name;

                state.status = data.status || state.status;
                applyStaffMetadata(data);
                mergeMessages(data.messages);

                const nextLen = state.messages.length;
                const nextLastId = nextLen > 0 ? state.messages[nextLen - 1].messageId : 0;
                if (prevLen !== nextLen || prevLastId !== nextLastId || prevStaff !== state.assignedStaff.name) {
                    notify();
                }
            } catch (e) {
                console.warn('Chat poll error:', e);
            } finally {
                isPolling = false;
            }
        }

        async function ensureConversation() {
            if (!state.identity.isVerified) return 0;
            if (ensurePromise) return ensurePromise;

            ensurePromise = (async () => {
                state.isLoading = true;
                notify();
                try {
                    const token = localStorage.getItem('auth_token');
                    const headers = { 'Content-Type': 'application/json' };
                    if (token && token !== 'null') {
                        headers['Authorization'] = 'Bearer ' + token;
                    }
                    const res = await fetch('/api/Chat/StartOrGet', {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({
                            sessionId: state.sessionId,
                            customerName: state.identity.name || 'Khách hàng',
                            customerEmail: state.identity.email || null
                        })
                    });
                    if (!res.ok) return 0;
                    const data = await res.json();
                    state.conversationId = data.conversationId || 0;
                    state.status = data.status || 'Open';
                    applyStaffMetadata(data);
                    mergeMessages(data.messages);
                    startPolling();
                    return state.conversationId;
                } catch (e) {
                    console.warn('StartOrGet error:', e);
                    return 0;
                } finally {
                    state.isLoading = false;
                    ensurePromise = null;
                    notify();
                }
            })();

            return ensurePromise;
        }

        async function refreshIdentity() {
            const token = localStorage.getItem('auth_token');
            if (token && token !== 'null') {
                const payload = decodeJwtPayload(token);
                const claimName = (payload && (payload.fullname || payload.unique_name || payload.name || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'])) || 'Khách hàng';
                const claimEmail = (payload && (payload.email || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'])) || '';

                state.identity = {
                    isLoggedIn: true,
                    isVerified: true,
                    name: claimName,
                    email: claimEmail,
                    phone: '',
                    avatar: ''
                };
                state.error = '';
                syncTawkAttributes();
                notify();

                try {
                    const res = await fetch('/api/Account/profile', {
                        headers: { 'Authorization': 'Bearer ' + token }
                    });
                    if (res.ok) {
                        const profile = await res.json();
                        state.identity.name = profile.fullName || profile.userName || claimName;
                        state.identity.email = profile.email || claimEmail;
                        state.identity.phone = profile.phoneNumber || '';
                        state.identity.avatar = profile.avatarUrl || '';
                        syncTawkAttributes();
                    }
                } catch {}

                await ensureConversation();
                return state.identity;
            }

            let guest = null;
            try {
                const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
                if (raw) guest = JSON.parse(raw);
            } catch {}

            if (guest && guest.name && guest.email) {
                state.identity = {
                    isLoggedIn: false,
                    isVerified: true,
                    name: String(guest.name).trim(),
                    email: String(guest.email).trim(),
                    phone: '',
                    avatar: ''
                };
                state.error = '';
                syncTawkAttributes();
                notify();
                await ensureConversation();
            } else {
                state.identity = {
                    isLoggedIn: false,
                    isVerified: false,
                    name: (guest && guest.name) || '',
                    email: (guest && guest.email) || '',
                    phone: '',
                    avatar: ''
                };
                notify();
            }
            return state.identity;
        }

        async function submitGuestInfo(name, email) {
            const cleanName = (name || '').trim();
            const cleanEmail = (email || '').trim();
            if (cleanName.length < 2) {
                state.error = 'Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 ký tự).';
                notify();
                return { ok: false, error: state.error };
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                state.error = 'Vui lòng nhập địa chỉ Email hợp lệ để nhận tư vấn.';
                notify();
                return { ok: false, error: state.error };
            }

            sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify({
                name: cleanName,
                email: cleanEmail,
                timestamp: Date.now()
            }));

            state.identity = {
                isLoggedIn: false,
                isVerified: true,
                name: cleanName,
                email: cleanEmail,
                phone: '',
                avatar: ''
            };
            state.error = '';
            syncTawkAttributes();
            notify();
            await ensureConversation();
            return { ok: true };
        }

        function resetGuestInfo() {
            if (state.identity.isLoggedIn) return;
            sessionStorage.removeItem(GUEST_STORAGE_KEY);
            state.identity = {
                isLoggedIn: false,
                isVerified: false,
                name: state.identity.name || '',
                email: state.identity.email || '',
                phone: '',
                avatar: ''
            };
            state.error = '';
            notify();
        }

        async function sendCustomerMessage(text) {
            const cleanText = (text || '').trim();
            if (!cleanText) return { ok: false };

            if (!state.identity.isVerified) {
                state.needsIdentitySignal++;
                state.error = 'Vui lòng nhập họ tên và email trước khi gửi tin nhắn.';
                notify();
                return { ok: false, needsIdentity: true };
            }

            if (!state.conversationId) {
                await ensureConversation();
            }
            if (!state.conversationId) {
                state.error = 'Không thể kết nối máy chủ trò chuyện. Vui lòng thử lại.';
                notify();
                return { ok: false };
            }

            state.isSending = true;
            state.error = '';
            const tempId = 'temp_' + Date.now();
            state.messages.push({
                messageId: tempId,
                senderType: 'Customer',
                senderName: state.identity.name || 'Quý khách',
                messageText: cleanText,
                sentAt: new Date().toISOString(),
                isRead: false
            });
            notify();

            try {
                const token = localStorage.getItem('auth_token');
                const headers = { 'Content-Type': 'application/json' };
                if (token && token !== 'null') {
                    headers['Authorization'] = 'Bearer ' + token;
                }
                const res = await fetch('/api/Chat/SendMessage', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        conversationId: state.conversationId,
                        senderType: 'Customer',
                        senderName: state.identity.name || 'Khách hàng',
                        messageText: cleanText
                    })
                });
                if (!res.ok) {
                    state.messages = state.messages.filter(m => m.messageId !== tempId);
                    state.error = 'Gửi tin nhắn thất bại. Vui lòng thử lại.';
                    return { ok: false };
                }
                await pollMessages();
                return { ok: true };
            } catch {
                state.messages = state.messages.filter(m => m.messageId !== tempId);
                state.error = 'Lỗi kết nối khi gửi tin nhắn.';
                return { ok: false };
            } finally {
                state.isSending = false;
                notify();
            }
        }

        const seenTawkMsgIds = new Set();

        async function receiveTawkAgentMessage(payload) {
            const cleanText = (payload && payload.messageText ? String(payload.messageText) : '').trim();
            if (!cleanText) return { ok: false };

            const msgKey = payload && payload.messageId
                ? 'id:' + String(payload.messageId)
                : 'txt:' + cleanText + ':' + Math.floor(Date.now() / 5000);
            if (seenTawkMsgIds.has(msgKey)) {
                return { ok: true, skipped: true };
            }
            seenTawkMsgIds.add(msgKey);

            if (!state.conversationId) {
                await ensureConversation();
            }
            if (!state.conversationId) {
                seenTawkMsgIds.delete(msgKey);
                return { ok: false };
            }

            try {
                const res = await fetch('/api/Chat/SendMessage', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        conversationId: state.conversationId,
                        senderType: 'TawkAgent',
                        senderName: payload && payload.senderName ? String(payload.senderName).trim() : 'Chuyên viên tư vấn',
                        messageText: cleanText
                    })
                });
                if (!res.ok) {
                    seenTawkMsgIds.delete(msgKey);
                    return { ok: false };
                }
                await pollMessages();
                return { ok: true };
            } catch {
                seenTawkMsgIds.delete(msgKey);
                return { ok: false };
            }
        }

        function emitNeedsIdentity() {
            state.needsIdentitySignal++;
            state.error = 'Vui lòng nhập họ và tên và Email trước khi gửi tin nhắn.';
            notify();
        }

        window.addEventListener('storage', (e) => {
            if (e.key === 'auth_token') {
                state.conversationId = 0;
                state.messages = [];
                refreshIdentity();
            }
        });

        refreshIdentity();

        window.DTVChatBridge = {
            getState: getSnapshot,
            subscribe(fn) {
                if (typeof fn !== 'function') return () => {};
                listeners.add(fn);
                try { fn(getSnapshot()); } catch {}
                return () => listeners.delete(fn);
            },
            refreshIdentity,
            ensureConversation,
            submitGuestInfo,
            resetGuestInfo,
            sendCustomerMessage,
            receiveTawkAgentMessage,
            pollMessages,
            emitNeedsIdentity,
            syncTawkAttributes
        };
        return window.DTVChatBridge;
    }

    function initNativeTawkTo() {
        const bridge = setupChatBridge();
        if (!document.querySelector('script[type="importmap"]')) {
            const importMap = document.createElement('script');
            importMap.type = 'importmap';
            importMap.textContent = JSON.stringify({
                imports: {
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-agent-card-BpxVfhQF.js": "/vendor/tawk/c01.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-agents-9BcitMjf.js": "/vendor/tawk/c02.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-AgentsList-IMaGYejJ.js": "/vendor/tawk/c03.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base.vue_vue_type_script_setup_true_lang-B3d053XT.js": "/vendor/tawk/c04.js?v=3",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-BNzRF8B4.js": "/vendor/tawk/c05.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-BaseBody-CDUr7a8V.js": "/vendor/tawk/c06.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-C_61krK_.js": "/vendor/tawk/c07.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-CM-qWo0n.js": "/vendor/tawk/c08.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-Cs2ZyPl7.js": "/vendor/tawk/c09.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-DdYl6ot5.js": "/vendor/tawk/c10.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-DfYH9yHF.js": "/vendor/tawk/c11.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-base-hMIhA-MG.js": "/vendor/tawk/c12.js?v=3",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-BrandingWidget-B2Df8pOj.js": "/vendor/tawk/c13.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-browser-ponyfill-DxWGZJwh.js": "/vendor/tawk/c14.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-BubbleWidget-SWFLECQ0.js": "/vendor/tawk/c15.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-CallWidget-BtKLM8aU.js": "/vendor/tawk/c16.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-ChangeNameForm-B3VvBgpJ.js": "/vendor/tawk/c17.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-chat-B4-xgB0W.js": "/vendor/tawk/c18.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-code-block-_btAGIMJ.js": "/vendor/tawk/c19.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-ConsentForm-DxFkgfS6.js": "/vendor/tawk/c20.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-EmailTranscriptForm-BvDZq76K.js": "/vendor/tawk/c21.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-FormCard-BN3iQCE4.js": "/vendor/tawk/c22.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-iframe-styles-CXt6ZRSO.js": "/vendor/tawk/c23.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-KnowledgeBaseSearch-Bj715Fce.js": "/vendor/tawk/c24.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-loader.vue_vue_type_script_setup_true_lang-CZ2peLIt.js": "/vendor/tawk/c25.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-MaxWidgetEndChat-DJT0nCII.js": "/vendor/tawk/c26.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-MaxWidget-IJDYXCoL.js": "/vendor/tawk/c27.js?v=10",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-MaxWidgetInactiveOverlay-BWjzkUBG.js": "/vendor/tawk/c28.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-message-format-DKJXm_pH.js": "/vendor/tawk/c29.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-MessagePreview-DO-XLFMx.js": "/vendor/tawk/c30.js?v=2",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-messenger-components.es-CPwW-3VV.js": "/vendor/tawk/c31.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-MinWidget-9V8ZkuBw.js": "/vendor/tawk/c32.js?v=2",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-OfflineSubmitted-BeivyeA_.js": "/vendor/tawk/c33.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-RestartChatForm-B0V2Fpj3.js": "/vendor/tawk/c34.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-table-block-DaF0YDE4.js": "/vendor/tawk/c35.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-use-avatar-link-DFcJ9pjP.js": "/vendor/tawk/c36.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-use-form-store-Bv8RXUSW.js": "/vendor/tawk/c37.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-use-video-B3O3c_3r.js": "/vendor/tawk/c38.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-use-web-call-refresh-D4Tjck-W.js": "/vendor/tawk/c39.js",
                    "https://embed.tawk.to/_s/v4/app/6af164091d5/js/twk-UsTwoPartyForm-Dof6txH_.js": "/vendor/tawk/c40.js"
                }
            });
            document.head.prepend(importMap);
        }
        if (!document.querySelector('script[src*="embed.tawk.to"]')) {
            window.Tawk_API = window.Tawk_API || {};
            window.Tawk_LoadStart = new Date();

            const prevOnLoad = window.Tawk_API.onLoad;
            window.Tawk_API.onLoad = function () {
                if (typeof prevOnLoad === 'function') prevOnLoad();
                bridge.syncTawkAttributes();
            };

            const s1 = document.createElement('script');
            const s0 = document.getElementsByTagName('script')[0];
            s1.async = true;
            s1.src = 'https://embed.tawk.to/6af6d600cde1f83c49d1a2b2/1k7a37tg2';
            s1.charset = 'UTF-8';
            s1.setAttribute('crossorigin', '*');
            if (s0 && s0.parentNode) {
                s0.parentNode.insertBefore(s1, s0);
            } else {
                document.head.appendChild(s1);
            }
        }

        function injectZaloAndGreetingDock() {
            if (!document.body || document.getElementById('dtv-zalo-tawk-dock')) return;

            if (!document.getElementById('dtv-hide-tawk-preview-style')) {
                const hideStyle = document.createElement('style');
                hideStyle.id = 'dtv-hide-tawk-preview-style';
                hideStyle.textContent = 'iframe[title*="message preview" i], iframe[src*="message-preview" i] { display: none !important; visibility: hidden !important; pointer-events: none !important; }';
                document.head.appendChild(hideStyle);
            }

            const dock = document.createElement('div');
            dock.id = 'dtv-zalo-tawk-dock';
            dock.style.cssText = 'position: fixed; bottom: 92px; right: 20px; z-index: 999990; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; pointer-events: none; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;';

            const dismissed = sessionStorage.getItem('dtv_greeting_dismissed') === '1';
            if (!dismissed) {
                const bubble = document.createElement('div');
                bubble.id = 'dtv-greeting-bubble';
                bubble.style.cssText = 'pointer-events: auto; max-width: 265px; background: #ffffff; color: #0f172a; border: 1px solid #ccfbf1; border-radius: 16px; padding: 11px 30px 11px 13px; font-size: 12.5px; line-height: 1.45; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16); position: relative; cursor: pointer;';
                bubble.innerHTML = '<div style="font-weight:700; color:#0f766e; margin-bottom:3px; display:flex; align-items:center; gap:6px;"><img src="/images/icons/review-chat.png" alt="" style="width:15px; height:15px; object-fit:contain;"><span>Xin chào Quý khách!</span></div><div style="color:#334155;">Cần tư vấn Du thuyền &amp; Khách sạn Hạ Long 24/7, bấm để chat ngay nhé!</div>';

                const closeBtn = document.createElement('button');
                closeBtn.id = 'dtv-greeting-close';
                closeBtn.type = 'button';
                closeBtn.title = 'Đóng lời chào';
                closeBtn.style.cssText = 'position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; padding: 0 !important; margin: 0 !important; line-height: 0; box-sizing: border-box; border: 1px solid #e2e8f0; background: #f8fafc; color: #64748b; cursor: pointer; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(15,23,42,0.08); transition: all 0.2s;';
                closeBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

                closeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    bubble.remove();
                    sessionStorage.setItem('dtv_greeting_dismissed', '1');
                });

                bubble.appendChild(closeBtn);

                bubble.addEventListener('click', () => {
                    if (window.Tawk_API && typeof window.Tawk_API.maximize === 'function') {
                        window.Tawk_API.maximize();
                    }
                });

                dock.appendChild(bubble);
            }

            const messengerBtn = document.createElement('a');
            messengerBtn.id = 'dtv-messenger-btn';
            messengerBtn.href = MESSENGER_URL;
            messengerBtn.target = '_blank';
            messengerBtn.rel = 'noopener noreferrer';
            messengerBtn.title = 'Chat qua Facebook Messenger 24/7';
            messengerBtn.setAttribute('aria-label', 'Chat qua Facebook Messenger 24/7');
            messengerBtn.style.cssText = 'pointer-events: auto; width: 52px; height: 52px; border-radius: 50%; background: linear-gradient(135deg, #0084ff 0%, #7c3aed 100%); color: #ffffff; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 8px 22px rgba(0, 132, 255, 0.38); transition: transform 0.2s ease, box-shadow 0.2s ease;';
            messengerBtn.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M12 2C6.477 2 2 6.145 2 11.259c0 2.913 1.454 5.512 3.726 7.21V22l3.405-1.869c.909.252 1.871.388 2.869.388 5.523 0 10-4.145 10-9.259C22 6.145 17.523 2 12 2zm1.064 12.463l-2.548-2.719-4.97 2.719 5.468-5.805 2.61 2.719 4.908-2.719-5.468 5.805z"/></svg>';
            messengerBtn.addEventListener('mouseenter', () => {
                messengerBtn.style.transform = 'scale(1.07)';
                messengerBtn.style.boxShadow = '0 10px 26px rgba(0, 132, 255, 0.48)';
            });
            messengerBtn.addEventListener('mouseleave', () => {
                messengerBtn.style.transform = 'scale(1)';
                messengerBtn.style.boxShadow = '0 8px 22px rgba(0, 132, 255, 0.38)';
            });

            dock.appendChild(messengerBtn);
            document.body.appendChild(dock);

            window.Tawk_API = window.Tawk_API || {};
            const prevMax = window.Tawk_API.onChatMaximized;
            window.Tawk_API.onChatMaximized = function () {
                if (typeof prevMax === 'function') prevMax();
                dock.style.display = 'none';
                bridge.refreshIdentity();
                bridge.pollMessages();
            };
            const prevMin = window.Tawk_API.onChatMinimized;
            window.Tawk_API.onChatMinimized = function () {
                if (typeof prevMin === 'function') prevMin();
                dock.style.display = 'flex';
            };
        }

        if (document.readyState !== 'loading') {
            injectZaloAndGreetingDock();
        } else {
            document.addEventListener('DOMContentLoaded', injectZaloAndGreetingDock);
        }
    }

    if (USE_NATIVE_TAWKTO_ONLY) {
        initNativeTawkTo();
        return;
    }

    function onReady(fn) {
        if (document.readyState !== 'loading') {
            fn();
        } else {
            document.addEventListener('DOMContentLoaded', fn);
        }
    }

    onReady(() => {
        // Prevent duplicate injection
        if (document.getElementById('dutuyen-live-chat-wrap')) return;

        // 1. Session ID persistence
        let sessionId = localStorage.getItem('dutuyen_chat_session_id');
        if (!sessionId) {
            sessionId = 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
            localStorage.setItem('dutuyen_chat_session_id', sessionId);
        }

        let conversationId = null;
        let isChatOpen = false;
        let chatPollTimer = null;
        let backgroundPollTimer = null;
        let currentRating = 5;
        let isLeadCaptured = false;

        // Check user identity
        function getUserIdentity() {
            try {
                const token = localStorage.getItem('auth_token');
                if (token && token !== 'null') {
                    const payload = JSON.parse(atob(token.split('.')[1]));
                    const name = payload.unique_name || payload.name || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'];
                    const email = payload.email || payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'];
                    if (name || email) {
                        return { isLoggedIn: true, name: name || 'Khách hàng', email: email || '' };
                    }
                }
            } catch {}

            try {
                const storedGuest = sessionStorage.getItem('dutuyen_guest_lead');
                if (storedGuest) {
                    const guest = JSON.parse(storedGuest);
                    if (guest.name && guest.email) {
                        return { isLoggedIn: false, isGuestSaved: true, name: guest.name, email: guest.email };
                    }
                }
            } catch {}

            return { isLoggedIn: false, isGuestSaved: false, name: '', email: '' };
        }

        // 2. Inject floating trigger button & chat container
        const chatWidgetWrap = document.createElement('div');
        chatWidgetWrap.id = 'dutuyen-live-chat-wrap';
        chatWidgetWrap.style.cssText = `
            position: fixed;
            bottom: 24px;
            right: 24px;
            z-index: 99990;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        `;

        chatWidgetWrap.innerHTML = `
            <!-- 3RD-PARTY LIVE CHAT DOCK (HOTLINE / MESSENGER / TAWK.TO) -->
            <div id="thirdPartyChatDock" style="display:flex; flex-direction:column; align-items:flex-end; gap:8px; margin-bottom:10px;">
                <a href="${HOTLINE_TEL}" title="Gọi Hotline 0363606327" style="
                    background:#0f766e; color:#fff; text-decoration:none; border-radius:999px;
                    padding:8px 14px; font-size:12.5px; font-weight:700; display:flex; align-items:center; gap:6px;
                    box-shadow:0 4px 12px rgba(15,118,110,0.32);
                ">Hotline 0363606327</a>
                <a href="${MESSENGER_URL}" target="_blank" rel="noopener noreferrer" title="Chat qua Facebook Messenger" style="
                    background:linear-gradient(135deg,#0084ff 0%,#7c3aed 100%); color:#fff; text-decoration:none; border-radius:999px;
                    padding:8px 14px; font-size:12.5px; font-weight:700; display:flex; align-items:center; gap:6px;
                    box-shadow:0 4px 12px rgba(0,132,255,0.32);
                ">Messenger</a>
                <button type="button" id="btnTawkDock" title="Chat trực tiếp qua Tawk.to" style="
                    background:#059669; color:#fff; border:none; border-radius:999px; cursor:pointer;
                    padding:8px 14px; font-size:12.5px; font-weight:700; display:flex; align-items:center; gap:6px;
                    box-shadow:0 4px 12px rgba(5,150,105,0.32);
                ">Tawk.to</button>
            </div>

            <!-- FLOATING TOGGLE BUTTON -->
            <button id="btnChatToggle" type="button" style="
                background: linear-gradient(135deg, #0d9488 0%, #0284c7 100%);
                color: #ffffff;
                border: none;
                border-radius: 30px;
                padding: 10px 18px 10px 12px;
                display: flex;
                align-items: center;
                gap: 10px;
                cursor: pointer;
                box-shadow: 0 8px 24px rgba(13, 148, 136, 0.38);
                transition: all 0.25s ease;
                outline: none;
                user-select: none;
            ">
                <img src="/images/icons/review-chat.png" class="app-icon" alt="" style="width: 22px; height: 22px; object-fit: contain; filter: brightness(0) invert(1); margin: 0; display: block; flex-shrink: 0;">
                <span style="font-weight: 600; font-size: 13.5px; letter-spacing: 0.2px; white-space: nowrap;">Hỗ Trợ 24/7</span>
                <span id="chatUnreadBadge" style="
                    display: none;
                    background: #ef4444;
                    color: white;
                    font-size: 11px;
                    font-weight: 700;
                    padding: 2px 7px;
                    border-radius: 12px;
                    line-height: 1.2;
                    box-shadow: 0 2px 6px rgba(239, 68, 68, 0.4);
                ">1</span>
            </button>

            <!-- CHAT WINDOW CARD -->
            <div id="chatWindow" style="
                display: none;
                position: absolute;
                bottom: 64px;
                right: 0;
                width: 380px;
                max-width: calc(100vw - 32px);
                height: 520px;
                max-height: calc(100vh - 110px);
                background: #ffffff;
                border-radius: 20px;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22), 0 0 0 1px rgba(0, 0, 0, 0.06);
                overflow: hidden;
                flex-direction: column;
                animation: chatSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
            ">
                <!-- Header -->
                <div style="
                    background: linear-gradient(135deg, #0d9488 0%, #0284c7 100%);
                    color: #ffffff;
                    padding: 14px 18px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    flex-shrink: 0;
                ">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span style="background: rgba(255,255,255,0.2); border-radius: 50%; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                            <img src="/images/icons/staff.png" class="app-icon" alt="" style="width: 20px; height: 20px; filter: brightness(0) invert(1);">
                        </span>
                        <div>
                            <div id="chatStaffHeaderName" style="font-weight: 700; font-size: 14.5px; line-height: 1.2;">Tư Vấn Du Thuyền Việt</div>
                            <div id="chatStaffHeaderSub" style="font-size: 11px; opacity: 0.95; display: flex; align-items: center; gap: 5px; margin-top: 2px;">
                                <span style="width: 7px; height: 7px; background: #4ade80; border-radius: 50%; display: inline-block; box-shadow: 0 0 6px #4ade80;"></span>
                                Đang trực tuyến sẵn sàng hỗ trợ
                            </div>
                        </div>
                    </div>
                    <button id="btnCloseChat" type="button" style="
                        background: rgba(255,255,255,0.18);
                        border: none;
                        color: #ffffff;
                        width: 30px;
                        height: 30px;
                        padding: 0 !important;
                        margin: 0 !important;
                        line-height: 0;
                        box-sizing: border-box;
                        border-radius: 50%;
                        cursor: pointer;
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                        flex-shrink: 0;
                        transition: all 0.2s;
                    " title="Đóng">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
                <div style="background:#f1f5f9; border-bottom:1px solid #e2e8f0; padding:7px 14px; display:flex; align-items:center; justify-content:space-between; font-size:11.5px; color:#475569; flex-shrink:0;">
                    <span id="chatChannelLabel">Kênh khác:</span>
                    <div style="display:flex; gap:10px; font-weight:700; align-items:center;">
                        <button type="button" id="btnBackToInternalChat" style="display:none; background:#e2e8f0; color:#0f172a; border:none; border-radius:6px; padding:3px 8px; cursor:pointer; font-weight:700; font-size:11px;">← Chat Nội Bộ</button>
                        <a href="${HOTLINE_TEL}" style="color:#0f766e; text-decoration:none;">Hotline</a>
                        <a href="${MESSENGER_URL}" target="_blank" rel="noopener noreferrer" style="color:#0084ff; text-decoration:none;">Messenger</a>
                        <button type="button" id="btnTawkShortcut" style="background:none; border:none; padding:0; cursor:pointer; color:#059669; font-weight:700; font-size:11.5px;">Tawk.to</button>
                    </div>
                </div>

                <!-- TAWK.TO EMBEDDED IFRAME VIEW -->
                <div id="tawkIframeWrap" style="display: none; flex: 1; flex-direction: column; overflow: hidden; background: #ffffff;">
                    <iframe id="tawkChatIframe" title="Tawk.to Live Chat" style="width: 100%; height: 100%; border: none; flex: 1;" allow="microphone; camera"></iframe>
                </div>

                <!-- PRE-CHAT LEAD FORM (Bắt buộc nhập Tên & Email nếu chưa đăng nhập) -->
                <div id="preChatLeadForm" style="display: none; padding: 24px; flex: 1; flex-direction: column; justify-content: center; background: #f8fafc;">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <img src="/images/icons/review-chat.png" class="app-icon-xl" alt="" style="margin-bottom: 8px;">
                        <h4 style="font-family: 'Playfair Display', serif; font-size: 18px; color: #0f172a; margin: 0 0 4px;">Tư Vấn Hải Trình 24/7</h4>
                        <p style="font-size: 12.5px; color: #64748b; margin: 0; line-height: 1.45;">Vui lòng nhập thông tin để chuyên viên Du Thuyền Việt kết nối và hỗ trợ chu đáo nhất:</p>
                    </div>

                    <div style="margin-bottom: 14px;">
                        <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 6px;">Họ và tên của bạn *</label>
                        <input id="guestNameInput" type="text" placeholder="VD: Nguyễn Văn A" style="width: 100%; padding: 10px 14px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; outline: none; box-sizing: border-box;">
                    </div>

                    <div style="margin-bottom: 18px;">
                        <label style="display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 6px;">Địa chỉ Email liên hệ *</label>
                        <input id="guestEmailInput" type="email" placeholder="VD: nguyen@gmail.com" style="width: 100%; padding: 10px 14px; border: 1.5px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; outline: none; box-sizing: border-box;">
                    </div>

                    <div id="guestLeadError" style="display: none; color: #dc2626; font-size: 12px; margin-bottom: 12px; text-align: center;"></div>

                    <button id="btnStartGuestChat" type="button" style="
                        width: 100%;
                        background: linear-gradient(135deg, #0d9488 0%, #0284c7 100%);
                        color: white;
                        border: none;
                        padding: 12px;
                        border-radius: 10px;
                        font-weight: 600;
                        font-size: 14px;
                        cursor: pointer;
                        box-shadow: 0 4px 12px rgba(13, 148, 136, 0.3);
                        transition: all 0.2s;
                    ">
                        Bắt Đầu Trò Chuyện Ngay
                    </button>
                </div>

                <!-- CHAT STREAM VIEW (Hiển thị khi đã có thông tin khách) -->
                <div id="chatStreamWrap" style="display: flex; flex-direction: column; flex: 1; overflow: hidden;">
                    <!-- Status / Inactivity Notice -->
                    <div id="chatStatusNotice" style="display: none; background: #f0fdf4; border-bottom: 1px solid #bbf7d0; color: #15803d; font-size: 11.5px; padding: 7px 14px; text-align: center; font-weight: 500;">
                        ✨ Phiên tư vấn đã được đánh dấu Giải quyết thành công.
                    </div>

                    <!-- Messages Stream -->
                    <div id="chatClientMessages" style="
                        flex: 1;
                        padding: 16px;
                        overflow-y: auto;
                        background: #f8fafc;
                        display: flex;
                        flex-direction: column;
                        gap: 12px;
                    ">
                        <div style="text-align: center; color: #94a3b8; font-size: 12.5px; margin: auto;">Đang kết nối trung tâm hỗ trợ...</div>
                    </div>

                    <!-- RATING WIDGET (Hiện ra sau khi phiên chat giải quyết) -->
                    <div id="chatRatingWidget" style="display: none; background: #ffffff; border-top: 1px solid #e2e8f0; padding: 12px 16px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                            <span style="font-size: 12.5px; font-weight: 700; color: #0f172a;">Đánh giá chất lượng phục vụ:</span>
                            <span id="starRatingLabel" style="font-size: 11.5px; color: #0d9488; font-weight: 600;">Xuất sắc (5★)</span>
                        </div>
                        <div id="starContainer" style="display: flex; gap: 8px; margin-bottom: 8px; font-size: 22px; cursor: pointer;">
                            <span class="star-item" data-value="1" style="color: #f59e0b;">★</span>
                            <span class="star-item" data-value="2" style="color: #f59e0b;">★</span>
                            <span class="star-item" data-value="3" style="color: #f59e0b;">★</span>
                            <span class="star-item" data-value="4" style="color: #f59e0b;">★</span>
                            <span class="star-item" data-value="5" style="color: #f59e0b;">★</span>
                        </div>
                        <div style="display: flex; gap: 8px;">
                            <input id="ratingCommentInput" type="text" placeholder="Góp ý thêm (không bắt buộc)..." style="flex: 1; padding: 7px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12.5px; outline: none;">
                            <button id="btnSubmitRating" type="button" style="background: #0d9488; color: white; border: none; padding: 7px 14px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer;">Gửi</button>
                        </div>
                    </div>

                    <!-- Input Footer -->
                    <div id="chatInputBar" style="
                        padding: 12px 14px;
                        background: #ffffff;
                        border-top: 1px solid #f1f5f9;
                        display: flex;
                        gap: 8px;
                        align-items: center;
                        flex-shrink: 0;
                    ">
                        <input id="chatClientInput" type="text" placeholder="Nhập câu hỏi cần tư vấn..." style="
                            flex: 1;
                            padding: 10px 16px;
                            border: 1.5px solid #cbd5e1;
                            border-radius: 22px;
                            font-size: 13.5px;
                            outline: none;
                            background: #ffffff;
                            color: #0f172a;
                            transition: border-color 0.2s;
                            box-sizing: border-box;
                        ">
                        <button id="btnClientSend" type="button" style="
                            background: linear-gradient(135deg, #0d9488 0%, #0284c7 100%);
                            color: white;
                            border: none;
                            border-radius: 50%;
                            width: 40px;
                            height: 40px;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            cursor: pointer;
                            flex-shrink: 0;
                            box-shadow: 0 2px 8px rgba(13, 148, 136, 0.3);
                            transition: all 0.2s;
                        " title="Gửi tin nhắn">
                            <img src="/images/icons/arrow-right.png" class="app-icon-sm" alt="" style="filter: brightness(0) invert(1); width: 14px; height: 14px;">
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(chatWidgetWrap);

        const btnToggle = document.getElementById('btnChatToggle');
        const chatWindow = document.getElementById('chatWindow');
        const btnClose = document.getElementById('btnCloseChat');
        const preChatLeadForm = document.getElementById('preChatLeadForm');
        const chatStreamWrap = document.getElementById('chatStreamWrap');
        const tawkIframeWrap = document.getElementById('tawkIframeWrap');
        const tawkChatIframe = document.getElementById('tawkChatIframe');
        const btnBackToInternalChat = document.getElementById('btnBackToInternalChat');
        const TAWK_MODERN_URL = 'https://tawk.to/chat/6af6d600cde1f83c49d1a2b2/1k7a37tg2?layout=modern';
        const guestNameInput = document.getElementById('guestNameInput');
        const guestEmailInput = document.getElementById('guestEmailInput');
        const btnStartGuestChat = document.getElementById('btnStartGuestChat');
        const guestLeadError = document.getElementById('guestLeadError');

        const staffHeaderName = document.getElementById('chatStaffHeaderName');
        const staffHeaderSub = document.getElementById('chatStaffHeaderSub');
        const messagesBox = document.getElementById('chatClientMessages');
        const inputField = document.getElementById('chatClientInput');
        const btnSend = document.getElementById('btnClientSend');
        const unreadBadge = document.getElementById('chatUnreadBadge');
        const statusNotice = document.getElementById('chatStatusNotice');

        const ratingWidget = document.getElementById('chatRatingWidget');
        const starItems = document.querySelectorAll('.star-item');
        const starRatingLabel = document.getElementById('starRatingLabel');
        const ratingCommentInput = document.getElementById('ratingCommentInput');
        const btnSubmitRating = document.getElementById('btnSubmitRating');

        const starLabels = {
            1: 'Chưa hài lòng (1★)',
            2: 'Tạm được (2★)',
            3: 'Bình thường (3★)',
            4: 'Hài lòng (4★)',
            5: 'Rất hài lòng & Xuất sắc (5★)'
        };

        // Star rating picker
        function updateStarUI(val) {
            currentRating = val;
            starRatingLabel.innerText = starLabels[val] || `${val}★`;
            starItems.forEach(star => {
                const sVal = parseInt(star.dataset.value);
                star.style.color = sVal <= val ? '#f59e0b' : '#cbd5e1';
            });
        }

        starItems.forEach(star => {
            star.addEventListener('click', () => {
                updateStarUI(parseInt(star.dataset.value));
            });
            star.addEventListener('mouseenter', () => {
                const hoverVal = parseInt(star.dataset.value);
                starItems.forEach(s => {
                    const sVal = parseInt(s.dataset.value);
                    s.style.color = sVal <= hoverVal ? '#fbbf24' : '#cbd5e1';
                });
            });
            star.addEventListener('mouseleave', () => {
                updateStarUI(currentRating);
            });
        });

        // Submit Rating
        btnSubmitRating.addEventListener('click', async () => {
            if (!conversationId) return;
            const comment = ratingCommentInput.value.trim();

            try {
                btnSubmitRating.disabled = true;
                const res = await fetch('/api/Chat/Rate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        conversationId: conversationId,
                        rating: currentRating,
                        comment: comment || 'Rất hài lòng'
                    })
                });

                if (res.ok) {
                    ratingWidget.innerHTML = `
                        <div style="text-align: center; color: #15803d; font-size: 13px; font-weight: 600; padding: 6px 0;">
                            ✨ Cảm ơn bạn đã đánh giá dịch vụ ${currentRating}★!
                        </div>
                    `;
                    await fetchMessages();
                }
            } catch (err) {
                console.warn('Error rating chat:', err);
            } finally {
                btnSubmitRating.disabled = false;
            }
        });

        // Toggle Chat
        btnToggle.addEventListener('click', async () => {
            isChatOpen = !isChatOpen;
            chatWindow.style.display = isChatOpen ? 'flex' : 'none';
            if (isChatOpen) {
                if (tawkIframeWrap) tawkIframeWrap.style.display = 'none';
                if (btnBackToInternalChat) btnBackToInternalChat.style.display = 'none';
                unreadBadge.style.display = 'none';

                const identity = getUserIdentity();
                if (identity.isLoggedIn || identity.isGuestSaved) {
                    // Đã đăng nhập hoặc đã từng điền tên email -> Vào thẳng cuộc trò chuyện
                    preChatLeadForm.style.display = 'none';
                    chatStreamWrap.style.display = 'flex';
                    if (!conversationId) {
                        await startOrGetChat(identity.name, identity.email);
                    } else {
                        await fetchMessages();
                    }
                    messagesBox.scrollTop = messagesBox.scrollHeight;
                    inputField.focus();
                    startPolling();
                } else {
                    // Chưa đăng nhập -> Hiện Form bắt buộc nhập Họ và tên & Email
                    preChatLeadForm.style.display = 'flex';
                    chatStreamWrap.style.display = 'none';
                    guestNameInput.focus();
                }
            } else {
                stopPolling();
            }
        });

        btnClose.addEventListener('click', () => {
            isChatOpen = false;
            chatWindow.style.display = 'none';
            stopPolling();
        });

        function openTawkToWidget(e) {
            if (e) e.preventDefault();
            isChatOpen = true;
            chatWindow.style.display = 'flex';
            stopPolling();

            if (preChatLeadForm) preChatLeadForm.style.display = 'none';
            if (chatStreamWrap) chatStreamWrap.style.display = 'none';
            if (tawkIframeWrap) tawkIframeWrap.style.display = 'flex';
            if (btnBackToInternalChat) btnBackToInternalChat.style.display = 'inline-block';
            if (tawkChatIframe && !tawkChatIframe.getAttribute('src')) {
                tawkChatIframe.setAttribute('src', TAWK_MODERN_URL);
            }
        }

        if (btnBackToInternalChat) {
            btnBackToInternalChat.addEventListener('click', async () => {
                if (tawkIframeWrap) tawkIframeWrap.style.display = 'none';
                btnBackToInternalChat.style.display = 'none';
                const identity = getUserIdentity();
                if (identity.isLoggedIn || identity.isGuestSaved) {
                    preChatLeadForm.style.display = 'none';
                    chatStreamWrap.style.display = 'flex';
                    if (!conversationId) {
                        await startOrGetChat(identity.name, identity.email);
                    } else {
                        await fetchMessages();
                    }
                    messagesBox.scrollTop = messagesBox.scrollHeight;
                    startPolling();
                } else {
                    preChatLeadForm.style.display = 'flex';
                    chatStreamWrap.style.display = 'none';
                }
            });
        }

        const btnTawkDock = document.getElementById('btnTawkDock');
        const btnTawkShortcut = document.getElementById('btnTawkShortcut');
        if (btnTawkDock) btnTawkDock.addEventListener('click', openTawkToWidget);
        if (btnTawkShortcut) btnTawkShortcut.addEventListener('click', openTawkToWidget);

        // Guest Submit Lead Form
        btnStartGuestChat.addEventListener('click', async () => {
            const name = guestNameInput.value.trim();
            const email = guestEmailInput.value.trim();

            if (!name) {
                guestLeadError.innerText = 'Vui lòng nhập Họ và tên của bạn.';
                guestLeadError.style.display = 'block';
                guestNameInput.focus();
                return;
            }
            if (!email || !email.includes('@')) {
                guestLeadError.innerText = 'Vui lòng nhập địa chỉ Email hợp lệ.';
                guestLeadError.style.display = 'block';
                guestEmailInput.focus();
                return;
            }

            guestLeadError.style.display = 'none';
            sessionStorage.setItem('dutuyen_guest_lead', JSON.stringify({ name, email }));

            preChatLeadForm.style.display = 'none';
            chatStreamWrap.style.display = 'flex';

            await startOrGetChat(name, email);
            messagesBox.scrollTop = messagesBox.scrollHeight;
            inputField.focus();
            startPolling();
        });

        // Initialize Chat Session
        async function startOrGetChat(customerName, customerEmail) {
            try {
                const res = await fetch('/api/Chat/StartOrGet', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        sessionId: sessionId,
                        customerName: customerName,
                        customerEmail: customerEmail
                    })
                });

                if (res.ok) {
                    const data = await res.json();
                    conversationId = data.conversationId;
                    updateStaffHeader(data.assignedStaffName);
                    updateResolutionState(data);
                    renderMessages(data.messages || []);
                }
            } catch (err) {
                messagesBox.innerHTML = '<div style="color: #ef4444; text-align: center; font-size: 12px; margin: auto;">Không thể kết nối Live Chat.</div>';
            }
        }

        function updateStaffHeader(assignedStaffName) {
            if (assignedStaffName) {
                staffHeaderName.innerText = assignedStaffName;
                staffHeaderSub.innerHTML = `
                    <span style="width: 7px; height: 7px; background: #4ade80; border-radius: 50%; display: inline-block; box-shadow: 0 0 6px #4ade80;"></span>
                    Chuyên viên tư vấn phụ trách · Đang hỗ trợ
                `;
            } else {
                staffHeaderName.innerText = 'Tư Vấn Du Thuyền Việt';
                staffHeaderSub.innerHTML = `
                    <span style="width: 7px; height: 7px; background: #4ade80; border-radius: 50%; display: inline-block; box-shadow: 0 0 6px #4ade80;"></span>
                    Đang trực tuyến sẵn sàng hỗ trợ
                `;
            }
        }

        function updateResolutionState(data) {
            if (data.status === 'Resolved') {
                statusNotice.style.display = 'block';
                if (!data.rating) {
                    ratingWidget.style.display = 'block';
                    updateStarUI(5);
                } else {
                    ratingWidget.style.display = 'none';
                    statusNotice.innerHTML = `✨ Phiên hỗ trợ đã hoàn tất · Bạn đã đánh giá ${data.rating}★ dịch vụ.`;
                }
            } else {
                statusNotice.style.display = 'none';
                ratingWidget.style.display = 'none';
            }
        }

        // Fetch Messages
        async function fetchMessages() {
            if (!conversationId) return;
            try {
                const res = await fetch(`/api/Chat/Messages/${conversationId}`);
                if (res.ok) {
                    const data = await res.json();
                    updateStaffHeader(data.assignedStaffName);
                    updateResolutionState(data);
                    renderMessages(data.messages || []);
                }
            } catch {}
        }

        function renderMessages(messages) {
            if (!messages || messages.length === 0) {
                messagesBox.innerHTML = '<div style="text-align: center; color: #94a3b8; font-size: 12px; margin: auto;">Chưa có tin nhắn nào. Hãy gửi câu hỏi đầu tiên!</div>';
                return;
            }

            messagesBox.innerHTML = messages.map(m => {
                const isStaff = m.senderType === 'Staff';
                const time = new Date(m.sentAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

                if (m.senderName === 'Hệ Thống') {
                    return `
                        <div style="align-self: center; background: #e2e8f0; color: #475569; font-size: 11px; padding: 5px 14px; border-radius: 12px; text-align: center; margin: 4px 0; max-width: 90%; line-height: 1.4;">
                            ${escapeHtml(m.messageText)}
                        </div>
                    `;
                }

                return `
                    <div style="
                        align-self: ${isStaff ? 'flex-start' : 'flex-end'};
                        max-width: 82%;
                        background: ${isStaff ? '#ffffff' : '#0d9488'};
                        color: ${isStaff ? '#1e293b' : '#ffffff'};
                        border: ${isStaff ? '1px solid #e2e8f0' : 'none'};
                        border-radius: 14px;
                        ${isStaff ? 'border-bottom-left-radius: 3px;' : 'border-bottom-right-radius: 3px;'}
                        padding: 9px 13px;
                        font-size: 13.5px;
                        line-height: 1.45;
                        box-shadow: ${isStaff ? '0 1px 4px rgba(0,0,0,0.04)' : '0 2px 6px rgba(13,148,136,0.25)'};
                        word-break: break-word;
                    ">
                        <div style="font-size: 10.5px; opacity: ${isStaff ? '0.85' : '0.9'}; margin-bottom: 3px; font-weight: 700; color: ${isStaff ? '#0d9488' : '#ffffff'};">
                            ${isStaff ? '👨‍💼 ' : ''}${escapeHtml(m.senderName)}
                        </div>
                        <div>${escapeHtml(m.messageText)}</div>
                        <div style="font-size: 9.5px; opacity: 0.65; margin-top: 4px; text-align: right;">${time}</div>
                    </div>
                `;
            }).join('');
        }

        function escapeHtml(t) {
            if (!t) return '';
            const d = document.createElement('div');
            d.innerText = t;
            return d.innerHTML;
        }

        // Send Message
        async function sendClientMessage() {
            const text = inputField.value.trim();
            if (!text) return;

            const identity = getUserIdentity();
            if (!conversationId) {
                await startOrGetChat(identity.name || 'Khách hàng', identity.email || '');
                if (!conversationId) return;
            }

            inputField.value = '';
            inputField.disabled = true;

            try {
                const res = await fetch('/api/Chat/SendMessage', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        conversationId: conversationId,
                        senderType: 'Customer',
                        messageText: text
                    })
                });

                if (res.ok) {
                    await fetchMessages();
                    messagesBox.scrollTop = messagesBox.scrollHeight;
                }
            } catch (err) {
                console.warn('Error sending message:', err);
            } finally {
                inputField.disabled = false;
                inputField.focus();
            }
        }

        btnSend.addEventListener('click', sendClientMessage);
        inputField.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                sendClientMessage();
            }
        });

        // Polling loop
        function startPolling() {
            if (chatPollTimer) clearInterval(chatPollTimer);
            chatPollTimer = setInterval(async () => {
                if (isChatOpen && conversationId) {
                    const isAtBottom = messagesBox.scrollHeight - messagesBox.clientHeight <= messagesBox.scrollTop + 50;
                    await fetchMessages();
                    if (isAtBottom) messagesBox.scrollTop = messagesBox.scrollHeight;
                }
            }, 3500);
        }

        function stopPolling() {
            if (chatPollTimer) clearInterval(chatPollTimer);
        }

        // Background unread checker
        backgroundPollTimer = setInterval(async () => {
            if (isChatOpen || !conversationId) return;
            try {
                const res = await fetch(`/api/Chat/Messages/${conversationId}`);
                if (res.ok) {
                    const data = await res.json();
                    const messages = data.messages || [];
                    const unreadCount = messages.filter(m => m.senderType === 'Staff' && !m.isRead).length;
                    if (unreadCount > 0) {
                        unreadBadge.innerText = unreadCount > 9 ? '9+' : unreadCount;
                        unreadBadge.style.display = 'inline-block';
                    } else {
                        unreadBadge.style.display = 'none';
                    }
                }
            } catch {}
        }, 12000);
    });

    // Keyframe animations & Responsive Styles
    const styleEl = document.createElement('style');
    styleEl.innerHTML = `
        @keyframes chatSlideIn {
            from { opacity: 0; transform: translateY(20px) scale(0.95); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
        #btnChatToggle:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 28px rgba(13, 148, 136, 0.45);
        }
        .star-item:hover {
            transform: scale(1.2);
        }
        @media (max-width: 640px) {
            #dutuyen-live-chat-wrap {
                right: 16px !important;
                bottom: 16px !important;
            }
            #chatWindow {
                position: fixed !important;
                bottom: 80px !important;
                right: 16px !important;
                left: 16px !important;
                width: auto !important;
                max-width: none !important;
                height: 72vh !important;
                border-radius: 18px !important;
            }
        }
    `;
    document.head.appendChild(styleEl);

    // 3rd-party Tawk.to script integration
    window.initTawkToWidget = function (propertyId, widgetId) {
        if (!propertyId) return;
        if (document.querySelector('script[src*="embed.tawk.to"]')) return;
        window.Tawk_API = window.Tawk_API || {};
        window.Tawk_LoadStart = new Date();

        const prevOnLoad = window.Tawk_API.onLoad;
        window.Tawk_API.onLoad = function () {
            if (typeof prevOnLoad === 'function') prevOnLoad();
            try {
                const token = localStorage.getItem('auth_token');
                if (token && token !== 'null') {
                    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                    const name = p.unique_name || p.name || p['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'];
                    const email = p.email || p['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'];
                    if ((name || email) && typeof window.Tawk_API.setAttributes === 'function') {
                        window.Tawk_API.setAttributes({ name: name || 'Khách hàng', email: email || '' }, function () {});
                    }
                }
            } catch {}

            if (window.__dtvPendingOpenTawk) {
                window.__dtvPendingOpenTawk = false;
                if (typeof window.Tawk_API.showWidget === 'function') {
                    window.Tawk_API.showWidget();
                }
                if (typeof window.Tawk_API.maximize === 'function') {
                    window.Tawk_API.maximize();
                }
            } else if (typeof window.Tawk_API.hideWidget === 'function') {
                // Hide Tawk's default floating bubble so it doesn't overlap #dutuyen-live-chat-wrap
                window.Tawk_API.hideWidget();
            }
        };

        const prevOnMinimized = window.Tawk_API.onChatMinimized;
        window.Tawk_API.onChatMinimized = function () {
            if (typeof prevOnMinimized === 'function') prevOnMinimized();
            if (typeof window.Tawk_API.hideWidget === 'function') {
                window.Tawk_API.hideWidget();
            }
        };

        const s1 = document.createElement('script');
        const s0 = document.getElementsByTagName('script')[0];
        s1.async = true;
        s1.src = `https://embed.tawk.to/${propertyId}/${widgetId || 'default'}`;
        s1.charset = 'UTF-8';
        s1.setAttribute('crossorigin', '*');
        if (s0 && s0.parentNode) {
            s0.parentNode.insertBefore(s1, s0);
        } else {
            document.head.appendChild(s1);
        }
    };

    const tawkPropertyId = window.DTV_TAWKTO_PROPERTY_ID || '6af6d600cde1f83c49d1a2b2';
    const tawkWidgetId = window.DTV_TAWKTO_WIDGET_ID || '1k7a37tg2';
    let tawkBooted = false;
    function bootTawkOnce() {
        if (tawkBooted) return;
        tawkBooted = true;
        window.initTawkToWidget(tawkPropertyId, tawkWidgetId);
    }
    setTimeout(bootTawkOnce, 1800);
    ['pointerdown', 'keydown', 'touchstart'].forEach(evt => {
        window.addEventListener(evt, bootTawkOnce, { once: true, passive: true });
    });
})();
