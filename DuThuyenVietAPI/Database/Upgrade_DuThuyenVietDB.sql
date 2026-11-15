-- ============================================================================
-- Script nâng cấp & chuẩn hóa Database: DuThuyenVietDB
-- Mục tiêu:
--   1. Chuẩn hóa & kết nối toàn bộ Khóa ngoại (Foreign Keys) còn thiếu
--   2. Bổ sung ràng buộc toàn vẹn (CHECK / UNIQUE) & Index tối ưu hiệu năng
--   3. Bổ sung dữ liệu liên kết cho các bảng thưa thớt/trống
--   4. Tạo Stored Procedure & SQL Views phục vụ truy vấn/báo cáo thuận lợi
-- Script an toàn để chạy lại nhiều lần (Idempotent).
-- ============================================================================

USE [DuThuyenVietDB];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- ============================================================================
-- PHẦN 1: CHUẨN HÓA DỮ LIỆU MỒ CÔI & BỔ SUNG CỘT LIÊN KẾT
-- ============================================================================

-- 1.1 Khôi phục bản ghi AspNetUsers cho Booking mồ côi (BookingId = 63, thuan113@gmail.com)
--     nhằm bảo toàn 100% lịch sử đơn hàng & thanh toán trước khi gắn FK_Bookings_AspNetUsers_UserId
DECLARE @OrphanUserId NVARCHAR(450) = N'e578b2a5-02c2-449a-9293-367bca720c36';
IF EXISTS (SELECT 1 FROM dbo.Bookings WHERE UserId = @OrphanUserId)
   AND NOT EXISTS (SELECT 1 FROM dbo.AspNetUsers WHERE Id = @OrphanUserId)
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.AspNetUsers WHERE NormalizedEmail = N'THUAN113@GMAIL.COM')
    BEGIN
        INSERT INTO dbo.AspNetUsers (
            Id, UserName, NormalizedUserName, Email, NormalizedEmail,
            EmailConfirmed, PasswordHash, SecurityStamp, ConcurrencyStamp,
            PhoneNumber, PhoneNumberConfirmed, TwoFactorEnabled, LockoutEnabled,
            AccessFailedCount, FullName
        )
        VALUES (
            @OrphanUserId,
            N'thuan113@gmail.com',
            N'THUAN113@GMAIL.COM',
            N'thuan113@gmail.com',
            N'THUAN113@GMAIL.COM',
            1,
            NULL,
            CAST(NEWID() AS NVARCHAR(450)),
            CAST(NEWID() AS NVARCHAR(450)),
            N'1123',
            0, 0, 1, 0,
            N'Pham Van A'
        );

        DECLARE @CustomerRoleId NVARCHAR(450) = (SELECT TOP 1 Id FROM dbo.AspNetRoles WHERE Name = N'Customer');
        IF @CustomerRoleId IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM dbo.AspNetUserRoles WHERE UserId = @OrphanUserId AND RoleId = @CustomerRoleId)
        BEGIN
            INSERT INTO dbo.AspNetUserRoles (UserId, RoleId) VALUES (@OrphanUserId, @CustomerRoleId);
        END
    END
    ELSE
    BEGIN
        DECLARE @ExistingUserId NVARCHAR(450) = (SELECT TOP 1 Id FROM dbo.AspNetUsers WHERE NormalizedEmail = N'THUAN113@GMAIL.COM');
        UPDATE dbo.Bookings SET UserId = @ExistingUserId WHERE UserId = @OrphanUserId;
    END
END
GO

-- 1.2 Thêm cột UserId vào ChatConversations để liên kết phiên chat với tài khoản người dùng
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.ChatConversations') AND name = N'UserId')
BEGIN
    ALTER TABLE dbo.ChatConversations ADD UserId NVARCHAR(450) NULL;
END
GO

-- Khớp tự động UserId từ CustomerEmail nếu trùng khớp AspNetUsers
UPDATE c
SET c.UserId = u.Id
FROM dbo.ChatConversations c
INNER JOIN dbo.AspNetUsers u ON UPPER(LTRIM(RTRIM(c.CustomerEmail))) = u.NormalizedEmail
WHERE c.UserId IS NULL AND c.CustomerEmail IS NOT NULL;
GO

-- 1.3 Thêm cột PromotionId vào PopupAds để liên kết trực tiếp với bảng Promotions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.PopupAds') AND name = N'PromotionId')
BEGIN
    ALTER TABLE dbo.PopupAds ADD PromotionId INT NULL;
END
GO

-- Đảm bảo mã quảng cáo trên PopupAds (vd HALONG2026) có bản ghi khuyến mãi hợp lệ để khách áp mã được
IF NOT EXISTS (SELECT 1 FROM dbo.Promotions WHERE Code = N'HALONG2026')
BEGIN
    INSERT INTO dbo.Promotions (Code, Description, DiscountPercent, StartDate, EndDate, IsActive, UsageLimit, UsedCount)
    VALUES (N'HALONG2026', N'Ưu đãi đặc biệt khám phá Vịnh Hạ Long & Lan Hạ 2026', 15, DATEADD(DAY, -30, GETDATE()), DATEADD(YEAR, 1, GETDATE()), 1, 200, 0);
END
GO

-- Liên kết PopupAds.PromotionId theo PromoCode
UPDATE ad
SET ad.PromotionId = p.PromotionId
FROM dbo.PopupAds ad
INNER JOIN dbo.Promotions p ON UPPER(LTRIM(RTRIM(ad.PromoCode))) = UPPER(LTRIM(RTRIM(p.Code)))
WHERE ad.PromotionId IS NULL AND ad.PromoCode IS NOT NULL;
GO

