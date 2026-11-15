// @ts-nocheck
let ledgerRows = [];

function accHeaders() {
    const token = localStorage.getItem('auth_token');
    return {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
}

function fmtMoney(val) {
    return `${Number(val || 0).toLocaleString('vi-VN')} ₫`;
}

function fmtDate(val) {
    if (!val) return '-';
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? '-' : d.toLocaleDateString('vi-VN');
}

function statusLabel(st) {
    const map = {
        Confirmed: 'Đã xác nhận',
        Pending: 'Chờ thanh toán',
        AwaitingConfirmation: 'Chờ đối soát CK',
        Cancelled: 'Đã hủy'
    };
    return map[st] || st || 'Không rõ';
}

document.addEventListener('DOMContentLoaded', async () => {
    await refreshAccountingDashboard();
    await loadPromotionsAccounting();
});

async function refreshAccountingDashboard() {
    await Promise.all([loadSummary(), loadLedger()]);
}

function resetDateFilters() {
    document.getElementById('filterFrom').value = '';
    document.getElementById('filterTo').value = '';
    refreshAccountingDashboard();
}

async function loadSummary() {
    try {
        const from = document.getElementById('filterFrom').value;
        const to = document.getElementById('filterTo').value;
        const params = new URLSearchParams();
        if (from) params.append('from', from);
        if (to) params.append('to', to);

        const res = await fetch(`/api/Accounting/Summary?${params.toString()}`, { headers: accHeaders() });
        if (!res.ok) throw new Error('Không tải được tổng hợp doanh thu');
        const data = await res.json();

        document.getElementById('kpiConfirmedRev').textContent = fmtMoney(data.totalConfirmedRevenue);
        document.getElementById('kpiConfirmedCount').textContent = `${data.confirmedCount || 0} / ${data.totalBookings || 0} đơn xác nhận`;
        document.getElementById('kpiCruiseRev').textContent = fmtMoney(data.cruiseRevenue);
        document.getElementById('kpiHotelRev').textContent = fmtMoney(data.hotelRevenue);
        document.getElementById('kpiPendingRev').textContent = fmtMoney(data.pendingRevenue);
        document.getElementById('kpiPendingCount').textContent = `${data.pendingCount || 0} đơn chờ đối soát`;
        document.getElementById('kpiPromoCount').textContent = `${data.promoUsedOrders || 0}`;
        document.getElementById('kpiCancelledCount').textContent = `${data.cancelledCount || 0} đơn đã hủy`;

        const pmBody = document.getElementById('paymentMethodsBody');
        const methods = data.paymentMethods || [];
        pmBody.innerHTML = methods.length
            ? methods.map(m => `
                <tr>
                    <td style="white-space:nowrap;"><strong>${m.method || 'Khác'}</strong></td>
                    <td style="text-align:right; white-space:nowrap;">${m.transactions || 0}</td>
                    <td style="text-align:right; font-weight:600; color:#0d9488; white-space:nowrap;">${fmtMoney(m.amount)}</td>
                </tr>
            `).join('')
            : '<tr><td colspan="3" style="text-align:center;color:#64748b;">Chưa có dữ liệu giao dịch đã xác nhận.</td></tr>';

        const mtBody = document.getElementById('monthlyTrendBody');
        const trend = data.monthlyTrend || [];
        mtBody.innerHTML = trend.length
            ? trend.map(t => `
                <tr>
                    <td style="white-space:nowrap;"><strong>${t.period}</strong></td>
                    <td style="text-align:right; white-space:nowrap;">${t.orders || 0}</td>
                    <td style="text-align:right; white-space:nowrap;">${fmtMoney(t.cruiseRevenue)}</td>
                    <td style="text-align:right; white-space:nowrap;">${fmtMoney(t.hotelRevenue)}</td>
                    <td style="text-align:right; font-weight:700; color:#0f172a; white-space:nowrap;">${fmtMoney(t.totalRevenue)}</td>
                </tr>
            `).join('')
            : '<tr><td colspan="5" style="text-align:center;color:#64748b;">Chưa có doanh thu theo tháng.</td></tr>';
    } catch (e) {
        console.error(e);
    }
}

async function loadLedger() {
    try {
        const bookingType = document.getElementById('ledgerType').value;
        const status = document.getElementById('ledgerStatus').value;
        const method = document.getElementById('ledgerMethod').value;
        const params = new URLSearchParams({ bookingType, status, method });

        const res = await fetch(`/api/Accounting/Ledger?${params.toString()}`, { headers: accHeaders() });
        if (!res.ok) throw new Error('Không tải được sổ cái giao dịch');
        ledgerRows = await res.json();
        renderLedgerTable();
    } catch (e) {
        console.error(e);
        document.getElementById('ledgerBody').innerHTML = '<tr><td colspan="8" style="text-align:center;color:#dc2626;">Lỗi tải sổ cái giao dịch.</td></tr>';
    }
}

function renderLedgerTable() {
    const q = (document.getElementById('ledgerSearch').value || '').trim().toLowerCase();
    const filtered = ledgerRows.filter(r => {
        if (!q) return true;
        return `${r.bookingCode} ${r.contactName} ${r.contactEmail} ${r.productName}`.toLowerCase().includes(q);
    });

    const tbody = document.getElementById('ledgerBody');
    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#64748b;">Không có giao dịch nào phù hợp bộ lọc.</td></tr>';
        if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'acc-ledger', resetPage: true });
        return;
    }

    tbody.innerHTML = filtered.map(r => {
        const isHotel = r.bookingType === 'Hotel';
        const pm = r.latestPayment;
        const pmHtml = pm
            ? `<div><strong>${pm.paymentMethod}</strong></div><div style="font-size:0.78rem;color:#64748b;">${pm.transactionCode || '-'}</div>`
            : '<span style="color:#94a3b8;">Chưa phát sinh GD</span>';
        const promoHtml = r.promoCode
            ? `<span style="background:#eef2ff;color:#4338ca;padding:3px 9px;border-radius:6px;font-size:0.78rem;font-weight:700;white-space:nowrap;display:inline-block;">${r.promoCode} (-${r.discountPercent}%)</span>`
            : '<span style="color:#94a3b8;white-space:nowrap;">-</span>';

        return `
            <tr>
                <td style="white-space:nowrap;">
                    <strong>${r.bookingCode}</strong>
                    <div style="font-size:0.78rem;color:#64748b;">${fmtDate(r.createdAt)}</div>
                </td>
                <td style="white-space:nowrap;"><span class="badge-type ${isHotel ? 'badge-hotel' : 'badge-cruise'}">${isHotel ? 'Khách sạn' : 'Du thuyền'}</span></td>
                <td>
                    <strong>${r.productName || '-'}</strong>
                    <div style="font-size:0.8rem;color:#64748b;">${r.roomName || '-'} · ${r.numberOfRooms} phòng${r.nights ? ` · ${r.nights} đêm` : ''}</div>
                </td>
                <td>
                    <div>${r.contactName || '-'}</div>
                    <div style="font-size:0.78rem;color:#64748b;white-space:nowrap;">${r.contactPhone || r.contactEmail || ''}</div>
                </td>
                <td>${pmHtml}</td>
                <td style="white-space:nowrap;">${promoHtml}</td>
                <td style="text-align:right; font-weight:700; white-space:nowrap;">${fmtMoney(r.totalPrice)}</td>
                <td style="white-space:nowrap;"><span class="status-pill st-${r.status}">${statusLabel(r.status)}</span></td>
            </tr>
        `;
    }).join('');
    if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: tbody, pageSize: 5, stateKey: 'acc-ledger', resetPage: true });
}

