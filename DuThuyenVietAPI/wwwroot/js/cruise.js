// @ts-nocheck
const API_URL = '/api';

const formatPrice = (price) => {
    if (!price) return 'Liên hệ';
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);
};

window.generateSlug = window.generateSlug || function(text) {
    if (!text) return '';
    return text.toString().toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
        .replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
};

async function loadDestinations(selectId) {
    try {
        const response = await fetch(`${API_URL}/Destinations`);
        const data = await response.json();
        const select = document.getElementById(selectId);
        if (!select) return;

        const firstOption = select.options[0];
        select.innerHTML = '';
        select.appendChild(firstOption);

        data.forEach(dest => {
            const option = document.createElement('option');
            option.value = dest.destinationId;
            option.textContent = dest.name;
            select.appendChild(option);
        });
    } catch (error) {
        console.error('Error loading destinations:', error);
    }
}

function renderCssLoadingState(message, padding = '30px 0') {
    if (!document.getElementById('dtv-spin-style')) {
        const st = document.createElement('style');
        st.id = 'dtv-spin-style';
        st.textContent = '@keyframes dtvSpin{to{transform:rotate(360deg);}}';
        document.head.appendChild(st);
    }
    return `
        <div style="grid-column: 1/-1; text-align: center; padding: ${padding};">
            <div style="width: 38px; height: 38px; margin: 0 auto 12px; border: 3px solid #ccfbf1; border-top-color: #0d9488; border-radius: 50%; animation: dtvSpin 0.75s linear infinite;"></div>
            <div style="font-size: 15px; font-weight: 600; color: #0d9488;">${message}</div>
        </div>
    `;
}

window.loadHomeCruises = async function(page = 1) {
    try {
        const container = document.getElementById('topCruisesList');
        const paginationContainer = document.getElementById('homePagination');
        if (!container) return;

        container.innerHTML = renderCssLoadingState('Đang tải danh sách du thuyền...');
        
        const response = await fetch(`${API_URL}/Cruises?page=${page}&pageSize=6`);
        const data = await response.json();
        
        if (!data.data || data.data.length === 0) {
            container.innerHTML = '<p class="text-center" style="grid-column: 1/-1;">Chưa có dữ liệu du thuyền.</p>';
            if(paginationContainer) paginationContainer.innerHTML = '';
            return;
        }

        container.innerHTML = data.data.map((cruise, idx) => renderCruiseCard(cruise, idx)).join('');
        
        if(paginationContainer) {
            let paginationHtml = '';
            for (let i = 1; i <= data.totalPages; i++) {
                paginationHtml += `<button class="btn-page ${i === data.currentPage ? 'active' : ''}" onclick="window.loadHomeCruises(${i})">${i}</button>`;
            }
            paginationContainer.innerHTML = paginationHtml;
        }
    } catch (error) {
        console.error('Error loading home cruises:', error);
    }
}

async function initSearchPage() {
    const form = document.getElementById('filterForm');
    if (!form) return;
    
    const urlParams = new URLSearchParams(window.location.search);
    
    if (urlParams.has('keyword')) {
        const el = document.getElementById('filterKeyword');
        if (el) el.value = urlParams.get('keyword');
    }
    if (urlParams.has('priceRange')) {
        const el = document.getElementById('filterPriceRange');
        if (el) el.value = urlParams.get('priceRange');
    }
    if (urlParams.has('departureDate')) {
        const el = document.getElementById('filterDepartureDate');
        if (el) el.value = urlParams.get('departureDate');
    }
    
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const keyword = document.getElementById('filterKeyword')?.value || '';
        const destinationId = document.getElementById('filterDestination')?.value || '';
        const priceRange = document.getElementById('filterPriceRange')?.value || '';
        const departureDate = document.getElementById('filterDepartureDate')?.value || '';
        
        let query = [];
        if (keyword) query.push(`keyword=${encodeURIComponent(keyword)}`);
        if (destinationId) query.push(`destinationId=${destinationId}`);
        if (priceRange) query.push(`priceRange=${priceRange}`);
        if (departureDate) query.push(`departureDate=${departureDate}`);
        
        const queryString = query.length ? `?${query.join('&')}` : '';
        window.history.pushState({}, '', `/search.html${queryString}`);
        performSearch(1);
    });

    setTimeout(() => {
        if (urlParams.has('destinationId')) {
            document.getElementById('filterDestination').value = urlParams.get('destinationId');
        }
        performSearch(1);
    }, 300);
}