-- ============================================================================
-- PHẦN 2: BỔ SUNG TOÀN BỘ KHÓA NGOẠI (FOREIGN KEYS) CÒN THIẾU
-- ============================================================================

-- 2.1 Bookings.UserId -> AspNetUsers(Id)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Bookings_AspNetUsers_UserId')
BEGIN
    ALTER TABLE dbo.Bookings WITH CHECK
    ADD CONSTRAINT FK_Bookings_AspNetUsers_UserId
    FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE NO ACTION;
END
GO

-- 2.2 Reviews.UserId -> AspNetUsers(Id)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Reviews_AspNetUsers_UserId')
BEGIN
    ALTER TABLE dbo.Reviews WITH CHECK
    ADD CONSTRAINT FK_Reviews_AspNetUsers_UserId
    FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE NO ACTION;
END
GO

-- 2.3 Reviews.StaffReplyUserId -> AspNetUsers(Id)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Reviews_AspNetUsers_StaffReplyUserId')
BEGIN
    ALTER TABLE dbo.Reviews WITH CHECK
    ADD CONSTRAINT FK_Reviews_AspNetUsers_StaffReplyUserId
    FOREIGN KEY (StaffReplyUserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE NO ACTION;
END
GO

-- 2.4 BlogPosts.AuthorId -> AspNetUsers(Id)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_BlogPosts_AspNetUsers_AuthorId')
BEGIN
    ALTER TABLE dbo.BlogPosts WITH CHECK
    ADD CONSTRAINT FK_BlogPosts_AspNetUsers_AuthorId
    FOREIGN KEY (AuthorId) REFERENCES dbo.AspNetUsers(Id) ON DELETE NO ACTION;
END
GO

-- 2.5 ChatConversations.AssignedStaffId -> AspNetUsers(Id)
-- Chuẩn hóa độ dài NVARCHAR(450) khớp với AspNetUsers(Id) trước khi gắn khóa ngoại
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.ChatConversations')
      AND name = N'AssignedStaffId'
      AND max_length <> 900
)
BEGIN
    ALTER TABLE dbo.ChatConversations ALTER COLUMN AssignedStaffId NVARCHAR(450) NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_ChatConversations_AspNetUsers_AssignedStaffId')
BEGIN
    ALTER TABLE dbo.ChatConversations WITH CHECK
    ADD CONSTRAINT FK_ChatConversations_AspNetUsers_AssignedStaffId
    FOREIGN KEY (AssignedStaffId) REFERENCES dbo.AspNetUsers(Id) ON DELETE NO ACTION;
END
GO

-- 2.6 ChatConversations.UserId -> AspNetUsers(Id)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_ChatConversations_AspNetUsers_UserId')
BEGIN
    ALTER TABLE dbo.ChatConversations WITH CHECK
    ADD CONSTRAINT FK_ChatConversations_AspNetUsers_UserId
    FOREIGN KEY (UserId) REFERENCES dbo.AspNetUsers(Id) ON DELETE NO ACTION;
END
GO

-- 2.7 PopupAds.PromotionId -> Promotions(PromotionId)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_PopupAds_Promotions')
BEGIN
    ALTER TABLE dbo.PopupAds WITH CHECK
    ADD CONSTRAINT FK_PopupAds_Promotions
    FOREIGN KEY (PromotionId) REFERENCES dbo.Promotions(PromotionId) ON DELETE SET NULL;
END
GO

-- ============================================================================
-- PHẦN 3: RÀNG BUỘC TOÀN VẸN DỮ LIỆU (CHECK & UNIQUE CONSTRAINTS)
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Bookings_PositiveCounts')
    ALTER TABLE dbo.Bookings WITH CHECK ADD CONSTRAINT CK_Bookings_PositiveCounts CHECK (NumberOfRooms > 0 AND NumberOfGuests > 0 AND TotalPrice >= 0);

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_CabinTypes_PositiveCounts')
    ALTER TABLE dbo.CabinTypes WITH CHECK ADD CONSTRAINT CK_CabinTypes_PositiveCounts CHECK (MaxOccupancy > 0 AND TotalRooms > 0);

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Payments_NonNegativeAmount')
    ALTER TABLE dbo.Payments WITH CHECK ADD CONSTRAINT CK_Payments_NonNegativeAmount CHECK (Amount >= 0);

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_ScheduleCabinInventory_NonNegativeRooms')
    ALTER TABLE dbo.ScheduleCabinInventory WITH CHECK ADD CONSTRAINT CK_ScheduleCabinInventory_NonNegativeRooms CHECK (AvailableRooms >= 0);

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_ChatConversations_Rating')
    ALTER TABLE dbo.ChatConversations WITH CHECK ADD CONSTRAINT CK_ChatConversations_Rating CHECK (Rating IS NULL OR (Rating BETWEEN 1 AND 5));

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_Reviews_CruiseId_UserId' AND object_id = OBJECT_ID(N'dbo.Reviews'))
    CREATE UNIQUE NONCLUSTERED INDEX UQ_Reviews_CruiseId_UserId ON dbo.Reviews (CruiseId, UserId);
GO

