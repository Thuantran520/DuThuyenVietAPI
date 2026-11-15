// @ts-nocheck
document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('auth_token');
    let staffName = 'Chuyên viên hỗ trợ';
    let staffProfile = {
        name: 'Chuyên viên hỗ trợ',
        role: 'Chuyên viên hỗ trợ',
        avatar: '/images/icons/staff.png'
    };

    function mapRoleTitle(roles) {
        const arr = Array.isArray(roles) ? roles : (roles ? [roles] : []);
        const upper = arr.map(r => String(r || '').toUpperCase());
        if (upper.includes('ADMIN')) return 'Quản trị viên';
        if (upper.includes('MANAGER')) return 'Quản lý tư vấn';
        if (upper.includes('STAFF')) return 'Chuyên viên tư vấn';
        return 'Chuyên viên hỗ trợ';
    }

    function renderStaffProfileBadge() {
        const box = document.getElementById('staffProfileBox');
        const avatarEl = document.getElementById('staffProfileAvatar');
        const nameEl = document.getElementById('staffProfileName');
        const roleEl = document.getElementById('staffProfileRole');
        if (!box) return;
        box.style.display = 'inline-flex';
        if (avatarEl) avatarEl.src = staffProfile.avatar || '/images/icons/staff.png';
        if (nameEl) nameEl.innerText = staffProfile.name || staffName;
        if (roleEl) roleEl.innerText = staffProfile.role || 'Chuyên viên hỗ trợ';
    }

    try {
        if (token) {
            const base64Url = token.split('.')[1] || '';
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, '=');
            const jsonStr = decodeURIComponent(escape(atob(padded)));
            const p = JSON.parse(jsonStr);
            staffName = p.fullname
                || p.unique_name
                || p.name
                || p['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name']
                || 'Chuyên viên hỗ trợ';
            const jwtRoles = p.role || p['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];
            staffProfile.name = staffName;
            staffProfile.role = mapRoleTitle(jwtRoles);
            renderStaffProfileBadge();
        }
    } catch {}

    // Fetch full profile (name, role, avatar) from server so staff messages & header carry real staff profile
    if (token) {
        fetch('/api/Account/profile', {
            headers: { 'Authorization': 'Bearer ' + token }
        })
        .then(r => r.ok ? r.json() : null)
        .then(profile => {
            if (profile) {
                staffName = profile.fullName || profile.userName || staffName;
                staffProfile = {
                    name: staffName,
                    role: mapRoleTitle(profile.roles),
                    avatar: profile.avatarUrl || '/images/icons/staff.png'
                };
                renderStaffProfileBadge();
            }
        })
        .catch(() => {});
    }

    const conversationList = document.getElementById('conversationList');
    const chatSearch = document.getElementById('chatSearch');
    const filterBtns = document.querySelectorAll('.chat-filter-btn');

    const chatHeader = document.getElementById('chatHeader');
    const chatEmptyState = document.getElementById('chatEmptyState');
    const chatMessages = document.getElementById('chatMessages');
    const chatInputBar = document.getElementById('chatInputBar');
    const chatInput = document.getElementById('chatInput');
    const btnSendMsg = document.getElementById('btnSendMsg');

    const activeCustomerName = document.getElementById('activeCustomerName');
    const activeCustomerStatus = document.getElementById('activeCustomerStatus');
    const countdownBox = document.getElementById('countdownBox');
    const countdownTimer = document.getElementById('countdownTimer');
    const btnMarkResolved = document.getElementById('btnMarkResolved');

    let allConversations = [];
    let currentFilter = 'all';
    let currentConversationId = null;
    let countdownInterval = null;
    let pollInterval = null;
    let isSending = false;
    let lastRenderedSignature = '';
    const initialConvIdParam = parseInt(new URLSearchParams(window.location.search).get('convId') || '0', 10);
    let initialConvHandled = false;

    // Filter switching
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderConversations();
        });
    });

    if (chatSearch) {
        chatSearch.addEventListener('input', () => {
            renderConversations();
        });
    }

    // Load Conversations
    window.loadConversations = async function(isSilent = false) {
        if (!conversationList) return;
        if (!token) {
            conversationList.innerHTML = `<div style="text-align: center; padding: 40px 20px; color: #ef4444; font-size: 13px;">Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.</div>`;
            return;
        }
        try {
            const res = await fetch('/api/Chat/Admin/Conversations', {
                headers: { 'Authorization': 'Bearer ' + token }
            });
            if (!res.ok) {
                if (!isSilent) {
                    const errMsg = (res.status === 401 || res.status === 403)
                        ? 'Bạn không có quyền hoặc phiên đăng nhập đã hết hạn.'
                        : 'Không thể tải danh sách cuộc trò chuyện.';
                    conversationList.innerHTML = `<div style="text-align: center; padding: 40px 20px; color: #ef4444; font-size: 13px;">${errMsg}</div>`;
                }
                return;
            }

            allConversations = await res.json();
            renderConversations();

            if (!initialConvHandled && initialConvIdParam > 0) {
                initialConvHandled = true;
                if (allConversations.some(c => c.conversationId === initialConvIdParam)) {
                    await window.selectConversation(initialConvIdParam);
                    return;
                }
            }

            // If an active conversation is open, refresh its messages too
            if (currentConversationId) {
                const activeConv = allConversations.find(c => c.conversationId === currentConversationId);
                if (activeConv) {
                    updateHeaderStatus(activeConv);
                }
                loadMessages(currentConversationId, isSilent);
            }
        } catch (e) {
            console.warn('Error loading conversations:', e);
        }
    };

    function formatTime(iso) {
        if (!iso) return '';
        try {
            let val = iso;
            if (typeof val === 'string') {
                val = val.trim();
                if (/^\d{4}-\d{2}-\d{2}T/.test(val) && !/Z$/i.test(val) && !/[+-]\d{2}:?\d{2}$/.test(val)) {
                    val += 'Z';
                }
            }
            const d = new Date(val);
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

    function renderConversations() {
        if (!conversationList) return;
        const query = chatSearch ? chatSearch.value.trim().toLowerCase() : '';
        let filtered = allConversations;

        if (currentFilter !== 'all') {
            filtered = filtered.filter(c => c.status.toLowerCase() === currentFilter.toLowerCase());
        }

        if (query) {
            filtered = filtered.filter(c => 
                (c.customerName && c.customerName.toLowerCase().includes(query)) ||
                (c.customerEmail && c.customerEmail.toLowerCase().includes(query)) ||
                (c.assignedStaffName && c.assignedStaffName.toLowerCase().includes(query)) ||
                (c.lastMessageSnippet && c.lastMessageSnippet.toLowerCase().includes(query))
            );
        }

        if (filtered.length === 0) {
            conversationList.innerHTML = `
                <div style="text-align: center; padding: 40px 20px; color: #94a3b8; font-size: 13px;">
                    Không tìm thấy cuộc trò chuyện nào.
                </div>
            `;
            return;
        }

        conversationList.innerHTML = filtered.map(c => {
            const isActive = c.conversationId === currentConversationId;
            let statusBadge = '<span class="status-badge-chat badge-open">Chờ hỗ trợ</span>';
            if (c.status === 'StaffReplied') {
                statusBadge = '<span class="status-badge-chat badge-staff">Đã trả lời (5p)</span>';
            } else if (c.status === 'Resolved') {
                statusBadge = '<span class="status-badge-chat badge-resolved">Đã giải quyết</span>';
            }

            const timeStr = formatTime(c.lastMessageAt);

            const staffAvatar = escapeHtml(c.assignedStaffAvatar || '/images/icons/staff.png');
            const staffLabel = c.assignedStaffName
                ? `${escapeHtml(c.assignedStaffName)} (${escapeHtml(c.assignedStaffRole || 'Chuyên viên hỗ trợ')})`
                : 'Chưa phân công';

            return `
                <div class="conversation-item ${isActive ? 'active' : ''}" onclick="window.selectConversation(${c.conversationId})">
                    <div class="conv-top-row">
                        <span class="conv-name">
                            ${escapeHtml(c.customerName || 'Khách hàng')}
                            ${c.unreadStaffCount > 0 ? `<span class="unread-badge">${c.unreadStaffCount}</span>` : ''}
                        </span>
                        <span class="conv-time">${timeStr}</span>
                    </div>
                    <div style="font-size: 11.5px; color: #64748b; margin-bottom: 3px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px;">
                        ${c.customerEmail ? `<span style="color:#0284c7;"><img src="/images/icons/envelope.png" class="app-icon-sm" alt=""> ${escapeHtml(c.customerEmail)}</span> · ` : ''}
                        <span style="color: #0f766e; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><img src="${staffAvatar}" style="width:15px;height:15px;border-radius:50%;object-fit:cover;" alt=""> ${staffLabel}</span>
                    </div>
                    <div class="conv-snippet">${escapeHtml(c.lastMessageSnippet || 'Chưa có tin nhắn...')}</div>
                    <div style="margin-top: 6px; display: flex; justify-content: space-between; align-items: center;">
                        <div>${statusBadge}</div>
                        ${c.rating ? `<span style="font-size: 11px; font-weight: 700; color: #b45309; background: #fef3c7; border: 1px solid #fde68a; padding: 1px 6px; border-radius: 4px; display: inline-flex; align-items: center; gap: 3px;"><img src="/images/icons/rating-star.png" class="app-icon-sm" alt=""> ${c.rating}/5</span>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    // Select conversation
    window.selectConversation = async (conversationId) => {
        currentConversationId = conversationId;
        const conv = allConversations.find(c => c.conversationId === conversationId);
        if (!conv) return;

        chatEmptyState.style.display = 'none';
        chatHeader.style.display = 'flex';
        chatMessages.style.display = 'flex';
        chatInputBar.style.display = 'flex';

        activeCustomerName.innerHTML = `
            ${escapeHtml(conv.customerName || 'Khách hàng')}
            ${conv.customerEmail ? `<span style="font-size: 12.5px; font-weight: 400; color: #64748b; margin-left: 8px;">(Email: ${escapeHtml(conv.customerEmail)})</span>` : ''}
        `;
        updateHeaderStatus(conv);

        // Mark as read on backend
        fetch(`/api/Chat/MarkAsRead/${conversationId}?viewerType=Staff`, {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token }
        });

        renderConversations();
        await loadMessages(conversationId, false);
    };

    function updateHeaderStatus(conv) {
        if (conv.status === 'Resolved') {
            activeCustomerStatus.innerHTML = `
                <span style="color: #15803d; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><img src="/images/icons/check.png" class="app-icon-sm" alt=""> Đã giải quyết ${conv.resolvedBy ? `bởi ${escapeHtml(conv.resolvedBy)}` : ''}</span>
                ${conv.rating ? `<span style="margin-left: 10px; color: #b45309; font-weight: 700; background: #fef3c7; padding: 2px 8px; border-radius: 4px; display: inline-flex; align-items: center; gap: 4px;"><img src="/images/icons/rating-star.png" class="app-icon-sm" alt=""> Đánh giá: ${conv.rating}/5 ${conv.ratingComment ? `(${escapeHtml(conv.ratingComment)})` : ''}</span>` : '<span style="margin-left: 8px; color: #94a3b8; font-size: 12px;">(Khách chưa đánh giá)</span>'}
            `;
            btnMarkResolved.style.display = 'none';
            countdownBox.style.display = 'none';
            if (countdownInterval) clearInterval(countdownInterval);
        } else if (conv.status === 'StaffReplied') {
            const staffAvatar = escapeHtml(conv.assignedStaffAvatar || '/images/icons/staff.png');
            const staffDisplay = escapeHtml(conv.assignedStaffName || staffProfile.name || staffName);
            const staffRoleDisplay = escapeHtml(conv.assignedStaffRole || staffProfile.role || 'Chuyên viên hỗ trợ');
            activeCustomerStatus.innerHTML = `
                <span style="color: #0369a1; font-weight: 600; display: inline-flex; align-items: center; gap: 5px;"><img src="${staffAvatar}" style="width:18px;height:18px;border-radius:50%;object-fit:cover;border:1px solid #38bdf8;" alt=""> Phụ trách: <strong>${staffDisplay}</strong> <span style="font-size:11px;background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:999px;">${staffRoleDisplay}</span></span>
                <span style="color: #64748b; font-size: 12px; margin-left: 8px;">· Đang chờ khách phản hồi</span>
            `;
            btnMarkResolved.style.display = 'inline-flex';
            countdownBox.style.display = 'inline-flex';
            startCountdown(conv.autoResolveRemainingSeconds);
        } else {
            activeCustomerStatus.innerHTML = `
                <span style="color: #b45309; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><img src="/images/icons/pending-hourglass.png" class="app-icon-sm" alt=""> Khách đang chờ tư vấn</span>
                <span style="color: #0f766e; font-size: 12px; margin-left: 8px;">(Hồ sơ của bạn: <strong>${escapeHtml(staffProfile.name)}</strong> · ${escapeHtml(staffProfile.role)} sẽ được gắn khi phản hồi)</span>
            `;
            btnMarkResolved.style.display = 'inline-flex';
            countdownBox.style.display = 'none';
            if (countdownInterval) clearInterval(countdownInterval);
        }
    }

    // Countdown 5 minutes timer
    function startCountdown(initialSeconds) {
        if (countdownInterval) clearInterval(countdownInterval);
        if (initialSeconds === null || initialSeconds === undefined) {
            countdownBox.style.display = 'none';
            return;
        }

        let remaining = Math.max(0, initialSeconds);

        const tick = () => {
            const m = Math.floor(remaining / 60);
            const s = remaining % 60;
            countdownTimer.innerText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;

            if (remaining <= 0) {
                clearInterval(countdownInterval);
                window.loadConversations(true);
            }
            remaining--;
        };

        tick();
        countdownInterval = setInterval(tick, 1000);
    }

    // Load messages
    async function loadMessages(conversationId, isSilent = false) {
        try {
            const res = await fetch(`/api/Chat/Messages/${conversationId}`, {
                headers: { 'Authorization': 'Bearer ' + token }
            });
            if (!res.ok) return;

            const data = await res.json();
            const messages = data.messages || [];
            const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
            const signature = `${conversationId}:${data.status || ''}:${data.assignedStaffName || ''}:${messages.length}:${lastMsg ? lastMsg.messageId : 0}`;
            if (isSilent && signature === lastRenderedSignature) {
                return;
            }
            lastRenderedSignature = signature;

            const isScrolledToBottom = chatMessages.scrollHeight - chatMessages.clientHeight <= chatMessages.scrollTop + 50;

            chatMessages.innerHTML = messages.map(m => {
                const isStaff = m.senderType === 'Staff';
                const time = formatTime(m.sentAt);

                if (m.senderName === 'Hệ Thống') {
                    return `
                        <div class="message-bubble system">
                            ${escapeHtml(m.messageText)}
                        </div>
                    `;
                }

                const avatarSrc = escapeHtml(m.senderAvatar || data.assignedStaffAvatar || '/images/icons/staff.png');
                const roleBadge = isStaff && m.senderRole
                    ? `<span style="font-size: 10px; font-weight: 600; background: rgba(255,255,255,0.22); padding: 1px 6px; border-radius: 999px; margin-left: 4px;">${escapeHtml(m.senderRole)}</span>`
                    : '';

                return `
                    <div class="message-bubble ${isStaff ? 'staff' : 'customer'}">
                        <div style="font-size: 11px; font-weight: 700; margin-bottom: 3px; opacity: 0.95; display: flex; align-items: center; gap: 5px; flex-wrap: wrap;">
                            ${isStaff ? `<img src="${avatarSrc}" style="width: 18px; height: 18px; border-radius: 50%; object-fit: cover; border: 1px solid rgba(255,255,255,0.7); background: #ffffff;" alt="">` : `<img src="/images/icons/user.png" class="app-icon-sm" alt="">`}
                            <span>${escapeHtml(m.senderName)}</span>
                            ${roleBadge}
                        </div>
                        <div>${escapeHtml(m.messageText)}</div>
                        <div class="msg-meta">${time}</div>
                    </div>
                `;
            }).join('');

            if (!isSilent || isScrolledToBottom) {
                chatMessages.scrollTop = chatMessages.scrollHeight;
            }
        } catch (e) {
            console.warn('Error loading messages:', e);
        }
    }

    function escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.innerText = text;
        return div.innerHTML;
    }

    // Send Message
    async function handleSendMessage() {
        const text = chatInput.value.trim();
        if (!text || !currentConversationId || isSending) return;

        isSending = true;
        if (btnSendMsg) btnSendMsg.disabled = true;
        chatInput.value = '';

        try {
            const res = await fetch('/api/Chat/SendMessage', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer ' + token,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    conversationId: currentConversationId,
                    senderType: 'Staff',
                    senderName: staffName,
                    messageText: text
                })
            });

            if (res.ok) {
                await loadMessages(currentConversationId, false);
                await window.loadConversations(true);
            } else {
                chatInput.value = text;
                let errMsg = 'Không thể gửi tin nhắn.';
                try {
                    const errData = await res.json();
                    if (errData && errData.message) errMsg = errData.message;
                } catch {}
                Popup.show('Lỗi', errMsg, 'error');
            }
        } catch {
            chatInput.value = text;
            Popup.show('Lỗi', 'Lỗi kết nối máy chủ.', 'error');
        } finally {
            isSending = false;
            if (btnSendMsg) btnSendMsg.disabled = false;
            chatInput.focus();
        }
    }

    if (btnSendMsg) btnSendMsg.addEventListener('click', handleSendMessage);
    if (chatInput) {
        chatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleSendMessage();
            }
        });
    }

    // Mark Resolved
    if (btnMarkResolved) {
        btnMarkResolved.addEventListener('click', async () => {
            if (!currentConversationId) return;

            Popup.confirm('Giải Quyết Cuộc Trò Chuyện', 'Đánh dấu yêu cầu của khách hàng đã được tư vấn giải quyết thành công?', async () => {
                try {
                    const res = await fetch(`/api/Chat/Admin/Resolve/${currentConversationId}`, {
                        method: 'PUT',
                        headers: { 'Authorization': 'Bearer ' + token }
                    });

                    if (res.ok) {
                        Popup.show('Thành công', 'Đã đánh dấu cuộc trò chuyện Giải quyết thành công!', 'success');
                        await window.loadConversations(true);
                    } else {
                        Popup.show('Lỗi', 'Không thể cập nhật trạng thái.', 'error');
                    }
                } catch {
                    Popup.show('Lỗi', 'Lỗi kết nối máy chủ.', 'error');
                }
            });
        });
    }

    // Initial load & Polling every 2.5s
    window.loadConversations();
    pollInterval = setInterval(() => {
        window.loadConversations(true);
    }, 2500);
});