window.performSearch = async function(page = 1) {
    const container = document.getElementById('searchResultsList');
    const paginationContainer = document.getElementById('pagination');
    
    try {
        container.innerHTML = renderCssLoadingState('Đang tìm kiếm hải trình du thuyền...', '40px 0');
        const urlParams = new URLSearchParams(window.location.search);
        let url = `${API_URL}/Cruises?page=${page}&pageSize=9`;
        
        if (urlParams.has('keyword')) url += `&keyword=${encodeURIComponent(urlParams.get('keyword'))}`;
        if (urlParams.has('destinationId')) url += `&destinationId=${urlParams.get('destinationId')}`;
        if (urlParams.has('priceRange')) url += `&priceRange=${urlParams.get('priceRange')}`;
        if (urlParams.has('departureDate')) url += `&departureDate=${urlParams.get('departureDate')}`;

        const response = await fetch(url);
        const data = await response.json();
        
        if (!data.data || data.data.length === 0) {
            container.innerHTML = '<p class="text-center" style="grid-column: 1/-1;">Không tìm thấy kết quả nào.</p>';
            paginationContainer.innerHTML = '';
            return;
        }

        container.innerHTML = data.data.map((cruise, idx) => renderCruiseCard(cruise, idx)).join('');
        
        let paginationHtml = '';
        for (let i = 1; i <= data.totalPages; i++) {
            paginationHtml += `<button class="btn-page ${i === data.currentPage ? 'active' : ''}" onclick="performSearch(${i})">${i}</button>`;
        }
        paginationContainer.innerHTML = paginationHtml;

    } catch (error) {
        console.error('Error searching cruises:', error);
        container.innerHTML = '<p class="text-center" style="grid-column: 1/-1; color: red;">Có lỗi xảy ra khi tìm kiếm.</p>';
    }
};