-- ============================================================================
-- PHẦN 4: INDEX TỐI ƯU HIỆU NĂNG TRUY VẤN TRÊN CÁC KHÓA NGOẠI
-- ============================================================================

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Cruises_DestinationId_IsDeleted_IsActive' AND object_id = OBJECT_ID(N'dbo.Cruises'))
    CREATE NONCLUSTERED INDEX IX_Cruises_DestinationId_IsDeleted_IsActive ON dbo.Cruises (DestinationId, IsDeleted, IsActive) INCLUDE (Name, AverageRating, ThumbnailUrl);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_CabinTypes_CruiseId' AND object_id = OBJECT_ID(N'dbo.CabinTypes'))
    CREATE NONCLUSTERED INDEX IX_CabinTypes_CruiseId ON dbo.CabinTypes (CruiseId) INCLUDE (BasePrice, TotalRooms);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_CruiseImages_CruiseId_DisplayOrder' AND object_id = OBJECT_ID(N'dbo.CruiseImages'))
    CREATE NONCLUSTERED INDEX IX_CruiseImages_CruiseId_DisplayOrder ON dbo.CruiseImages (CruiseId, DisplayOrder) INCLUDE (ImageUrl);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Schedules_CruiseId_DepartureDate' AND object_id = OBJECT_ID(N'dbo.Schedules'))
    CREATE NONCLUSTERED INDEX IX_Schedules_CruiseId_DepartureDate ON dbo.Schedules (CruiseId, DepartureDate) INCLUDE (ReturnDate, DurationLabel, Status);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bookings_UserId_CreatedAt' AND object_id = OBJECT_ID(N'dbo.Bookings'))
    CREATE NONCLUSTERED INDEX IX_Bookings_UserId_CreatedAt ON dbo.Bookings (UserId, CreatedAt DESC) INCLUDE (Status, TotalPrice, BookingCode);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bookings_ScheduleId_CabinTypeId' AND object_id = OBJECT_ID(N'dbo.Bookings'))
    CREATE NONCLUSTERED INDEX IX_Bookings_ScheduleId_CabinTypeId ON dbo.Bookings (ScheduleId, CabinTypeId) INCLUDE (Status, NumberOfRooms);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bookings_PromotionId' AND object_id = OBJECT_ID(N'dbo.Bookings'))
    CREATE NONCLUSTERED INDEX IX_Bookings_PromotionId ON dbo.Bookings (PromotionId) WHERE PromotionId IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Payments_BookingId_Status' AND object_id = OBJECT_ID(N'dbo.Payments'))
    CREATE NONCLUSTERED INDEX IX_Payments_BookingId_Status ON dbo.Payments (BookingId, Status) INCLUDE (Amount, PaymentMethod, PaidAt);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Reviews_CruiseId_CreatedAt' AND object_id = OBJECT_ID(N'dbo.Reviews'))
    CREATE NONCLUSTERED INDEX IX_Reviews_CruiseId_CreatedAt ON dbo.Reviews (CruiseId, CreatedAt DESC) INCLUDE (Rating);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ChatMessages_ConversationId_SentAt' AND object_id = OBJECT_ID(N'dbo.ChatMessages'))
    CREATE NONCLUSTERED INDEX IX_ChatMessages_ConversationId_SentAt ON dbo.ChatMessages (ConversationId, SentAt);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ChatConversations_Status_LastMessageAt' AND object_id = OBJECT_ID(N'dbo.ChatConversations'))
    CREATE NONCLUSTERED INDEX IX_ChatConversations_Status_LastMessageAt ON dbo.ChatConversations (Status, LastMessageAt DESC);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_BlogPosts_IsPublished_PublishedAt' AND object_id = OBJECT_ID(N'dbo.BlogPosts'))
    CREATE NONCLUSTERED INDEX IX_BlogPosts_IsPublished_PublishedAt ON dbo.BlogPosts (IsPublished, PublishedAt DESC);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_PopupAds_IsActive_PromotionId' AND object_id = OBJECT_ID(N'dbo.PopupAds'))
    CREATE NONCLUSTERED INDEX IX_PopupAds_IsActive_PromotionId ON dbo.PopupAds (IsActive, PromotionId);
GO

-- ============================================================================
-- PHẦN 5: LẤP ĐẦY DỮ LIỆU LIÊN KẾT CHO CÁC BẢNG THƯA THỚT / TRỐNG
-- ============================================================================

-- 5.1 Bổ sung mô tả & ảnh đại diện chuẩn cho 3 Điểm đến chính
UPDATE dbo.Destinations
SET
    Description = COALESCE(NULLIF(Description, N''), N'Di sản thiên nhiên thế giới với hàng nghìn đảo đá vôi kỳ vĩ, hang động huyền ảo và làn nước xanh ngọc bích.'),
    ImageUrl = COALESCE(NULLIF(ImageUrl, N''), (SELECT TOP 1 ThumbnailUrl FROM dbo.Cruises WHERE DestinationId = 1 AND IsDeleted = 0 AND ThumbnailUrl IS NOT NULL ORDER BY CruiseId), N'/images/default-cruise.jpg')
WHERE DestinationId = 1;

UPDATE dbo.Destinations
SET
    Description = COALESCE(NULLIF(Description, N''), N'Viên ngọc xanh yên bình phía đông đảo Cát Bà, nổi tiếng với hàng trăm bãi tắm hoang sơ và hoạt động chèo kayak.'),
    ImageUrl = COALESCE(NULLIF(ImageUrl, N''), (SELECT TOP 1 ThumbnailUrl FROM dbo.Cruises WHERE DestinationId = 2 AND IsDeleted = 0 AND ThumbnailUrl IS NOT NULL ORDER BY CruiseId), N'/images/default-cruise.jpg')
WHERE DestinationId = 2;

