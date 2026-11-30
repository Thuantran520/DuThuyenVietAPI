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
                if (!state.identity.isVerified) return;
                const cleanName = (state.identity.name || '').trim() || 'Khách hàng';
                const cleanEmail = (state.identity.email || '').trim();
                window.Tawk_API = window.Tawk_API || {};
                window.Tawk_API.visitor = {
                    name: cleanName,
                    email: cleanEmail
                };
                if (typeof window.Tawk_API.setAttributes === 'function') {
                    // Chỉ gửi đúng cặp thuộc tính chuẩn { name, email } để tránh Tawk.to trả lỗi INVALID_ATTRIBUTES
                    const attrs = { name: cleanName };
                    if (cleanEmail) attrs.email = cleanEmail;
                    window.Tawk_API.setAttributes(attrs, function (err) {
                        if (err) {
                            console.warn('[Tawk.to] Không thể đồng bộ thuộc tính khách hàng:', err);
                        }
                    });
                }
            } catch {}
        }

        function pushCustomerEventToTawk(text) {
            try {
                if (window.Tawk_API && typeof window.Tawk_API.addEvent === 'function' && text) {
                    window.Tawk_API.addEvent('dtv-live-chat', {
                        customer: state.identity.name || 'Khách hàng',
                        email: state.identity.email || '',
                        conversationId: state.conversationId ? String(state.conversationId) : '',
                        message: String(text).slice(0, 250)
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
                seenVisitorMsgKeys.add('v:' + cleanText + ':' + Math.floor(Date.now() / 5000));
                pushCustomerEventToTawk(cleanText);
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
        const seenVisitorMsgKeys = new Set();

        async function receiveTawkVisitorMessage(text) {
            const cleanText = (text ? String(text) : '').trim();
            if (!cleanText) return { ok: false };

            const key = 'v:' + cleanText + ':' + Math.floor(Date.now() / 5000);
            if (seenVisitorMsgKeys.has(key)) return { ok: true, skipped: true };
            seenVisitorMsgKeys.add(key);

            if (!state.conversationId) {
                await ensureConversation();
            }
            if (!state.conversationId) {
                seenVisitorMsgKeys.delete(key);
                return { ok: false };
            }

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
                        senderName: state.identity.name || 'Khách Tawk.to',
                        messageText: cleanText
                    })
                });
                if (!res.ok) {
                    seenVisitorMsgKeys.delete(key);
                    return { ok: false };
                }
                await pollMessages();
                return { ok: true };
            } catch {
                seenVisitorMsgKeys.delete(key);
                return { ok: false };
            }
        }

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
            receiveTawkVisitorMessage,
            receiveTawkAgentMessage,
            pollMessages,
            emitNeedsIdentity,
            syncTawkAttributes
        };
        return window.DTVChatBridge;
    }

    function initNativeTawkTo() {
        const bridge = setupChatBridge();
        const TAWK_DIRECT_URL = 'https://tawk.to/chat/6af6d600cde1f83c49d1a2b2/1k7a37tg2';
        let isTawkSynced = false;

        function updateTawkSyncBadge() {
            const badge = document.getElementById('dtvTawkSyncBadge');
            if (!badge) return;
            if (isTawkSynced) {
                badge.textContent = 'Đã đồng bộ';
                badge.style.background = 'rgba(74, 222, 128, 0.22)';
                badge.style.color = '#dcfce7';
                badge.style.borderColor = 'rgba(134, 239, 172, 0.55)';
            } else {
                badge.textContent = '24/7 Live';
                badge.style.background = 'rgba(255, 255, 255, 0.18)';
                badge.style.color = '#ffffff';
                badge.style.borderColor = 'rgba(255, 255, 255, 0.35)';
            }
        }

        function escapeHtml(str) {
            return String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function formatVnTime(iso) {
            try {
                if (!iso) return '';
                let s = String(iso).trim();
                if (/^\d{4}-\d{2}-\d{2}T/.test(s) && !/Z$/i.test(s) && !/[+-]\d{2}:?\d{2}$/.test(s)) {
                    s += 'Z';
                }
                const d = new Date(s);
                if (Number.isNaN(d.getTime())) return '';
                return d.toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                    timeZone: 'Asia/Ho_Chi_Minh'
                });
            } catch {
                return '';
            }
        }

        function resolveAssetUrl(url) {
            if (!url) return '/images/icons/staff.png';
            if (/^(https?:|data:|\/)/i.test(url)) return url;
            return '/' + url;
        }

        if (!document.querySelector('script[src*="embed.tawk.to"]')) {
            window.Tawk_API = window.Tawk_API || {};
            window.Tawk_LoadStart = new Date();
            // Gán sẵn visitor trước khi nạp embed.tawk.to để Tawk.to nhận đúng tên & email ngay lúc khởi tạo
            bridge.syncTawkAttributes();

            const prevOnLoad = window.Tawk_API.onLoad;
            window.Tawk_API.onLoad = function () {
                isTawkSynced = true;
                if (typeof prevOnLoad === 'function') prevOnLoad();
                bridge.syncTawkAttributes();
                updateTawkSyncBadge();
                // Ẩn bong bóng mặc định để kiểm soát mở widget sau khi có Tên + Email
                if (typeof window.Tawk_API.hideWidget === 'function') {
                    window.Tawk_API.hideWidget();
                }
            };

            const prevOnChatStarted = window.Tawk_API.onChatStarted;
            window.Tawk_API.onChatStarted = function () {
                if (typeof prevOnChatStarted === 'function') prevOnChatStarted();
                bridge.syncTawkAttributes();
            };

            const prevOnVisitorMsg = window.Tawk_API.onChatMessageVisitor;
            window.Tawk_API.onChatMessageVisitor = function (msg) {
                if (typeof prevOnVisitorMsg === 'function') prevOnVisitorMsg(msg);
                const text = typeof msg === 'string' ? msg : (msg && (msg.message || msg.text) ? (msg.message || msg.text) : '');
                if (text) {
                    bridge.receiveTawkVisitorMessage(text);
                }
            };

            const prevOnAgentMsg = window.Tawk_API.onChatMessageAgent;
            window.Tawk_API.onChatMessageAgent = function (msg) {
                if (typeof prevOnAgentMsg === 'function') prevOnAgentMsg(msg);
                if (msg) {
                    const text = typeof msg === 'string' ? msg : (msg.message || msg.text || '');
                    if (text) {
                        bridge.receiveTawkAgentMessage({
                            messageText: text,
                            senderName: (msg && msg.senderName) || 'Chuyên viên Tawk.to'
                        });
                    }
                }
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

        const QUICK_PROMPTS = [
            'Tư vấn du thuyền 5 sao Hạ Long',
            'Báo giá phòng khách sạn',
            'Ưu đãi & mã giảm giá hiện có',
            'Chính sách hủy & đổi lịch'
        ];

        let activeChannel = 'tawk'; // Mặc định mở thẳng Tawk.to Live
        let prevRenderedMsgCount = -1;

        function openTawkFallbackPanel(dock) {
            let panel = document.getElementById('dtv-tawk-fallback-panel');
            if (!panel) {
                if (!document.getElementById('dtv-tawk-luxury-style')) {
                    const st = document.createElement('style');
                    st.id = 'dtv-tawk-luxury-style';
                    st.textContent = `
                        @keyframes dtvChatPopIn {
                            from { opacity: 0; transform: translateY(14px) scale(0.97); }
                            to { opacity: 1; transform: translateY(0) scale(1); }
                        }
                        @keyframes dtvSpin {
                            to { transform: rotate(360deg); }
                        }
                        #dtv-tawk-fallback-panel {
                            animation: dtvChatPopIn 0.24s cubic-bezier(0.16, 1, 0.3, 1);
                        }
                        #dtv-tawk-fallback-panel .dtv-chat-tab-btn {
                            transition: all 0.18s ease;
                        }
                        #dtv-tawk-fallback-panel .dtv-chat-tab-btn:hover {
                            filter: brightness(0.97);
                        }
                        #dtv-tawk-fallback-panel input:focus {
                            border-color: #0d9488 !important;
                            box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.14) !important;
                        }
                        @media (max-width: 520px) {
                            #dtv-tawk-fallback-panel {
                                left: 10px !important;
                                right: 10px !important;
                                bottom: 10px !important;
                                width: auto !important;
                                max-width: none !important;
                                height: calc(100dvh - 24px) !important;
                                max-height: calc(100dvh - 24px) !important;
                                border-radius: 16px !important;
                            }
                            #dtv-zalo-tawk-dock {
                                right: 14px !important;
                                bottom: 86px !important;
                            }
                            #dtv-greeting-bubble {
                                max-width: 235px !important;
                                font-size: 12px !important;
                            }
                            #dtv-tawk-fallback-btn {
                                right: 14px !important;
                                bottom: 16px !important;
                                width: 52px !important;
                                height: 52px !important;
                            }
                        }
                    `;
                    document.head.appendChild(st);
                }

                panel = document.createElement('div');
                panel.id = 'dtv-tawk-fallback-panel';
                panel.style.cssText = 'position: fixed; bottom: 20px; right: 20px; width: 400px; max-width: calc(100vw - 24px); height: 620px; max-height: calc(100vh - 28px); z-index: 999999; background: #ffffff; border-radius: 20px; box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(15, 118, 110, 0.14); display: flex; flex-direction: column; overflow: hidden; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;';
                panel.innerHTML = `
                    <!-- COMPACT LUXURY HEADER -->
                    <div style="background: linear-gradient(135deg, #0f766e 0%, #0284c7 100%); color: #ffffff; padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0;">
                        <div style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
                            <div style="position: relative; flex-shrink: 0;">
                                <img id="dtvUnifiedStaffAvatar" src="/images/icons/staff.png" alt="CSKH" style="width: 36px; height: 36px; border-radius: 50%; object-fit: cover; border: 2px solid rgba(255,255,255,0.85); background: rgba(255,255,255,0.92); padding: 2px; box-sizing: border-box; display: block;">
                                <span style="position: absolute; bottom: -1px; right: -1px; width: 10px; height: 10px; border-radius: 50%; background: #4ade80; border: 2px solid #0f766e;"></span>
                            </div>
                            <div style="min-width: 0; flex: 1;">
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    <span id="dtvUnifiedStaffName" style="font-weight: 700; font-size: 14.5px; letter-spacing: -0.01em; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Du Thuyền Việt</span>
                                    <span id="dtvTawkSyncBadge" style="font-size: 9.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.35); background: rgba(255,255,255,0.18); color: #ffffff; white-space: nowrap; flex-shrink: 0;">24/7 Live</span>
                                </div>
                                <div id="dtvUnifiedStaffSub" style="font-size: 11px; color: rgba(240, 253, 250, 0.92); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                    <span id="dtvUnifiedStaffRole">Chuyên viên hỗ trợ</span> &middot; Trực tuyến 24/7
                                </div>
                            </div>
                        </div>
                        <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                            <a id="dtvTawkPopoutLink" href="${TAWK_DIRECT_URL}" target="_blank" rel="noopener noreferrer" title="Mở Tawk.to ở cửa sổ mới" style="width: 29px; height: 29px; padding: 0 !important; margin: 0 !important; line-height: 0; border-radius: 50%; background: rgba(255,255,255,0.18); color: #ffffff; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;pointer-events:none;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                            </a>
                            <button type="button" id="dtv-tawk-fallback-close" title="Đóng khung chat" style="width: 29px; height: 29px; padding: 0 !important; margin: 0 !important; line-height: 0; box-sizing: border-box; border-radius: 50%; border: none; background: rgba(255,255,255,0.2); color: #ffffff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;flex-shrink:0;pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                            </button>
                        </div>
                    </div>

                    <!-- COMPACT CHANNEL + IDENTITY BAR -->
                    <div style="background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 7px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-shrink: 0;">
                        <div style="display: inline-flex; background: #e2e8f0; padding: 2px; border-radius: 999px; gap: 2px; flex-shrink: 0;">
                            <button type="button" id="dtvTabTawk" class="dtv-chat-tab-btn" style="border: none; border-radius: 999px; padding: 4px 11px; font-size: 11px; font-weight: 700; cursor: pointer; background: #0f766e; color: #ffffff; white-space: nowrap;">Tawk.to Live</button>
                            <button type="button" id="dtvTabBridge" class="dtv-chat-tab-btn" style="border: none; border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 600; cursor: pointer; background: transparent; color: #475569; white-space: nowrap;">Chat Nội Bộ</button>
                        </div>
                        <div id="dtvIdentityBar" style="display: none; align-items: center; gap: 6px; min-width: 0; flex: 1; justify-content: flex-end; font-size: 11px; color: #0f766e;">
                            <span id="dtvIdentityLabel" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; max-width: 140px;" title=""></span>
                            <button type="button" id="dtvBtnResetGuest" style="display: none; background: #ffffff; border: 1px solid #99f6e4; color: #0f766e; border-radius: 6px; padding: 2px 7px; font-size: 10px; font-weight: 700; cursor: pointer; flex-shrink: 0;">Đổi</button>
                        </div>
                        <a href="${HOTLINE_TEL}" style="color: #0284c7; font-size: 11px; font-weight: 700; text-decoration: none; white-space: nowrap; flex-shrink: 0;">Hotline</a>
                    </div>

                    <!-- MANDATORY PRE-CHAT IDENTITY GATE (LUXURY CARD) -->
                    <div id="dtvGuestFormWrap" style="display: none; flex: 1; overflow-y: auto; padding: 22px 18px; background: linear-gradient(180deg, #f0fdfa 0%, #ffffff 48%); flex-direction: column; justify-content: center;">
                        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 20px 18px; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.06);">
                            <div style="display: inline-flex; align-items: center; gap: 6px; background: #ccfbf1; color: #0f766e; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; margin-bottom: 10px;">
                                Kết nối Tawk.to Live 24/7
                            </div>
                            <div style="font-weight: 700; font-size: 16px; color: #0f172a; margin-bottom: 6px; line-height: 1.35;">Chào mừng Quý khách đến với Du Thuyền Việt</div>
                            <div style="font-size: 12.5px; color: #64748b; margin-bottom: 16px; line-height: 1.5;">Vui lòng nhập <strong>Họ và tên</strong> cùng <strong>Email</strong> để hệ thống đồng bộ hồ sơ sang Tawk.to và kết nối chuyên viên tư vấn ngay lập tức.</div>
                            <form id="dtvGuestIdentityForm" style="display: flex; flex-direction: column; gap: 10px;">
                                <div>
                                    <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">Họ và tên *</label>
                                    <input id="dtvGuestNameInput" type="text" placeholder="VD: Nguyễn Minh Anh" required style="width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 13px; outline: none; transition: all 0.2s;">
                                </div>
                                <div>
                                    <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">Email liên hệ *</label>
                                    <input id="dtvGuestEmailInput" type="email" placeholder="VD: minhanh@gmail.com" required style="width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 13px; outline: none; transition: all 0.2s;">
                                </div>
                                <div id="dtvGuestErrBox" style="display: none; font-size: 12px; color: #dc2626; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 7px 10px; font-weight: 600;"></div>
                                <button type="submit" id="dtvGuestSubmitBtn" style="margin-top: 4px; background: linear-gradient(135deg, #0f766e 0%, #0284c7 100%); color: #ffffff; border: none; border-radius: 10px; padding: 11px 14px; font-size: 13.5px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 20px rgba(15, 118, 110, 0.28);">Bắt đầu chat trên Tawk.to &rarr;</button>
                            </form>
                        </div>
                    </div>

                    <!-- DEFAULT TAWK.TO LIVE PANEL -->
                    <div id="dtvTawkIframePanelWrap" style="display: none; flex: 1; flex-direction: column; min-height: 0; background: #ffffff; position: relative;">
                        <div id="dtvTawkLoader" style="position: absolute; inset: 0; background: #f8fafc; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; z-index: 2;">
                            <div style="width: 30px; height: 30px; border: 3px solid #ccfbf1; border-top-color: #0f766e; border-radius: 50%; animation: dtvSpin 0.8s linear infinite;"></div>
                            <div style="font-size: 12.5px; font-weight: 600; color: #475569;">Đang kết nối khung chat Tawk.to...</div>
                        </div>
                        <iframe id="dtv-tawk-fallback-iframe" title="Tawk.to Live Chat" style="width: 100%; flex: 1; border: none; background: #ffffff;" allow="microphone; camera"></iframe>
                    </div>

                    <!-- SECONDARY INTERNAL BRIDGE PANEL -->
                    <div id="dtvBridgeBodyWrap" style="display: none; flex-direction: column; flex: 1; min-height: 0; background: #f8fafc;">
                        <div id="dtvUnifiedMessages" style="flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px;"></div>

                        <div id="dtvQuickPromptBar" style="padding: 6px 10px; background: #ffffff; border-top: 1px solid #e2e8f0; display: flex; gap: 6px; overflow-x: auto; flex-shrink: 0;">
                            ${QUICK_PROMPTS.map(q => `<button type="button" class="dtv-quick-chip" data-q="${escapeHtml(q)}" style="white-space: nowrap; border: 1px solid #99f6e4; background: #f0fdfa; color: #0f766e; border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 600; cursor: pointer; flex-shrink: 0;">${escapeHtml(q)}</button>`).join('')}
                        </div>

                        <div id="dtvBridgeErrorBar" style="display: none; padding: 5px 12px; background: #fef2f2; color: #b91c1c; font-size: 11.5px; border-top: 1px solid #fecaca; flex-shrink: 0;"></div>

                        <form id="dtvUnifiedSendForm" style="padding: 10px 12px; background: #ffffff; border-top: 1px solid #e2e8f0; display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
                            <input id="dtvUnifiedMsgInput" type="text" placeholder="Nhập câu hỏi cần tư vấn..." autocomplete="off" style="flex: 1; min-width: 0; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 999px; font-size: 13px; outline: none;">
                            <button type="submit" id="dtvUnifiedSendBtn" title="Gửi tin nhắn" style="width: 36px; height: 36px; padding: 0 !important; margin: 0 !important; line-height: 0; border: none; border-radius: 50%; background: #0f766e; color: #ffffff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;pointer-events:none;"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </button>
                        </form>
                    </div>
                `;
                document.body.appendChild(panel);

                const closePanelBtn = document.getElementById('dtv-tawk-fallback-close');
                const tabBridge = document.getElementById('dtvTabBridge');
                const tabTawk = document.getElementById('dtvTabTawk');
                const bridgeWrap = document.getElementById('dtvBridgeBodyWrap');
                const tawkWrap = document.getElementById('dtvTawkIframePanelWrap');
                const tawkLoader = document.getElementById('dtvTawkLoader');
                const tawkIframe = document.getElementById('dtv-tawk-fallback-iframe');
                const tawkPopoutLink = document.getElementById('dtvTawkPopoutLink');
                const guestForm = document.getElementById('dtvGuestIdentityForm');
                const guestNameInput = document.getElementById('dtvGuestNameInput');
                const guestEmailInput = document.getElementById('dtvGuestEmailInput');
                const guestErrBox = document.getElementById('dtvGuestErrBox');
                const btnResetGuest = document.getElementById('dtvBtnResetGuest');
                const sendForm = document.getElementById('dtvUnifiedSendForm');
                const msgInput = document.getElementById('dtvUnifiedMsgInput');
                const sendBtn = document.getElementById('dtvUnifiedSendBtn');

                let lastLoadedTawkIdentityKey = '';

                if (tawkIframe && tawkLoader) {
                    tawkIframe.addEventListener('load', () => {
                        tawkLoader.style.display = 'none';
                    });
                }

                function buildTawkDirectUrl(identity) {
                    const params = new URLSearchParams();
                    if (identity && identity.name) params.set('name', identity.name);
                    if (identity && identity.email) params.set('email', identity.email);
                    const qs = params.toString();
                    return qs ? `${TAWK_DIRECT_URL}?${qs}` : TAWK_DIRECT_URL;
                }

                function applyTabVisuals(mode) {
                    if (mode === 'tawk') {
                        tabTawk.style.background = '#0f766e';
                        tabTawk.style.color = '#ffffff';
                        tabTawk.style.fontWeight = '700';
                        tabBridge.style.background = 'transparent';
                        tabBridge.style.color = '#475569';
                        tabBridge.style.fontWeight = '600';
                    } else {
                        tabBridge.style.background = '#0f766e';
                        tabBridge.style.color = '#ffffff';
                        tabBridge.style.fontWeight = '700';
                        tabTawk.style.background = 'transparent';
                        tabTawk.style.color = '#475569';
                        tabTawk.style.fontWeight = '600';
                    }
                }

                function switchChannel(mode) {
                    activeChannel = mode === 'bridge' ? 'bridge' : 'tawk';
                    applyTabVisuals(activeChannel);

                    const snap = bridge.getState();
                    const isVerified = !!(snap.identity && snap.identity.isVerified);
                    if (!isVerified) {
                        bridgeWrap.style.display = 'none';
                        tawkWrap.style.display = 'none';
                        if (guestErrBox && mode === 'tawk') {
                            guestErrBox.style.display = 'none';
                        }
                        if (guestNameInput) guestNameInput.focus();
                        return;
                    }

                    if (activeChannel === 'tawk') {
                        bridgeWrap.style.display = 'none';
                        tawkWrap.style.display = 'flex';
                        bridge.syncTawkAttributes();
                        const directUrl = buildTawkDirectUrl(snap.identity);
                        if (tawkPopoutLink) tawkPopoutLink.href = directUrl;
                        const idKey = `${snap.identity.name || ''}|${snap.identity.email || ''}`;
                        if (tawkIframe && (!tawkIframe.getAttribute('src') || lastLoadedTawkIdentityKey !== idKey)) {
                            lastLoadedTawkIdentityKey = idKey;
                            if (tawkLoader) tawkLoader.style.display = 'flex';
                            tawkIframe.setAttribute('src', directUrl);
                        }
                    } else {
                        tawkWrap.style.display = 'none';
                        bridgeWrap.style.display = 'flex';
                    }
                }

                tabBridge.addEventListener('click', () => switchChannel('bridge'));
                tabTawk.addEventListener('click', () => switchChannel('tawk'));

                closePanelBtn.addEventListener('click', () => {
                    panel.style.display = 'none';
                    if (dock) dock.style.display = 'flex';
                    const fbBtn = document.getElementById('dtv-tawk-fallback-btn');
                    if (fbBtn) fbBtn.style.display = 'inline-flex';
                });

                guestForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    guestErrBox.style.display = 'none';
                    const r = await bridge.submitGuestInfo(guestNameInput.value, guestEmailInput.value);
                    if (!r.ok && r.error) {
                        guestErrBox.textContent = r.error;
                        guestErrBox.style.display = 'block';
                        return;
                    }
                    bridge.syncTawkAttributes();
                    if ((activeChannel || 'tawk') === 'tawk' && launchNativeTawkWithIdentity(dock)) {
                        return;
                    }
                    switchChannel(activeChannel || 'tawk');
                });

                btnResetGuest.addEventListener('click', () => {
                    lastLoadedTawkIdentityKey = '';
                    if (tawkIframe) tawkIframe.removeAttribute('src');
                    bridge.resetGuestInfo();
                });

                sendForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const snap = bridge.getState();
                    if (!snap.identity || !snap.identity.isVerified) {
                        bridge.emitNeedsIdentity();
                        if (guestNameInput) guestNameInput.focus();
                        return;
                    }
                    const text = msgInput.value.trim();
                    if (!text) return;
                    const res = await bridge.sendCustomerMessage(text);
                    if (res.ok) {
                        msgInput.value = '';
                    }
                });

                panel.querySelectorAll('.dtv-quick-chip').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const q = btn.getAttribute('data-q') || '';
                        if (!q) return;
                        const snap = bridge.getState();
                        if (!snap.identity.isVerified) {
                            bridge.emitNeedsIdentity();
                            if (guestNameInput) guestNameInput.focus();
                            return;
                        }
                        await bridge.sendCustomerMessage(q);
                    });
                });

                function renderBridgeState(snap) {
                    const staffNameEl = document.getElementById('dtvUnifiedStaffName');
                    const staffRoleEl = document.getElementById('dtvUnifiedStaffRole');
                    const staffAvatarEl = document.getElementById('dtvUnifiedStaffAvatar');
                    const idBar = document.getElementById('dtvIdentityBar');
                    const idLabel = document.getElementById('dtvIdentityLabel');
                    const guestWrap = document.getElementById('dtvGuestFormWrap');
                    const msgListEl = document.getElementById('dtvUnifiedMessages');
                    const errBar = document.getElementById('dtvBridgeErrorBar');
                    const isVerified = !!(snap.identity && snap.identity.isVerified);

                    if (staffNameEl) {
                        staffNameEl.textContent = (snap.assignedStaff && snap.assignedStaff.name) || 'Du Thuyền Việt';
                    }
                    if (staffRoleEl) {
                        staffRoleEl.textContent = (snap.assignedStaff && snap.assignedStaff.role) || 'Chuyên viên hỗ trợ';
                    }
                    if (staffAvatarEl) {
                        staffAvatarEl.src = resolveAssetUrl(snap.assignedStaff && snap.assignedStaff.avatar);
                    }

                    if (isVerified) {
                        guestWrap.style.display = 'none';
                        idBar.style.display = 'flex';
                        idLabel.textContent = snap.identity.name || snap.identity.email || '';
                        idLabel.title = `${snap.identity.name} · ${snap.identity.email}`;
                        btnResetGuest.style.display = snap.identity.isLoggedIn ? 'none' : 'inline-block';
                        if (msgInput) {
                            msgInput.disabled = false;
                            msgInput.placeholder = 'Nhập câu hỏi cần tư vấn...';
                            msgInput.style.background = '#ffffff';
                        }
                        if (sendBtn) {
                            sendBtn.disabled = false;
                            sendBtn.style.opacity = '1';
                            sendBtn.style.cursor = 'pointer';
                        }
                        switchChannel(activeChannel || 'tawk');
                    } else {
                        idBar.style.display = 'none';
                        bridgeWrap.style.display = 'none';
                        tawkWrap.style.display = 'none';
                        guestWrap.style.display = 'flex';
                        applyTabVisuals(activeChannel || 'tawk');
                        if (guestNameInput && !guestNameInput.value && snap.identity && snap.identity.name) {
                            guestNameInput.value = snap.identity.name;
                        }
                        if (guestEmailInput && !guestEmailInput.value && snap.identity && snap.identity.email) {
                            guestEmailInput.value = snap.identity.email;
                        }
                        if (msgInput) {
                            msgInput.disabled = true;
                            msgInput.placeholder = 'Nhập Họ tên & Email ở trên để mở chat...';
                            msgInput.style.background = '#f1f5f9';
                        }
                        if (sendBtn) {
                            sendBtn.disabled = true;
                            sendBtn.style.opacity = '0.5';
                            sendBtn.style.cursor = 'not-allowed';
                        }
                    }

                    if (errBar) {
                        if (snap.error) {
                            errBar.textContent = snap.error;
                            errBar.style.display = 'block';
                        } else {
                            errBar.style.display = 'none';
                        }
                    }

                    if (msgListEl) {
                        const msgs = Array.isArray(snap.messages) ? snap.messages : [];
                        if (msgs.length === 0) {
                            msgListEl.innerHTML = `
                                <div style="align-self: flex-start; max-width: 90%; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 4px 14px 14px 14px; padding: 10px 12px; font-size: 12.8px; line-height: 1.5; color: #1e293b; box-shadow: 0 1px 4px rgba(15,23,42,0.06);">
                                    <div style="font-weight: 700; color: #0f766e; margin-bottom: 3px;">Kính chào Quý khách</div>
                                    Quý khách vui lòng gửi câu hỏi hoặc chọn chủ đề gợi ý bên dưới để chuyên viên tư vấn Du Thuyền Việt hỗ trợ kịp thời.
                                </div>
                            `;
                        } else {
                            msgListEl.innerHTML = msgs.map(m => {
                                const isCustomer = m.senderType === 'Customer';
                                const timeTxt = formatVnTime(m.sentAt);
                                if (isCustomer) {
                                    return `
                                        <div style="align-self: flex-end; max-width: 85%; display: flex; flex-direction: column; align-items: flex-end;">
                                            <div style="background: #0f766e; color: #ffffff; border-radius: 14px 14px 4px 14px; padding: 9px 12px; font-size: 12.8px; line-height: 1.45; word-break: break-word; box-shadow: 0 2px 6px rgba(15,118,110,0.18);">${escapeHtml(m.messageText)}</div>
                                            ${timeTxt ? `<div style="font-size: 10px; color: #64748b; margin-top: 3px; padding-right: 4px;">${escapeHtml(timeTxt)}</div>` : ''}
                                        </div>
                                    `;
                                }
                                const av = resolveAssetUrl(m.senderAvatar || (snap.assignedStaff && snap.assignedStaff.avatar));
                                const roleLabel = m.senderRole || (snap.assignedStaff && snap.assignedStaff.role) || 'Chuyên viên hỗ trợ';
                                return `
                                    <div style="align-self: flex-start; max-width: 90%; display: flex; align-items: flex-start; gap: 8px;">
                                        <img src="${escapeHtml(av)}" alt="CSKH" style="width: 28px; height: 28px; border-radius: 50%; object-fit: cover; border: 1.5px solid #2dd4bf; background: #f0fdfa; flex-shrink: 0; margin-top: 2px;">
                                        <div style="min-width: 0;">
                                            <div style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-bottom: 3px;">
                                                <span style="font-weight: 700; font-size: 11.5px; color: #0f172a;">${escapeHtml(m.senderName || (snap.assignedStaff && snap.assignedStaff.name) || 'Chuyên viên hỗ trợ')}</span>
                                                <span style="font-size: 10px; font-weight: 600; color: #0f766e; background: #ccfbf1; padding: 1px 6px; border-radius: 999px;">${escapeHtml(roleLabel)}</span>
                                            </div>
                                            <div style="background: #ffffff; color: #1e293b; border: 1px solid #cbd5e1; border-radius: 4px 14px 14px 14px; padding: 9px 12px; font-size: 12.8px; line-height: 1.45; word-break: break-word; box-shadow: 0 1px 4px rgba(15,23,42,0.06);">${escapeHtml(m.messageText)}</div>
                                            ${timeTxt ? `<div style="font-size: 10px; color: #64748b; margin-top: 3px; padding-left: 2px;">${escapeHtml(timeTxt)}</div>` : ''}
                                        </div>
                                    </div>
                                `;
                            }).join('');
                        }

                        if (msgs.length !== prevRenderedMsgCount) {
                            prevRenderedMsgCount = msgs.length;
                            msgListEl.scrollTop = msgListEl.scrollHeight;
                        }
                    }
                }

                bridge.subscribe(renderBridgeState);
            }

            panel.style.display = 'flex';
            if (dock) dock.style.display = 'none';
            const fbBtn = document.getElementById('dtv-tawk-fallback-btn');
            if (fbBtn) fbBtn.style.display = 'none';
            updateTawkSyncBadge();
            bridge.refreshIdentity();
            bridge.pollMessages();
        }

        function launchNativeTawkWithIdentity(dock) {
            if (!isTawkSynced || !window.Tawk_API || typeof window.Tawk_API.maximize !== 'function') {
                return false;
            }
            const snap = bridge.getState();
            if (!snap.identity || !snap.identity.isVerified) return false;

            const panel = document.getElementById('dtv-tawk-fallback-panel');
            if (panel) panel.style.display = 'none';
            if (dock) dock.style.display = 'none';
            const fbBtn = document.getElementById('dtv-tawk-fallback-btn');
            if (fbBtn) fbBtn.style.display = 'none';

            // Đồng bộ Tên + Email vào phiên widget JS Tawk.to gốc trước khi mở khung chat
            bridge.syncTawkAttributes();
            if (typeof window.Tawk_API.showWidget === 'function') {
                window.Tawk_API.showWidget();
            }
            setTimeout(() => {
                bridge.syncTawkAttributes();
                if (window.Tawk_API && typeof window.Tawk_API.maximize === 'function') {
                    window.Tawk_API.maximize();
                }
            }, 120);
            return true;
        }

        function openPreferredTawkChat(dock) {
            const snap = bridge.getState();
            if (snap.identity && snap.identity.isVerified && launchNativeTawkWithIdentity(dock)) {
                return;
            }
            openTawkFallbackPanel(dock);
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
                bubble.innerHTML = '<div style="font-weight:700; color:#0f766e; margin-bottom:3px; display:flex; align-items:center; gap:6px;"><img src="/images/icons/review-chat.png" alt="" style="width:15px; height:15px; object-fit:contain;"><span>Hỗ Trợ Trực Tuyến 24/7</span></div><div style="color:#334155;">Tư vấn đặt Du thuyền và Khách sạn Vịnh Hạ Long. Nhấn để bắt đầu trò chuyện.</div>';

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
                    openPreferredTawkChat(dock);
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

            // Nút chat chính hợp nhất (mặc định mở thẳng Tawk.to Live + giao diện Du Thuyền Việt 5 sao)
            const fallbackBtn = document.createElement('button');
            fallbackBtn.id = 'dtv-tawk-fallback-btn';
            fallbackBtn.type = 'button';
            fallbackBtn.title = 'Chat trực tiếp 24/7 (Tawk.to Live)';
            fallbackBtn.setAttribute('aria-label', 'Mở khung chat Tawk.to Live');
            fallbackBtn.style.cssText = 'position: fixed; bottom: 20px; right: 20px; width: 58px; height: 58px; padding: 0 !important; margin: 0 !important; line-height: 0; border: 2px solid rgba(255,255,255,0.35); border-radius: 50%; background: linear-gradient(135deg, #042f2e 0%, #0f766e 55%, #0284c7 100%); color: #ffffff; cursor: pointer; z-index: 999991; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 12px 30px rgba(15, 118, 110, 0.45); transition: transform 0.2s ease, box-shadow 0.2s ease;';
            fallbackBtn.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:0 !important;pointer-events:none;"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><span style="position:absolute; top:2px; right:2px; width:12px; height:12px; border-radius:50%; background:#4ade80; border:2px solid #ffffff; box-shadow:0 0 8px rgba(74,222,128,0.85); pointer-events:none;"></span>';
            fallbackBtn.addEventListener('mouseenter', () => {
                fallbackBtn.style.transform = 'scale(1.07)';
                fallbackBtn.style.boxShadow = '0 14px 34px rgba(15, 118, 110, 0.56)';
            });
            fallbackBtn.addEventListener('mouseleave', () => {
                fallbackBtn.style.transform = 'scale(1)';
                fallbackBtn.style.boxShadow = '0 12px 30px rgba(15, 118, 110, 0.45)';
            });
            fallbackBtn.addEventListener('click', () => {
                openPreferredTawkChat(dock);
            });
            document.body.appendChild(fallbackBtn);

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
                if (window.Tawk_API && typeof window.Tawk_API.hideWidget === 'function') {
                    window.Tawk_API.hideWidget();
                }
                dock.style.display = 'flex';
                fallbackBtn.style.display = 'inline-flex';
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