async function loadCruiseDetail() {
    const urlParams = new URLSearchParams(window.location.search);
    let id = urlParams.get('id');
    
    if (!id) {
        const match = window.location.pathname.match(/\/du-thuyen\/(\d+)/i);
        if (match) id = match[1];
    }
    
    const container = document.getElementById('cruiseDetailContainer');
    
    if (!id) {
        container.innerHTML = '<p class="text-center" style="color: red;">Không tìm thấy mã du thuyền.</p>';
        return;
    }

    try {
        const response = await fetch(`${API_URL}/Cruises/${id}`);
        if (!response.ok) throw new Error('Not found');
        const cruise = await response.json();
        
        if (typeof window.applySeoMetadata === 'function' && cruise.seo) {
            const minPrice = (cruise.cabins && cruise.cabins.length > 0)
                ? Math.min(...cruise.cabins.map(c => c.basePrice))
                : 0;
            window.applySeoMetadata({
                title: cruise.seo.metaTitle,
                description: cruise.seo.metaDescription,
                keywords: cruise.seo.metaKeywords,
                canonicalUrl: cruise.seo.canonicalUrl,
                image: cruise.seo.ogImageUrl || cruise.thumbnailUrl,
                ogType: 'product',
                schemaType: 'Product',
                schemaName: cruise.name,
                ratingValue: cruise.averageRating,
                reviewCount: cruise.reviewCount,
                price: minPrice
            });
        }

        window.cruiseSchedules = cruise.schedules || [];

        let cabinsHtml = '';
        if (cruise.cabins && cruise.cabins.length > 0) {
            window.selectedCabins = {};
            window.cabinData = {};
            cabinsHtml = cruise.cabins.map(cabin => {
                window.cabinData[cabin.cabinTypeId] = {
                    name: cabin.name || ('Hạng Cabin #' + cabin.cabinTypeId),
                    price: cabin.basePrice,
                    totalRooms: cabin.totalRooms || 10,
                    maxOccupancy: cabin.maxOccupancy || 2,
                    imageUrl: cabin.imageUrl || '/images/default-cabin.jpg'
                };
                return `
                <div class="cabin-card luxury-card mb-4" style="display: flex; gap: 20px; padding: 20px;">
                    <img src="${cabin.imageUrl || '/images/default-cabin.jpg'}" alt="${cabin.name}" class="cabin-img" loading="lazy" decoding="async" style="width: 250px; height: 180px; object-fit: cover; border-radius: 12px; box-shadow: var(--shadow);">
                    <div class="cabin-info" style="flex: 1; display: flex; flex-direction: column; justify-content: space-between;">
                        <div>
                            <h4 style="font-size: 1.3rem; margin-bottom: 10px;">${cabin.name}</h4>
                            <p class="text-muted"><i class="icon-users"></i> Sức chứa: ${cabin.maxOccupancy} người | <img src="/images/icons/cabin-bed.png" class="app-icon" alt=""> Tổng số phòng: ${cabin.totalRooms || 'Không giới hạn'}</p>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: flex-end;">
                            <div class="price" style="font-size: 1.4rem; color: var(--primary); font-weight: 700;">${formatPrice(cabin.basePrice)} <span style="font-size: 1rem; color: #666; font-weight: 400;">/ phòng</span></div>
                            <div class="room-selector" style="display: flex; align-items: center; gap: 15px; background: var(--bg-light); padding: 5px 10px; border-radius: 8px; border: 1px solid var(--border);">
                                <button onclick="window.updateCabinCount(${cabin.cabinTypeId}, -1)" style="border: none; background: #e2e8f0; width: 32px; height: 32px; border-radius: 50%; cursor: pointer; font-size: 1.2rem; font-weight: bold; color: #333;">-</button>
                                <span id="cabin-count-${cabin.cabinTypeId}" style="font-size: 1.2rem; font-weight: 600; min-width: 20px; text-align: center;">0</span>
                                <button onclick="window.updateCabinCount(${cabin.cabinTypeId}, 1)" style="border: none; background: var(--primary); width: 32px; height: 32px; border-radius: 50%; cursor: pointer; font-size: 1.2rem; font-weight: bold; color: white;">+</button>
                            </div>
                        </div>
                    </div>
                </div>
                `;
            }).join('');
            cabinsHtml += `<div id="cabin-total-summary" style="display: none; position: sticky; bottom: 20px; z-index: 10;"></div>`;
        } else {
            cabinsHtml = '<p>Không có phòng nào.</p>';
        }

        window.currentCruiseDetail = cruise;
        window.cruiseSchedulesMap = {};
        let schedulesHtml = '';
        if (cruise.schedules && cruise.schedules.length > 0) {
            schedulesHtml = cruise.schedules.map(s => {
                const depStr = new Date(s.departureDate).toLocaleDateString('vi-VN');
                const retStr = s.returnDate ? new Date(s.returnDate).toLocaleDateString('vi-VN') : null;
                window.cruiseSchedulesMap[s.scheduleId] = depStr + (retStr ? ' → ' + retStr : '') + ' (' + (s.durationLabel || '2N1Đ') + ')';
                return `
                <div class="schedule-item" id="schedule-box-${s.scheduleId}" style="position: relative; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); border: 1px solid #e2e8f0; border-radius: 16px; cursor: pointer; padding: 20px; display: flex; flex-direction: column; align-items: flex-start; text-align: left; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.02);" onclick="window.selectSchedule(${s.scheduleId})">
                    <div style="position: absolute; top: 0; left: 0; right: 0; height: 6px; border-top-left-radius: 16px; border-top-right-radius: 16px; background: linear-gradient(90deg, var(--primary), #34d399); opacity: 0; transition: opacity 0.3s;" class="schedule-highlight"></div>
                    <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; width: 100%;">
                        <div style="font-weight: 700; color: var(--primary); font-size: 0.95rem; background: rgba(13, 148, 136, 0.08); padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(13, 148, 136, 0.2);">${depStr}</div>
                        ${retStr ? `<div style="display:inline-flex; align-items:center;"><img src="/images/icons/arrow-right.png" class="app-icon-sm" alt="➔"></div><div style="font-weight: 600; color: #475569; font-size: 0.95rem; background: #f1f5f9; padding: 4px 8px; border-radius: 6px; border: 1px solid #e2e8f0;">${retStr}</div>` : ''}
                    </div>
                    <div style="color: #475569; font-size: 0.85rem; margin-bottom: 15px; background: #f1f5f9; padding: 4px 10px; border-radius: 12px; font-weight: 600; display: inline-block;"><img src="/images/icons/stopwatch.png" class="app-icon" alt=""> ${s.durationLabel || '2 ngày 1 đêm'}</div>
                    <button class="btn-outline" id="btn-schedule-${s.scheduleId}" style="padding: 8px 0; width: 100%; border-radius: 10px; border: 1.5px solid #cbd5e1; color: #475569; background: transparent; font-weight: 600; pointer-events: none; transition: all 0.2s; font-size: 0.9rem;">Chọn lịch này</button>
                </div>
            `;
            }).join('');
        } else {
            schedulesHtml = '<p class="no-schedule-msg" style="padding: 15px; background: #fffbeb; border: 1px solid #fef3c7; border-radius: 8px; color: #92400e; font-weight: 500; text-align: center;">Chưa có lịch trình có sẵn, vui lòng liên hệ SĐT <strong>1900 1234</strong> để được hỗ trợ.</p>';
        }

        // Reviews section sẽ được load động từ API (feature/review)
        const reviewsHtml = `
            <div id="reviews-summary" style="display:flex; align-items:center; gap:20px; margin-bottom:20px; padding:16px; background:#fffbeb; border-radius:12px; border:1px solid #fde68a;">
                <div style="text-align:center;">
                    <div style="font-size:3rem; font-weight:800; color:#f59e0b; line-height:1;">${cruise.averageRating || '—'}</div>
                    <div style="color:#fde047; font-size:1.3rem; margin:4px 0;">${cruise.averageRating ? ('★'.repeat(Math.round(cruise.averageRating)) + '☆'.repeat(5 - Math.round(cruise.averageRating))) : '☆☆☆☆☆'}</div>
                    <div style="font-size:0.85rem; color:#92400e; font-weight:500;">${cruise.reviewCount || 0} đánh giá</div>
                </div>
            </div>
            <div id="review-form-wrap" style="margin-bottom:28px;"></div>
            <div id="reviews-list"><p style="color:#888;">Đang tải đánh giá...</p></div>
            <div id="reviews-pagination" style="display:flex; gap:8px; margin-top:16px;"></div>
        `;

        let heroImage = cruise.images && cruise.images.length > 0 ? cruise.images[0] : '/images/default-cruise.jpg';
        // Logic mở thư viện ảnh
        const imagesJson = JSON.stringify(cruise.images || [heroImage]).replace(/"/g, '&quot;');
        let galleryButton = `<button class="btn-secondary" style="position: absolute; bottom: 20px; right: 20px; background: white; color: black; border-radius: 8px; font-weight: 600; box-shadow: var(--shadow);" onclick="window.Popup.gallery('Thư viện ảnh', JSON.parse('${imagesJson}'))"><i class="icon-camera"></i> Xem tất cả ảnh</button>`;

        const canonicalRel = (cruise.seo && cruise.seo.canonicalUrl) ? cruise.seo.canonicalUrl : (window.location.pathname + window.location.search);
        const shareUrl = (canonicalRel.startsWith('http') ? canonicalRel : (window.location.origin + canonicalRel));

        container.innerHTML = `
            <div class="cruise-detail-header mb-4 text-center">
                <h1 class="cruise-title" style="font-size: 3rem; font-family: var(--font-heading); color: var(--text-dark); margin-bottom: 15px;">${cruise.name}</h1>
                <div class="cruise-meta d-flex justify-content-center align-items-center" style="font-size: 1.1rem; gap: 20px; color: #555; flex-wrap: wrap;">
                    <span class="rating"><img src="/images/icons/rating-star.png" class="app-icon" alt=""> <strong>${cruise.averageRating}</strong> (${cruise.reviewCount} đánh giá)</span>
                    <span>•</span>
                    <span class="destination"><img src="/images/Direction.svg" alt="Location" style="width: 20px; height: 20px; vertical-align: middle; margin-right: 4px;"> ${cruise.destinationName}</span>
                </div>
                <div class="cruise-itinerary mt-3" style="font-size: 1.15rem; color: var(--primary); font-weight: 500;">
                    <img src="/images/Direction.svg" alt="Direction" style="width: 24px; height: 24px; vertical-align: middle; margin-right: 6px;"> ${cruise.shortDescription || 'Chưa cập nhật hành trình'}
                </div>
                <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin-top:16px;">
                    <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:6px; padding:8px 16px; border-radius:999px; background:#1877f2; color:#fff; font-size:13.5px; font-weight:700; text-decoration:none;">Chia sẻ Facebook</a>
                    <a href="https://zalo.me/share?url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:6px; padding:8px 16px; border-radius:999px; background:#0068ff; color:#fff; font-size:13.5px; font-weight:700; text-decoration:none;">Chia sẻ Zalo</a>
                    <button type="button" onclick="window.copySeoShareLink('${shareUrl.replace(/'/g, "\\'")}')" style="display:inline-flex; align-items:center; gap:6px; padding:8px 16px; border-radius:999px; border:1px solid #cbd5e1; background:#fff; color:#0f172a; font-size:13.5px; font-weight:600; cursor:pointer;">Sao chép link SEO</button>
                </div>
            </div>
            
            <div class="hero-image-wrapper mb-5 cruise-hero-image" style="position: relative; width: 100%; height: 500px; border-radius: 16px; overflow: hidden; box-shadow: var(--shadow);">
                <img src="${heroImage}" alt="${cruise.name}" style="width: 100%; height: 100%; object-fit: cover;">
                ${galleryButton}
            </div>

            <div class="row cruise-detail-main-grid" style="display: grid; grid-template-columns: 2fr 1fr; gap: 60px; margin-top: 60px;">
                <div class="main-content">
                    <div class="cruise-section mb-5">
                        <h3 class="section-heading mb-4" style="font-size: 1.8rem;">Tổng Quan</h3>
                        <p style="font-size: 1.1rem; line-height: 1.8; color: #444;">${cruise.description || cruise.shortDescription || 'Chưa có mô tả'}</p>
                    </div>

                    ${(cruise.amenities && cruise.amenities.length > 0) ? `
                    <div class="cruise-section mb-5">
                        <h3 class="section-heading mb-4" style="font-size: 1.8rem;">Tiện Ích Nổi Bật</h3>
                        <div class="cruise-amenities-grid" style="display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:12px;">
                            ${cruise.amenities.map(a => `
                                <div style="display:flex; align-items:center; gap:10px; background:#f8fafc; border:1px solid #e2e8f0; padding:10px 14px; border-radius:10px; font-weight:500; color:#1e293b;">
                                    ${a.iconClass && a.iconClass.includes('/') ? `<img src="${a.iconClass}" class="app-icon" alt="">` : '<img src="/images/icons/check.png" class="app-icon" alt="">'}
                                    <span>${a.name}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>` : ''}

                    <div class="cruise-section mb-5">
                        <h3 class="section-heading mb-4" style="font-size: 1.8rem;">Các Loại Phòng</h3>
                        <div class="cabin-list">
                            ${cabinsHtml}
                        </div>
                    </div>

                    <div class="cruise-section mb-5">
                        <h3 class="section-heading mb-4" style="font-size: 1.8rem;">Bản Đồ Tuyến Hải Trình &amp; Điểm Tham Quan</h3>
                        <div id="cruiseInteractiveMap"></div>
                    </div>

                    <div class="cruise-section mb-5">
                        <h3 class="section-heading mb-4" style="font-size: 1.8rem;">Đánh giá từ khách hàng</h3>
                        <div class="reviews-list">
                            ${reviewsHtml}
                        </div>
                    </div>
                </div>
                
                <div class="sidebar">
                    <div class="booking-widget luxury-card" style="position: sticky; top: 120px; padding: 30px; background: var(--white); border-radius: 16px; border: 1px solid var(--border); box-shadow: 0 15px 50px rgba(0,0,0,0.1);">
                        <div class="price-tag text-center mb-4" style="padding-bottom: 20px; border-bottom: 1px solid #eee;">
                            <p style="color: #666; margin-bottom: 5px; text-transform: uppercase; font-size: 0.9rem; font-weight: 600; letter-spacing: 1px;">Giá tham khảo</p>
                            <div style="font-size: 2.2rem; font-weight: 700; color: var(--primary);">
                                ${formatPrice(cruise.cabins && cruise.cabins.length > 0 ? cruise.cabins[0].basePrice : 0)}
                            </div>
                            <span style="font-size: 1rem; color: #888; font-weight: 400;">/ Khách</span>
                        </div>
                        
                        <div class="booking-benefits mb-4" style="font-size: 0.95rem; color: #555;">
                            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
                                <img src="/images/icons/check.png" class="app-icon" alt="✓"> Hủy phòng miễn phí
                            </div>
                            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
                                <img src="/images/icons/check.png" class="app-icon" alt="✓"> Không thu phí đặt chỗ
                            </div>
                            <div style="display: flex; align-items: center; gap: 10px;">
                                <img src="/images/icons/check.png" class="app-icon" alt="✓"> Hỗ trợ 24/7
                            </div>
                        </div>

                        <div class="schedule-section" style="margin-top: 25px; padding-top: 25px; border-top: 1px solid #eee;">
                            <h4 class="mb-3" style="font-size: 1.2rem; font-weight: 600; display: flex; align-items: center; gap: 8px;">
                                Chọn Lịch Khởi Hành
                            </h4>
                            <div class="schedule-list" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; max-height: 450px; overflow-y: auto; padding: 4px; margin: 0 -4px;">
                                ${schedulesHtml}
                            </div>
                        </div>
                        
                        <div class="help-box mt-4 p-3 text-center" style="background: #f8fafc; border-radius: 12px; border: 1px dashed #cbd5e1;">
                            <p style="margin-bottom: 5px; font-weight: 500; color: #334155;">Cần hỗ trợ?</p>
                            <a href="tel:19001234" style="color: var(--primary); font-weight: 700; font-size: 1.2rem; text-decoration: none;"><img src="/images/icons/phone-hotline.png" class="app-icon" alt=""> 1900 1234</a>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Load reviews, map và form sau khi HTML đã được render
        setTimeout(() => {
            if (window.DtvMap && typeof window.DtvMap.render === 'function') {
                window.DtvMap.render({ containerId: 'cruiseInteractiveMap', mode: 'cruise', cruise });
            }
            window.loadCruiseReviews(id, 1);
            window.loadReviewForm(id);
        }, 100);

    } catch (error) {
        console.error('Error loading details:', error);
        container.innerHTML = `<p class="text-center" style="color: red;">Du thuyền không tồn tại hoặc có lỗi xảy ra.</p>`;
    }
}

window.selectedScheduleId = null;

window.selectSchedule = function(scheduleId) {
    const isDeselecting = window.selectedScheduleId === scheduleId;
    
    // Reset all
    document.querySelectorAll('.schedule-item').forEach(el => {
        el.style.border = '1px solid #e2e8f0';
        el.style.background = '#fff';
        el.style.transform = 'translateY(0)';
        el.style.boxShadow = '0 2px 6px rgba(0,0,0,0.02)';
        const hl = el.querySelector('.schedule-highlight');
        if (hl) hl.style.opacity = '0';
        const btn = el.querySelector('button');
        if(btn) {
            btn.className = 'btn-outline';
            btn.innerText = 'Chọn lịch này';
            btn.style.background = 'transparent';
            btn.style.color = '#475569';
            btn.style.borderColor = '#cbd5e1';
        }
    });

    if (isDeselecting) {
        window.selectedScheduleId = null;
        window.updateTotalSelectedPrice();
        return;
    }

    window.selectedScheduleId = scheduleId;

    // Highlight selected
    const box = document.getElementById(`schedule-box-${scheduleId}`);
    const btn = document.getElementById(`btn-schedule-${scheduleId}`);
    if(box && btn) {
        box.style.border = '1px solid var(--primary)';
        box.style.background = '#f8fafc';
        box.style.transform = 'translateY(-6px)';
        box.style.boxShadow = '0 12px 24px -8px rgba(16, 185, 129, 0.3)';
        const hl = box.querySelector('.schedule-highlight');
        if (hl) hl.style.opacity = '1';
        btn.className = 'btn-primary';
        btn.innerHTML = 'Đã chọn <img src="/images/icons/check.png" class="app-icon-sm" alt="✓">';
        btn.style.background = 'var(--primary)';
        btn.style.color = 'white';
        btn.style.borderColor = 'var(--primary)';
        
        // Update cabin availability based on schedule inventory
        const schedule = window.cruiseSchedules.find(s => s.scheduleId === scheduleId);
        if (schedule && schedule.inventories) {
            schedule.inventories.forEach(inv => {
                const cData = window.cabinData[inv.cabinTypeId];
                if (cData) {
                    cData.availableRooms = inv.availableRooms;
                    // Update price if there is a price override
                    if (inv.priceOverride) cData.price = inv.priceOverride;
                    
                    const countSpan = document.getElementById(`cabin-count-${inv.cabinTypeId}`);
                    if (countSpan) {
                        // Reset selected count if it exceeds available
                        if (window.selectedCabins[inv.cabinTypeId] > inv.availableRooms) {
                            window.selectedCabins[inv.cabinTypeId] = inv.availableRooms;
                            countSpan.innerText = inv.availableRooms;
                        }
                        
                        const minusBtn = countSpan.previousElementSibling;
                        const plusBtn = countSpan.nextElementSibling;
                        if (inv.availableRooms <= 0) {
                            countSpan.innerText = "Hết phòng";
                            countSpan.style.color = "red";
                            countSpan.style.fontSize = "0.9rem";
                            if(minusBtn) minusBtn.style.display = 'none';
                            if(plusBtn) plusBtn.style.display = 'none';
                        } else {
                            if(countSpan.innerText === "Hết phòng") countSpan.innerText = window.selectedCabins[inv.cabinTypeId] || 0;
                            countSpan.style.color = "inherit";
                            countSpan.style.fontSize = "1.2rem";
                            if(minusBtn) minusBtn.style.display = 'inline-block';
                            if(plusBtn) plusBtn.style.display = 'inline-block';
                        }
                    }
                }
            });
        }
        
        window.updateTotalSelectedPrice();
        
        // Auto scroll to cabins after slight delay for better UX
        setTimeout(() => {
            const cabinSection = document.querySelector('.cabin-list');
            if (cabinSection) {
                cabinSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 300);
    }
};

window.selectedCabins = {}; 
window.cabinData = {};

window.updateCabinCount = function(cabinId, delta) {
    if (!window.selectedScheduleId) {
        if(window.Popup) window.Popup.show('Thông báo', 'Vui lòng chọn Lịch Khởi Hành trước khi chọn phòng.', 'warning');
        return;
    }
    const data = window.cabinData[cabinId];
    if (!data) return;
    
    const maxAvailable = data.availableRooms !== undefined ? data.availableRooms : data.totalRooms;
    
    let current = window.selectedCabins[cabinId] || 0;
    let next = current + delta;
    
    if (next < 0) next = 0;
    if (next > maxAvailable) {
        if(window.Popup) window.Popup.show('Thông báo', `Chỉ còn ${maxAvailable} phòng trống loại này cho lịch trình đã chọn.`, 'info');
        next = maxAvailable;
    }
    
    window.selectedCabins[cabinId] = next;
    document.getElementById(`cabin-count-${cabinId}`).innerText = next;
    
    updateTotalSelectedPrice();
};

window.updateTotalSelectedPrice = function() {
    let total = 0;
    let selectedCount = 0;
    let totalMaxGuests = 0;
    for (const [id, count] of Object.entries(window.selectedCabins)) {
        if (count > 0 && window.cabinData && window.cabinData[id]) {
            total += window.cabinData[id].price * count;
            selectedCount += count;
            totalMaxGuests += (Number(window.cabinData[id].maxOccupancy) || 2) * count;
        }
    }
    
    const summaryEl = document.getElementById('cabin-total-summary');
    if (selectedCount > 0) {
        summaryEl.style.display = 'block';
        summaryEl.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; padding: 20px; background: #fff; border-radius: 12px; border: 2px solid var(--primary); margin-top: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.15);">
                <div>
                    <span style="font-size: 1.05rem; color: #555;">Đã chọn <strong>${selectedCount}</strong> phòng (Sức chứa tối đa: <strong>${totalMaxGuests} khách</strong>)</span>
                    <div style="font-size: 1.6rem; font-weight: 700; color: #ef4444;">Tổng: ${formatPrice(total)}</div>
                </div>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                    <button type="button" style="font-size: 1rem; padding: 14px 20px; border-radius: 10px; font-weight: 700; border: 2px solid #0d9488; background: #f0fdfa; color: #0f766e; cursor: pointer; display:inline-flex; align-items:center; gap:8px;" onclick="window.addCruiseCabinsToCart()"><img src="/images/icons/cruise-yacht.png" class="app-icon-sm" alt=""> + Lưu Vào Sổ Hải Trình</button>
                    <button class="btn-primary" style="font-size: 1.1rem; padding: 14px 26px; border-radius: 10px; font-weight: bold; text-transform: uppercase;" onclick="window.bookMultipleCabins()">Tiếp tục đặt phòng</button>
                </div>
            </div>
        `;
    } else {
        summaryEl.style.display = 'none';
    }
};

window.copySeoShareLink = async function(url) {
    try {
        await navigator.clipboard.writeText(url);
        if (window.Popup) window.Popup.show('Đã sao chép', 'Đã sao chép đường dẫn SEO: ' + url, 'success');
        else alert('Đã sao chép: ' + url);
    } catch {
        prompt('Sao chép đường dẫn SEO:', url);
    }
};

window.addCruiseCabinsToCart = function() {
    if (!window.selectedScheduleId) {
        if (window.Popup) window.Popup.show('Thông báo', 'Vui lòng chọn Lịch Khởi Hành ở bên phải trước khi thêm vào giỏ.', 'warning');
        else alert('Vui lòng chọn Lịch Khởi Hành trước khi thêm vào giỏ.');
        return;
    }
    const cruise = window.currentCruiseDetail;
    const cabins = [];
    for (const [id, count] of Object.entries(window.selectedCabins || {})) {
        if (count > 0 && window.cabinData && window.cabinData[id]) {
            cabins.push({
                cabinTypeId: Number(id),
                cabinName: window.cabinData[id].name || ('Hạng Cabin #' + id),
                price: window.cabinData[id].price,
                quantity: count,
                maxOccupancy: Number(window.cabinData[id].maxOccupancy) || 2
            });
        }
    }
    if (!cabins.length || !window.DtvCart) return;

    window.DtvCart.addCruiseCabins({
        cruiseId: cruise ? cruise.cruiseId : 0,
        scheduleId: window.selectedScheduleId,
        name: cruise ? cruise.name : 'Du Thuyền Hạ Long',
        departureLabel: (window.cruiseSchedulesMap && window.cruiseSchedulesMap[window.selectedScheduleId]) || 'Lịch khởi hành đã chọn',
        thumbnailUrl: (cruise && cruise.images && cruise.images[0]) ? cruise.images[0] : '/images/default-cruise.jpg',
        seoUrl: (cruise && cruise.seo && cruise.seo.canonicalUrl) ? cruise.seo.canonicalUrl : (window.location.pathname + window.location.search),
        cabins,
        numberOfGuests: cabins.reduce((s, c) => s + c.quantity * (Number(c.maxOccupancy) || 2), 0)
    });

    if (window.Popup) {
        window.Popup.show('Đã lưu vào Sổ Hải Trình', 'Cabin du thuyền đã được thêm vào Sổ Hải Trình. Bấm "Sổ Hải Trình" trên thanh menu để so sánh hoặc thanh toán hợp nhất.', 'success');
    } else {
        window.location.href = '/cart.html';
    }
};

window.bookMultipleCabins = function() {
    if (!window.selectedScheduleId) {
        if(window.Popup) {
            window.Popup.show('Thông báo', 'Vui lòng chọn Lịch Khởi Hành ở bên phải trước khi đặt phòng.', 'warning');
        } else {
            alert('Vui lòng chọn Lịch Khởi Hành trước khi đặt phòng.');
        }
        return;
    }
    
    let selected = [];
    for (const [id, count] of Object.entries(window.selectedCabins)) {
        if (count > 0) selected.push(`${id}:${count}`);
    }
    
    if (selected.length === 0) return;
    
    const urlParams = new URLSearchParams(window.location.search);
    let cruiseId = urlParams.get('id');
    if (!cruiseId) {
        const match = window.location.pathname.match(/\/du-thuyen\/(\d+)/i);
        if (match) cruiseId = match[1];
    }
    window.location.href = `/booking.html?cruiseId=${cruiseId}&scheduleId=${window.selectedScheduleId}&cabins=${selected.join(',')}`;
};

function renderCruiseCard(cruise, index = 0) {
    const imgAttrs = index < 3
        ? 'loading="eager" fetchpriority="high" decoding="async"'
        : 'loading="lazy" decoding="async"';
    return `
        <div class="cruise-card">
            <img src="${cruise.thumbnailUrl || '/images/default-cruise.jpg'}" alt="${cruise.name}" class="cruise-img" ${imgAttrs} onerror="this.src='/images/default-cruise.jpg'">
            <div class="cruise-card-body">
                <h3 class="cruise-title"><a href="/du-thuyen/${cruise.cruiseId}-${window.generateSlug(cruise.name)}">${cruise.name}</a></h3>
                <div class="cruise-meta mb-3">
                    <span class="rating"><img src="/images/icons/rating-star.png" class="app-icon" alt=""> ${cruise.averageRating} (${cruise.reviewCount})</span>
                    <span class="destination"><img src="/images/Direction.svg" alt="Location" style="width: 20px; height: 20px; vertical-align: middle; margin-right: 4px;"> ${cruise.destinationName}</span>
                </div>
                <div class="cruise-footer">
                    <span class="price">Từ ${formatPrice(cruise.startingPrice)}</span>
                    <a href="/du-thuyen/${cruise.cruiseId}-${window.generateSlug(cruise.name)}" class="btn-secondary">Xem Chi Tiết</a>
                </div>
            </div>
        </div>
    `;
}