UPDATE dbo.Destinations
SET
    Description = COALESCE(NULLIF(Description, N''), N'Vùng vịnh tĩnh lặng giữ trọn vẻ đẹp nguyên sơ, lý tưởng cho kỳ nghỉ dưỡng riêng tư và ngắm bình minh trên biển.'),
    ImageUrl = COALESCE(NULLIF(ImageUrl, N''), (SELECT TOP 1 ThumbnailUrl FROM dbo.Cruises WHERE DestinationId = 3 AND IsDeleted = 0 AND ThumbnailUrl IS NOT NULL ORDER BY CruiseId), N'/images/default-cruise.jpg')
WHERE DestinationId = 3;
GO

-- 5.2 Tạo danh mục 12 Tiện ích chuẩn 5 sao sử dụng đúng bộ PNG icon nguyên vẹn
DECLARE @AmenitySeed TABLE (Name NVARCHAR(100), IconClass NVARCHAR(100));
INSERT INTO @AmenitySeed (Name, IconClass) VALUES
(N'Hồ Bơi 4 Mùa Trên Boong', N'/images/icons/swimming-pool.png'),
(N'Spa & Massage Trị Liệu', N'/images/icons/spa-massage.png'),
(N'Wifi Miễn Phí Toàn Tàu', N'/images/icons/wifi.png'),
(N'Ban Công Riêng Hướng Vịnh', N'/images/icons/cabin-door.png'),
(N'Sundeck Ngắm Hoàng Hôn', N'/images/icons/cruise-yacht.png'),
(N'Chèo Kayak Khám Phá Vịnh', N'/images/icons/ha-long-bay.png'),
(N'Tour Tham Quan Hang Động', N'/images/icons/camera.png'),
(N'Quầy Bar & Sunset Party', N'/images/icons/special-offer.png'),
(N'Phòng Gia Đình Kết Nối', N'/images/icons/users.png'),
(N'Xe Limousine Đưa Đón 2 Chiều', N'/images/icons/ticket.png'),
(N'Phòng Nghỉ Hạng Sang Panorama', N'/images/icons/cabin-bed.png'),
(N'Hướng Dẫn Viên Bản Địa Chuyên Nghiệp', N'/images/icons/travel-tip.png');

INSERT INTO dbo.Amenities (Name, IconClass)
SELECT s.Name, s.IconClass
FROM @AmenitySeed s
WHERE NOT EXISTS (SELECT 1 FROM dbo.Amenities a WHERE a.Name = s.Name);

-- Gán tiện ích cho toàn bộ 40 du thuyền active (mỗi du thuyền có 8-10 tiện ích đa dạng)
INSERT INTO dbo.CruiseAmenities (CruiseId, AmenityId)
SELECT c.CruiseId, a.AmenityId
FROM dbo.Cruises c
CROSS JOIN dbo.Amenities a
WHERE c.IsDeleted = 0
  AND (
      a.Name IN (N'Wifi Miễn Phí Toàn Tàu', N'Sundeck Ngắm Hoàng Hôn', N'Chèo Kayak Khám Phá Vịnh', N'Tour Tham Quan Hang Động', N'Phòng Nghỉ Hạng Sang Panorama', N'Hướng Dẫn Viên Bản Địa Chuyên Nghiệp')
      OR ((c.CruiseId + a.AmenityId) % 3 <> 0)
  )
  AND NOT EXISTS (
      SELECT 1 FROM dbo.CruiseAmenities ca
      WHERE ca.CruiseId = c.CruiseId AND ca.AmenityId = a.AmenityId
  );
GO

-- 5.3 Bổ sung Lịch trình khởi hành tương lai (DepartureDate > hôm nay) cho tất cả du thuyền active
--     (Khắc phục việc 0/40 du thuyền có lịch trình tương lai để khách đặt)
DECLARE @CruiseId INT;
DECLARE @BaseDate DATE = CAST(GETDATE() AS DATE);

DECLARE cruise_cur CURSOR LOCAL FAST_FORWARD FOR
SELECT CruiseId FROM dbo.Cruises WHERE IsDeleted = 0;

OPEN cruise_cur;
FETCH NEXT FROM cruise_cur INTO @CruiseId;
WHILE @@FETCH_STATUS = 0
BEGIN
    DECLARE @FutureCount INT = (
        SELECT COUNT(*) FROM dbo.Schedules
        WHERE CruiseId = @CruiseId
          AND DepartureDate > @BaseDate
          AND Status IN (N'Open', N'Available')
    );

    IF @FutureCount < 4
    BEGIN
        DECLARE @Offset INT = (@CruiseId % 4) + 2;

        IF NOT EXISTS (SELECT 1 FROM dbo.Schedules WHERE CruiseId = @CruiseId AND DepartureDate = DATEADD(DAY, @Offset, @BaseDate))
            INSERT INTO dbo.Schedules (CruiseId, DepartureDate, ReturnDate, DurationLabel, Status, CreatedAt)
            VALUES (@CruiseId, DATEADD(DAY, @Offset, @BaseDate), DATEADD(DAY, @Offset + 1, @BaseDate), N'2 Ngày 1 Đêm', N'Open', GETDATE());

        IF NOT EXISTS (SELECT 1 FROM dbo.Schedules WHERE CruiseId = @CruiseId AND DepartureDate = DATEADD(DAY, @Offset + 4, @BaseDate))
            INSERT INTO dbo.Schedules (CruiseId, DepartureDate, ReturnDate, DurationLabel, Status, CreatedAt)
            VALUES (@CruiseId, DATEADD(DAY, @Offset + 4, @BaseDate), DATEADD(DAY, @Offset + 6, @BaseDate), N'3 Ngày 2 Đêm', N'Open', GETDATE());

        IF NOT EXISTS (SELECT 1 FROM dbo.Schedules WHERE CruiseId = @CruiseId AND DepartureDate = DATEADD(DAY, @Offset + 9, @BaseDate))
            INSERT INTO dbo.Schedules (CruiseId, DepartureDate, ReturnDate, DurationLabel, Status, CreatedAt)
            VALUES (@CruiseId, DATEADD(DAY, @Offset + 9, @BaseDate), DATEADD(DAY, @Offset + 10, @BaseDate), N'2 Ngày 1 Đêm', N'Open', GETDATE());

        IF NOT EXISTS (SELECT 1 FROM dbo.Schedules WHERE CruiseId = @CruiseId AND DepartureDate = DATEADD(DAY, @Offset + 14, @BaseDate))
            INSERT INTO dbo.Schedules (CruiseId, DepartureDate, ReturnDate, DurationLabel, Status, CreatedAt)
            VALUES (@CruiseId, DATEADD(DAY, @Offset + 14, @BaseDate), DATEADD(DAY, @Offset + 16, @BaseDate), N'3 Ngày 2 Đêm', N'Open', GETDATE());
    END

    FETCH NEXT FROM cruise_cur INTO @CruiseId;