async function loadPromotionsAccounting() {
    try {
        const res = await fetch('/api/Promotions/All', { headers: accHeaders() });
        if (!res.ok) return;
        const promos = await res.json();
        const body = document.getElementById('promoAccountingBody');
        if (!promos.length) {
            body.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;">Chưa có mã khuyến mãi nào.</td></tr>';
            return;
        }
        body.innerHTML = promos.map(p => `
            <tr>
                <td style="white-space:nowrap;"><strong>${p.code}</strong></td>
                <td>${p.description || '-'}</td>
                <td style="white-space:nowrap;"><strong>${p.discountPercent ?? 0}%</strong></td>
                <td style="white-space:nowrap;">${fmtDate(p.startDate)}</td>
                <td style="white-space:nowrap;">${p.usedCount || 0} / ${p.usageLimit || '∞'}</td>
                <td style="white-space:nowrap;">${p.endDate ? fmtDate(p.endDate) : 'Vĩnh viễn'}</td>
                <td style="white-space:nowrap;">${p.isActive ? '<span class="status-pill st-Confirmed">Đang chạy</span>' : '<span class="status-pill st-Cancelled">Tạm tắt</span>'}</td>
            </tr>
        `).join('');
        if (window.DtvPaginate) window.DtvPaginate.paginateList({ container: body, pageSize: 5, stateKey: 'acc-promos' });
    } catch (e) {
        console.error(e);
    }
}

function exportLedgerCsv() {
    if (!ledgerRows.length) {
        showPopup('Chưa có dữ liệu sổ cái để xuất.', 'Thông báo');
        return;
    }
    const header = ['MaDon', 'Loai', 'SanPham', 'HangPhong', 'KhachHang', 'SDT', 'CongTT', 'MaGD', 'MaKM', 'TongTien', 'TrangThai', 'NgayTao'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [header.join(',')];
    for (const r of ledgerRows) {
        lines.push([
            r.bookingCode,
            r.bookingType,
            r.productName,
            r.roomName,
            r.contactName,
            r.contactPhone,
            r.latestPayment?.paymentMethod || '',
            r.latestPayment?.transactionCode || '',
            r.promoCode || '',
            r.totalPrice,
            r.status,
            fmtDate(r.createdAt)
        ].map(esc).join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-cai-ke-toan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}
