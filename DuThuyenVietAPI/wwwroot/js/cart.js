// @ts-nocheck
/* ==========================================================================
   DuThuyenViet - Unified Shopping Cart (Du Thuyền + Khách Sạn Hạ Long)
   ========================================================================== */

(function () {
    const STORAGE_KEY = 'dtv_cart_v1';

    function readStorage() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    function writeStorage(items) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(items || []));
        } catch (e) {
            console.warn('Cart storage error:', e);
        }
        updateBadge();
        window.dispatchEvent(new CustomEvent('dtv:cart-updated', { detail: { items: items || [] } }));
    }

    function computeNights(checkIn, checkOut) {
        if (!checkIn || !checkOut) return 1;
        const d1 = new Date(checkIn);
        const d2 = new Date(checkOut);
        if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 1;
        const diff = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
        return diff > 0 ? diff : 1;
    }

    function computeMaxGuests(item) {
        if (!item) return 2;
        if (item.type === 'cruise' && Array.isArray(item.cabins) && item.cabins.length > 0) {
            const totalMax = item.cabins.reduce((sum, c) => {
                const occ = Math.max(1, Number(c.maxOccupancy) || 2);
                const qty = Math.max(1, Number(c.quantity) || 1);
                return sum + (occ * qty);
            }, 0);
            return Math.max(1, totalMax);
        }
        const occPerRoom = Math.max(1, Number(item.maxOccupancyPerRoom || item.maxOccupancy) || 2);
        const rooms = Math.max(1, Number(item.quantity) || 1);
        return occPerRoom * rooms;
    }

    function computeItemSubtotal(item) {
        if (!item) return 0;
        if (item.type === 'hotel') {
            const nights = computeNights(item.checkInDate, item.checkOutDate);
            const qty = Math.max(1, Number(item.quantity) || 1);
            return (Number(item.unitPrice) || 0) * nights * qty;
        }
        // Cruise cabin booking: sum of selected cabins or unitPrice * quantity
        if (Array.isArray(item.cabins) && item.cabins.length > 0) {
            return item.cabins.reduce((sum, c) => sum + (Number(c.price) || 0) * (Number(c.quantity) || 1), 0);
        }
        return (Number(item.unitPrice) || 0) * Math.max(1, Number(item.quantity) || 1);
    }

    function updateBadge() {
        const items = readStorage();
        const count = items.reduce((sum, it) => sum + Math.max(1, Number(it.quantity) || 1), 0);
        const badges = document.querySelectorAll('#navCartBadge, .nav-cart-badge');
        badges.forEach(b => {
            b.textContent = String(count);
            b.style.display = count > 0 ? 'inline-flex' : 'none';
        });
    }

    function addCruiseCabins(payload) {
        const items = readStorage();
        const totalCabins = (payload.cabins || []).reduce((s, c) => s + (Number(c.quantity) || 0), 0);
        if (totalCabins <= 0) return null;

        const unitKey = `cruise_${payload.cruiseId}_${payload.scheduleId}`;
        const existingIdx = items.findIndex(x => x.key === unitKey);
        const mappedCabins = payload.cabins.map((c, idx) => ({
            cabinTypeId: Number(c.cabinTypeId),
            cabinName: (c.cabinName && String(c.cabinName) !== 'undefined')
                ? c.cabinName
                : (c.name || `Hạng Cabin Cao Cấp #${idx + 1}`),
            price: Number(c.price) || 0,
            quantity: Math.max(1, Number(c.quantity) || 1),
            maxOccupancy: Math.max(1, Number(c.maxOccupancy) || 2)
        }));
        const entry = {
            id: 'item_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            key: unitKey,
            type: 'cruise',
            cruiseId: Number(payload.cruiseId),
            scheduleId: Number(payload.scheduleId),
            name: payload.name || 'Du Thuyền Hạ Long',
            subtitle: payload.departureLabel || 'Lịch khởi hành đã chọn',
            thumbnailUrl: payload.thumbnailUrl || '/images/default-cruise.jpg',
            seoUrl: payload.seoUrl || `/cruise-detail.html?id=${payload.cruiseId}`,
            cabins: mappedCabins,
            quantity: totalCabins,
            numberOfGuests: 2,
            addedAt: new Date().toISOString()
        };
        const maxAllowed = computeMaxGuests(entry);
        entry.numberOfGuests = Math.min(maxAllowed, Math.max(1, Number(payload.numberOfGuests) || maxAllowed));

        if (existingIdx >= 0) {
            items[existingIdx] = entry;
        } else {
            items.push(entry);
        }
        writeStorage(items);
        return entry;
    }

    function addHotelRoom(payload) {
        const items = readStorage();
        const key = `hotel_${payload.hotelId}_${payload.hotelRoomTypeId}_${payload.checkInDate}_${payload.checkOutDate}`;
        const existingIdx = items.findIndex(x => x.key === key);
        const maxOccupancyPerRoom = Math.max(1, Number(payload.maxOccupancy || payload.maxOccupancyPerRoom) || 2);
        const qty = Math.max(1, Number(payload.quantity) || 1);
        const entry = {
            id: 'item_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            key: key,
            type: 'hotel',
            hotelId: Number(payload.hotelId),
            hotelRoomTypeId: Number(payload.hotelRoomTypeId),
            name: payload.name || 'Khách Sạn Hạ Long',
            subtitle: payload.roomName || 'Phòng tiêu chuẩn',
            thumbnailUrl: payload.thumbnailUrl || '/images/default-cruise.jpg',
            seoUrl: payload.seoUrl || `/hotel-detail.html?id=${payload.hotelId}`,
            unitPrice: Number(payload.unitPrice) || 0,
            checkInDate: payload.checkInDate,
            checkOutDate: payload.checkOutDate,
            quantity: qty,
            maxOccupancyPerRoom: maxOccupancyPerRoom,
            numberOfGuests: Math.min(maxOccupancyPerRoom * qty, Math.max(1, Number(payload.numberOfGuests) || 2)),
            addedAt: new Date().toISOString()
        };

        if (existingIdx >= 0) {
            items[existingIdx].quantity += entry.quantity;
            items[existingIdx].maxOccupancyPerRoom = maxOccupancyPerRoom;
            const maxAllowed = computeMaxGuests(items[existingIdx]);
            items[existingIdx].numberOfGuests = Math.min(maxAllowed, Math.max(1, Number(entry.numberOfGuests) || 2));
        } else {
            items.push(entry);
        }
        writeStorage(items);
        return entry;
    }

    function updateItem(id, patch) {
        const items = readStorage();
        const idx = items.findIndex(x => x.id === id);
        if (idx < 0) return false;
        items[idx] = { ...items[idx], ...patch };
        if (items[idx].type === 'cruise' && Array.isArray(items[idx].cabins)) {
            items[idx].quantity = items[idx].cabins.reduce((s, c) => s + Math.max(1, Number(c.quantity) || 1), 0);
        }
        const maxAllowed = computeMaxGuests(items[idx]);
        items[idx].numberOfGuests = Math.min(maxAllowed, Math.max(1, Number(items[idx].numberOfGuests) || 1));
        writeStorage(items);
        return true;
    }

    function updateCruiseCabinQty(itemId, cabinTypeId, deltaOrVal, isAbsolute) {
        const items = readStorage();
        const idx = items.findIndex(x => x.id === itemId);
        if (idx < 0 || !Array.isArray(items[idx].cabins)) return { ok: false };
        const cIdx = items[idx].cabins.findIndex(c => c.cabinTypeId === Number(cabinTypeId));
        if (cIdx < 0) return { ok: false };

        const targetCabin = items[idx].cabins[cIdx];
        const maxRooms = Number(targetCabin.maxRooms) > 0 ? Number(targetCabin.maxRooms) : 20;
        let nextQty = isAbsolute ? Number(deltaOrVal) : (targetCabin.quantity + Number(deltaOrVal));
        if (nextQty > maxRooms) {
            return { ok: false, capped: true, maxRooms };
        }
        if (nextQty <= 0) {
            items[idx].cabins.splice(cIdx, 1);
        } else {
            targetCabin.quantity = nextQty;
        }

        if (items[idx].cabins.length === 0) {
            items.splice(idx, 1);
        } else {
            items[idx].quantity = items[idx].cabins.reduce((s, c) => s + c.quantity, 0);
            const maxAllowed = computeMaxGuests(items[idx]);
            items[idx].numberOfGuests = Math.min(maxAllowed, Math.max(1, Number(items[idx].numberOfGuests) || 1));
        }
        writeStorage(items);
        return { ok: true };
    }

    function removeItem(id) {
        const items = readStorage().filter(x => x.id !== id);
        writeStorage(items);
    }

    function clear() {
        writeStorage([]);
    }

    function totalCount() {
        return readStorage().reduce((sum, it) => sum + Math.max(1, Number(it.quantity) || 1), 0);
    }

    function totalPrice() {
        return readStorage().reduce((sum, it) => sum + computeItemSubtotal(it), 0);
    }

    async function healMissingCabinNames() {
        const items = readStorage();
        let mutated = false;

        for (const item of items) {
            if (item.type === 'cruise' && Array.isArray(item.cabins) && item.cruiseId) {
                try {
                    const res = await fetch(`/api/Cruises/${item.cruiseId}`);
                    if (res.ok) {
                        const detail = await res.json();
                        const dbCabins = Array.isArray(detail.cabins) ? detail.cabins : [];
                        const schedules = Array.isArray(detail.schedules) ? detail.schedules : [];
                        const matchSchedule = schedules.find(s => Number(s.scheduleId) === Number(item.scheduleId));
                        const inventories = (matchSchedule && Array.isArray(matchSchedule.inventories)) ? matchSchedule.inventories : [];

                        item.cabins.forEach((c, idx) => {
                            const match = dbCabins.find(dc => Number(dc.cabinTypeId) === Number(c.cabinTypeId));
                            const inv = inventories.find(i => Number(i.cabinTypeId) === Number(c.cabinTypeId));
                            if (!c.cabinName || String(c.cabinName) === 'undefined') {
                                c.cabinName = (match && match.name) ? match.name : `Hạng Cabin Cao Cấp #${idx + 1}`;
                                mutated = true;
                            }
                            if (match && match.maxOccupancy && Number(c.maxOccupancy) !== Number(match.maxOccupancy)) {
                                c.maxOccupancy = Math.max(1, Number(match.maxOccupancy) || 2);
                                mutated = true;
                            } else if (!c.maxOccupancy) {
                                c.maxOccupancy = 2;
                                mutated = true;
                            }

                            const realMaxRooms = inv != null && inv.availableRooms != null
                                ? Math.max(0, Number(inv.availableRooms))
                                : (match && match.totalRooms ? Math.max(1, Number(match.totalRooms)) : 20);
                            if (Number(c.maxRooms) !== realMaxRooms) {
                                c.maxRooms = realMaxRooms;
                                mutated = true;
                            }
                            if (realMaxRooms > 0 && Number(c.quantity) > realMaxRooms) {
                                c.quantity = realMaxRooms;
                                mutated = true;
                            }
                        });
                        item.quantity = item.cabins.reduce((s, c) => s + Math.max(1, Number(c.quantity) || 1), 0);
                    }
                } catch {
                    item.cabins.forEach((c, idx) => {
                        if (!c.cabinName || String(c.cabinName) === 'undefined') {
                            c.cabinName = `Hạng Cabin Cao Cấp #${idx + 1}`;
                            mutated = true;
                        }
                        if (!c.maxOccupancy) {
                            c.maxOccupancy = 2;
                            mutated = true;
                        }
                    });
                }
            } else if (item.type === 'hotel' && item.hotelId) {
                try {
                    const res = await fetch(`/api/Hotels/${item.hotelId}`);
                    if (res.ok) {
                        const detail = await res.json();
                        const dbRooms = Array.isArray(detail.roomTypes) ? detail.roomTypes : [];
                        const matchRoom = dbRooms.find(r => Number(r.hotelRoomTypeId) === Number(item.hotelRoomTypeId));
                        const nextOcc = (matchRoom && matchRoom.maxOccupancy) ? Math.max(1, Number(matchRoom.maxOccupancy)) : 2;
                        const realMaxRooms = (matchRoom && matchRoom.totalRooms) ? Math.max(1, Number(matchRoom.totalRooms)) : 20;
                        if (Number(item.maxOccupancyPerRoom) !== nextOcc) {
                            item.maxOccupancyPerRoom = nextOcc;
                            mutated = true;
                        }
                        if (Number(item.maxRooms) !== realMaxRooms) {
                            item.maxRooms = realMaxRooms;
                            mutated = true;
                        }
                        if (Number(item.quantity) > realMaxRooms) {
                            item.quantity = realMaxRooms;
                            mutated = true;
                        }
                    }
                } catch {
                    if (!item.maxOccupancyPerRoom) {
                        item.maxOccupancyPerRoom = 2;
                        mutated = true;
                    }
                }
            }

            const maxAllowed = computeMaxGuests(item);
            if (Number(item.numberOfGuests) > maxAllowed) {
                item.numberOfGuests = maxAllowed;
                mutated = true;
            }
        }

        if (mutated) {
            writeStorage(items);
        }
        return mutated;
    }

    window.DtvCart = {
        getItems: readStorage,
        addCruiseCabins,
        addHotelRoom,
        updateItem,
        updateCruiseCabinQty,
        removeItem,
        clear,
        updateBadge,
        totalCount,
        totalPrice,
        computeNights,
        computeItemSubtotal,
        computeMaxGuests,
        healMissingCabinNames
    };

    if (document.readyState !== 'loading') {
        updateBadge();
        healMissingCabinNames();
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            updateBadge();
            healMissingCabinNames();
        });
    }
})();