END
CLOSE cruise_cur;
DEALLOCATE cruise_cur;
GO

-- 5.4 Khởi tạo Tồn kho phòng (ScheduleCabinInventory) cho mọi lịch trình mở & loại phòng
INSERT INTO dbo.ScheduleCabinInventory (ScheduleId, CabinTypeId, AvailableRooms, PriceOverride)
SELECT
    s.ScheduleId,
    cb.CabinTypeId,
    CASE
        WHEN cb.TotalRooms - ISNULL(booked.UsedRooms, 0) < 0 THEN 0
        ELSE cb.TotalRooms - ISNULL(booked.UsedRooms, 0)
    END AS AvailableRooms,
    NULL AS PriceOverride
FROM dbo.Schedules s
INNER JOIN dbo.Cruises c ON s.CruiseId = c.CruiseId
INNER JOIN dbo.CabinTypes cb ON cb.CruiseId = c.CruiseId
LEFT JOIN (
    SELECT ScheduleId, CabinTypeId, SUM(NumberOfRooms) AS UsedRooms
    FROM dbo.Bookings
    WHERE Status <> N'Cancelled'
    GROUP BY ScheduleId, CabinTypeId
) booked ON booked.ScheduleId = s.ScheduleId AND booked.CabinTypeId = cb.CabinTypeId
WHERE c.IsDeleted = 0
  AND s.Status IN (N'Open', N'Available')
  AND NOT EXISTS (
      SELECT 1 FROM dbo.ScheduleCabinInventory sci
      WHERE sci.ScheduleId = s.ScheduleId AND sci.CabinTypeId = cb.CabinTypeId
  );
GO

-- 5.5 Tạo 6 bài viết Cẩm nang Du lịch (BlogPosts) liên kết FK AuthorId về Admin
DECLARE @AdminId NVARCHAR(450) = (
    SELECT TOP 1 u.Id
    FROM dbo.AspNetUsers u
    INNER JOIN dbo.AspNetUserRoles ur ON u.Id = ur.UserId
    INNER JOIN dbo.AspNetRoles r ON ur.RoleId = r.Id
    WHERE r.Name = N'Admin'
    ORDER BY u.Email
);

DECLARE @Img1 NVARCHAR(500) = COALESCE((SELECT TOP 1 ThumbnailUrl FROM dbo.Cruises WHERE DestinationId = 1 AND IsDeleted = 0 AND ThumbnailUrl IS NOT NULL), N'/images/default-cruise.jpg');
DECLARE @Img2 NVARCHAR(500) = COALESCE((SELECT TOP 1 ThumbnailUrl FROM dbo.Cruises WHERE DestinationId = 2 AND IsDeleted = 0 AND ThumbnailUrl IS NOT NULL), N'/images/default-cruise.jpg');
DECLARE @Img3 NVARCHAR(500) = COALESCE((SELECT TOP 1 ThumbnailUrl FROM dbo.Cruises WHERE DestinationId = 3 AND IsDeleted = 0 AND ThumbnailUrl IS NOT NULL), N'/images/default-cruise.jpg');

DECLARE @BlogSeed TABLE (
    Title NVARCHAR(250), Slug NVARCHAR(250), Summary NVARCHAR(500), Content NVARCHAR(MAX), ThumbnailUrl NVARCHAR(500), DaysAgo INT
);
INSERT INTO @BlogSeed (Title, Slug, Summary, Content, ThumbnailUrl, DaysAgo) VALUES
(
    N'Kinh nghiệm chọn du thuyền Vịnh Hạ Long 5 sao phù hợp nhất cho gia đình',
    N'kinh-nghiem-chon-du-thuyen-ha-long-cho-gia-dinh',
    N'Bí quyết lựa chọn hải trình 2N1Đ hay 3N2Đ, hạng phòng ban công riêng và các hoạt động an toàn cho trẻ nhỏ trên Vịnh Hạ Long.',
    N'<p>Du lịch nghỉ dưỡng trên du thuyền Vịnh Hạ Long ngày càng được nhiều gia đình lựa chọn nhờ sự kết hợp hoàn hảo giữa thiên nhiên kỳ vĩ và dịch vụ trọn gói chuẩn 5 sao.</p><p><strong>1. Chọn lịch trình:</strong> Với gia đình có trẻ nhỏ hoặc người lớn tuổi, hải trình 2 Ngày 1 Đêm là lựa chọn hợp lý để trải nghiệm chèo kayak, thăm hang Sửng Sốt và thưởng thức tiệc hoàng hôn mà không bị mệt.</p><p><strong>2. Chọn hạng cabin:</strong> Hãy ưu tiên các hạng cabin tầng 2 trở lên có ban công riêng hoặc phòng thông nhau (Connecting Cabin) để vừa an toàn vừa có không gian ngắm vịnh tuyệt đẹp.</p>',
    @Img1, 18
),
(
    N'Vịnh Lan Hạ – Viên ngọc xanh bình yên không thể bỏ lỡ năm 2026',
    N'vinh-lan-ha-vien-ngoc-xanh-binh-yen-2026',
    N'Khám phá sự khác biệt của Vịnh Lan Hạ: làn nước trong vắt, làng chài Việt Hải nguyên sơ và những bãi tắm hoang sơ ít tàu qua lại.',
    N'<p>Nằm ở phía đông đảo Cát Bà, Vịnh Lan Hạ sở hữu hơn 400 hòn đảo lớn nhỏ phủ đầy thảm thực vật xanh mướt. Không khí tại đây tĩnh lặng và ít đông đúc hơn so với tuyến trung tâm Hạ Long.</p><p>Du khách đi du thuyền tại Lan Hạ có cơ hội đạp xe xuyên rừng quốc gia Cát Bà vào làng cổ Việt Hải, chèo kayak qua Hang Sáng - Hang Tối và tắm biển ngay cạnh du thuyền.</p>',
    @Img2, 14
),
(
    N'So sánh chi tiết hải trình 2 Ngày 1 Đêm và 3 Ngày 2 Đêm trên vịnh',
    N'so-sanh-hai-trinh-2n1d-va-3n2d-tren-vinh',
    N'Nên đi 2N1Đ hay 3N2Đ? Bài viết phân tích lịch trình, chi phí và trải nghiệm thực tế để bạn tối ưu kỳ nghỉ dưỡng.',
    N'<p><strong>Hải trình 2 Ngày 1 Đêm:</strong> Phù hợp với du khách bận rộn hoặc đi cuối tuần. Bạn vẫn trải nghiệm đầy đủ bữa trưa hải sản, chèo kayak, lớp học nấu ăn và câu mực đêm.</p><p><strong>Hải trình 3 Ngày 2 Đêm:</strong> Có thêm trọn vẹn ngày thứ 2 đi tàu chuyển tải vào sâu các vùng vịnh ít người, thích hợp cho cặp đôi hưởng tuần trăng mật hoặc du khách muốn sống chậm giữa biển trời.</p>',
    @Img3, 10
),
(
    N'Top 5 trải nghiệm ẩm thực tinh hoa trên du thuyền hạng sang',
    N'top-5-trai-nghiem-am-thuc-tren-du-thuyen',
    N'Từ tiệc buffet hải sản Hạ Long tươi sống đến bữa tối fine-dining lãng mạn dưới ánh nến trên boong tàu.',
    N'<p>Ẩm thực luôn là điểm nhấn khó quên trong mỗi chuyến hải trình. Các đầu bếp 5 sao trên du thuyền kết hợp tinh tế giữa hải sản tươi đánh bắt trong ngày như bề bề, hàu nướng, cua biển cùng phong cách trình bày Âu - Á hiện đại.</p><p>Đừng bỏ lỡ tiệc trà chiều Sunset Canapé trên Sundeck lúc 17h30 khi hoàng hôn buông xuống sau những dãy núi đá vôi.</p>',
    @Img1, 7
),
(
    N'Vịnh Bái Tử Long – Lựa chọn hoàn hảo cho người yêu sự riêng tư',
    N'vinh-bai-tu-long-lua-chon-cho-nguoi-yeu-rieng-tu',
    N'Tìm hiểu tuyến du lịch Bái Tử Long với vẻ đẹp hoang sơ, Vườn Quốc gia Bái Tử Long và bãi biển Ban Chân vắng bóng người.',
    N'<p>Nếu bạn muốn tránh xa sự nhộn nhịp và tìm về thiên nhiên nguyên bản, Vịnh Bái Tử Long chính là câu trả lời. Tuyến thăm Vũng Viêng và Hang Thiên Cảnh Sơn mang đến cảm giác thư thái tuyệt đối.</p>',
    @Img3, 4
),
(
    N'Cần chuẩn bị gì khi đi du thuyền ngủ đêm trên vịnh lần đầu?',
    N'can-chuan-bi-gi-khi-di-du-thuyen-ngu-dem',
    N'Checklist giấy tờ tùy thân, trang phục theo mùa, đồ bơi và những lưu ý quan trọng khi làm thủ tục lên tàu tại cảng Tuần Châu / Hạ Long.',
    N'<p><strong>Giấy tờ bắt buộc:</strong> CCCD/Hộ chiếu bản gốc (hoặc VNeID mức 2) và giấy khai sinh bản sao cho trẻ em để làm thủ tục đăng ký lưu trú qua đêm với Cảng vụ.</p><p><strong>Trang phục:</strong> Giày thể thao nhẹ hoặc dép quai hậu cho hoạt động leo hang động, đồ bơi cho chèo kayak, và một bộ trang phục thanh lịch cho bữa tối tại nhà hàng.</p>',
    @Img2, 1
);

INSERT INTO dbo.BlogPosts (Title, Slug, Summary, Content, ThumbnailUrl, AuthorId, IsPublished, PublishedAt, CreatedAt)
SELECT b.Title, b.Slug, b.Summary, b.Content, b.ThumbnailUrl, @AdminId, 1, DATEADD(DAY, -b.DaysAgo, GETDATE()), DATEADD(DAY, -b.DaysAgo, GETDATE())
FROM @BlogSeed b
WHERE NOT EXISTS (SELECT 1 FROM dbo.BlogPosts p WHERE p.Slug = b.Slug);
GO

-- 5.6 Bổ sung đánh giá thực tế cho các du thuyền active chưa có Review nào
--     (Đảm bảo 1 user chỉ review 1 lần / du thuyền để khớp ràng buộc UQ_Reviews_CruiseId_UserId)
DECLARE @AdminReplyId NVARCHAR(450) = (
    SELECT TOP 1 u.Id
    FROM dbo.AspNetUsers u
    INNER JOIN dbo.AspNetUserRoles ur ON u.Id = ur.UserId
    INNER JOIN dbo.AspNetRoles r ON ur.RoleId = r.Id
    WHERE r.Name = N'Admin'
);

DECLARE @CustomerIds TABLE (Idx INT IDENTITY(1,1), UserId NVARCHAR(450));
INSERT INTO @CustomerIds (UserId)
SELECT u.Id
FROM dbo.AspNetUsers u
WHERE u.Id NOT IN (
    SELECT ur.UserId FROM dbo.AspNetUserRoles ur
    INNER JOIN dbo.AspNetRoles r ON ur.RoleId = r.Id
    WHERE r.Name = N'Admin'
);

DECLARE @CustCount INT = (SELECT COUNT(*) FROM @CustomerIds);
IF @CustCount >= 2
BEGIN
    DECLARE @Comments TABLE (Idx INT, Rating INT, Comment NVARCHAR(500), Reply NVARCHAR(500));
    INSERT INTO @Comments VALUES
    (0, 5, N'Du thuyền sang trọng, phòng sạch sẽ view ban công ngắm vịnh cực đẹp. Nhân viên phục vụ rất tận tâm!', N'Cảm ơn quý khách đã tin tưởng lựa chọn Du Thuyền Việt. Hẹn gặp lại quý khách trong hải trình tiếp theo!'),
    (1, 5, N'Đồ ăn hải sản rất tươi ngon, lịch trình chèo kayak và ngắm hoàng hôn trên boong tàu quá tuyệt vời.', NULL),
    (2, 4, N'Trải nghiệm rất đáng tiền, không gian yên tĩnh, phù hợp nghỉ dưỡng cùng gia đình cuối tuần.', N'Trân trọng cảm ơn những chia sẻ quý báu của quý khách!'),
    (3, 5, N'Thủ tục lên tàu nhanh gọn, cabin rộng rãi hơn mong đợi. Chắc chắn sẽ quay lại cùng bạn bè.', NULL),
    (4, 4, N'Cảnh vịnh tuyệt đẹp, hướng dẫn viên nhiệt tình chu đáo. Rất hài lòng với dịch vụ.', NULL);

    DECLARE @TargetCruiseId INT;
    DECLARE rev_cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT CruiseId FROM dbo.Cruises c
    WHERE c.IsDeleted = 0
      AND NOT EXISTS (SELECT 1 FROM dbo.Reviews r WHERE r.CruiseId = c.CruiseId);

    OPEN rev_cur;
    FETCH NEXT FROM rev_cur INTO @TargetCruiseId;
    WHILE @@FETCH_STATUS = 0
    BEGIN
        DECLARE @Pick1 INT = (@TargetCruiseId % @CustCount) + 1;
        DECLARE @Pick2 INT = ((@TargetCruiseId + 2) % @CustCount) + 1;
        IF @Pick2 = @Pick1 SET @Pick2 = (@Pick1 % @CustCount) + 1;

        DECLARE @Uid1 NVARCHAR(450) = (SELECT UserId FROM @CustomerIds WHERE Idx = @Pick1);
        DECLARE @Uid2 NVARCHAR(450) = (SELECT UserId FROM @CustomerIds WHERE Idx = @Pick2);

        DECLARE @CIdx1 INT = @TargetCruiseId % 5;
        DECLARE @CIdx2 INT = (@TargetCruiseId + 1) % 5;

        IF @Uid1 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Reviews WHERE CruiseId = @TargetCruiseId AND UserId = @Uid1)
        BEGIN
            INSERT INTO dbo.Reviews (CruiseId, UserId, BookingId, Rating, Comment, CreatedAt, StaffReply, StaffReplyUserId)
            SELECT @TargetCruiseId, @Uid1, NULL, Rating, Comment, DATEADD(DAY, -(@TargetCruiseId % 20 + 2), GETDATE()),
                   Reply, CASE WHEN Reply IS NOT NULL THEN @AdminReplyId ELSE NULL END
            FROM @Comments WHERE Idx = @CIdx1;
        END

        IF @Uid2 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Reviews WHERE CruiseId = @TargetCruiseId AND UserId = @Uid2)
        BEGIN
            INSERT INTO dbo.Reviews (CruiseId, UserId, BookingId, Rating, Comment, CreatedAt, StaffReply, StaffReplyUserId)
            SELECT @TargetCruiseId, @Uid2, NULL, Rating, Comment, DATEADD(DAY, -(@TargetCruiseId % 10 + 1), GETDATE()),
                   Reply, CASE WHEN Reply IS NOT NULL THEN @AdminReplyId ELSE NULL END
            FROM @Comments WHERE Idx = @CIdx2;
        END

        FETCH NEXT FROM rev_cur INTO @TargetCruiseId;
    END
    CLOSE rev_cur;
    DEALLOCATE rev_cur;
END
GO

-- ============================================================================
-- PHẦN 6: STORED PROCEDURE & VIEWS PHỤC VỤ TRUY VẤN & BÁO CÁO THUẬN LỢI
-- ============================================================================

CREATE OR ALTER PROCEDURE dbo.sp_SyncCruiseRatings
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE c
    SET
        c.ReviewCount = ISNULL(stats.TotalReviews, 0),
        c.AverageRating = ISNULL(stats.AvgRating, 0.0)
    FROM dbo.Cruises c
    LEFT JOIN (
        SELECT
            CruiseId,
            COUNT(*) AS TotalReviews,
            CAST(ROUND(AVG(CAST(Rating AS DECIMAL(5,2))), 1) AS DECIMAL(3,1)) AS AvgRating
        FROM dbo.Reviews
        GROUP BY CruiseId
    ) stats ON stats.CruiseId = c.CruiseId;
END
GO

-- Chạy đồng bộ điểm đánh giá ngay sau khi nâng cấp
EXEC dbo.sp_SyncCruiseRatings;
GO

CREATE OR ALTER VIEW dbo.vw_CruiseOverview
AS
SELECT
    c.CruiseId,
    c.Name AS CruiseName,
    c.Slug,
    d.DestinationId,
    d.Name AS DestinationName,
    c.TotalCabins,
    c.AverageRating,
    c.ReviewCount,
    c.IsActive,
    c.IsDeleted,
    ISNULL((SELECT MIN(cb.BasePrice) FROM dbo.CabinTypes cb WHERE cb.CruiseId = c.CruiseId), 0) AS StartingPrice,
    (SELECT COUNT(*) FROM dbo.CabinTypes cb WHERE cb.CruiseId = c.CruiseId) AS CabinTypeCount,
    (SELECT COUNT(*) FROM dbo.CruiseAmenities ca WHERE ca.CruiseId = c.CruiseId) AS AmenityCount,
    (SELECT COUNT(*) FROM dbo.Schedules s WHERE s.CruiseId = c.CruiseId AND s.DepartureDate > CAST(GETDATE() AS DATE) AND s.Status IN (N'Open', N'Available')) AS UpcomingScheduleCount,
    (SELECT COUNT(*) FROM dbo.CruiseImages ci WHERE ci.CruiseId = c.CruiseId) AS ImageCount
FROM dbo.Cruises c
INNER JOIN dbo.Destinations d ON c.DestinationId = d.DestinationId;
GO

CREATE OR ALTER VIEW dbo.vw_BookingDetails
AS
SELECT
    b.BookingId,
    b.BookingCode,
    b.Status AS BookingStatus,
    b.CreatedAt AS BookedAt,
    b.UserId,
    u.UserName,
    u.FullName AS AccountFullName,
    b.ContactName,
    b.ContactPhone,
    b.ContactEmail,
    c.CruiseId,
    c.Name AS CruiseName,
    d.Name AS DestinationName,
    s.ScheduleId,
    s.DepartureDate,
    s.ReturnDate,
    s.DurationLabel,
    cb.CabinTypeId,
    cb.Name AS CabinName,
    b.NumberOfRooms,
    b.NumberOfGuests,
    p.Code AS PromoCode,
    p.DiscountPercent,
    b.TotalPrice,
    pay.PaymentMethod,
    pay.Status AS PaymentStatus,
    pay.PaidAt
FROM dbo.Bookings b
INNER JOIN dbo.AspNetUsers u ON b.UserId = u.Id
INNER JOIN dbo.Schedules s ON b.ScheduleId = s.ScheduleId
INNER JOIN dbo.Cruises c ON s.CruiseId = c.CruiseId
INNER JOIN dbo.Destinations d ON c.DestinationId = d.DestinationId
INNER JOIN dbo.CabinTypes cb ON b.CabinTypeId = cb.CabinTypeId
LEFT JOIN dbo.Promotions p ON b.PromotionId = p.PromotionId
OUTER APPLY (
    SELECT TOP 1 PaymentMethod, Status, PaidAt
    FROM dbo.Payments
    WHERE BookingId = b.BookingId
    ORDER BY PaymentId DESC
) pay;
GO

CREATE OR ALTER VIEW dbo.vw_RevenueSummary
AS
SELECT
    YEAR(b.CreatedAt) AS RevenueYear,
    MONTH(b.CreatedAt) AS RevenueMonth,
    c.CruiseId,
    c.Name AS CruiseName,
    COUNT(DISTINCT b.BookingId) AS TotalBookings,
    SUM(CASE WHEN b.Status IN (N'Confirmed', N'Completed') THEN b.TotalPrice ELSE 0 END) AS ConfirmedRevenue,
    SUM(CASE WHEN b.Status = N'Pending' THEN b.TotalPrice ELSE 0 END) AS PendingRevenue,
    SUM(CASE WHEN b.Status = N'Cancelled' THEN 1 ELSE 0 END) AS CancelledCount
FROM dbo.Bookings b
INNER JOIN dbo.Schedules s ON b.ScheduleId = s.ScheduleId
INNER JOIN dbo.Cruises c ON s.CruiseId = c.CruiseId
GROUP BY YEAR(b.CreatedAt), MONTH(b.CreatedAt), c.CruiseId, c.Name;
GO

PRINT N'=== NÂNG CẤP DATABASE DUTHUYENVITDB HOÀN TẤT ===';
GO
