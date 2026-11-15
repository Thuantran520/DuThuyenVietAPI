-- ============================================================================
-- NÂNG CẤP KIẾN TRÚC DATABASE: PRODUCTS (CHA) -> CRUISES & HOTELS (CON)
-- + SEO METADATA + UNIFIED BOOKINGS + ROLES (MERCHANDISER, IT, ACCOUNTANT)
-- ============================================================================

USE [DuThuyenVietDB];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- ============================================================================
-- PHẦN 1: BỔ SUNG CÁC VAI TRÒ MỚI (Merchandiser, IT) VÀO AspNetRoles
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM dbo.AspNetRoles WHERE NormalizedName = N'MERCHANDISER')
BEGIN
    INSERT INTO dbo.AspNetRoles (Id, Name, NormalizedName, ConcurrencyStamp)
    VALUES (CAST(NEWID() AS NVARCHAR(450)), N'Merchandiser', N'MERCHANDISER', CAST(NEWID() AS NVARCHAR(MAX)));
END

IF NOT EXISTS (SELECT 1 FROM dbo.AspNetRoles WHERE NormalizedName = N'IT')
BEGIN
    INSERT INTO dbo.AspNetRoles (Id, Name, NormalizedName, ConcurrencyStamp)
    VALUES (CAST(NEWID() AS NVARCHAR(450)), N'IT', N'IT', CAST(NEWID() AS NVARCHAR(MAX)));
END
GO

-- ============================================================================
-- PHẦN 2: BẢNG CHA dbo.Products & CỘT SEO CHO TOÀN HỆ THỐNG
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'Products')
BEGIN
    CREATE TABLE dbo.Products (
        ProductId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        ProductType NVARCHAR(20) NOT NULL, -- 'Cruise' | 'Hotel'
        DestinationId INT NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Slug NVARCHAR(250) NOT NULL,
        ShortDescription NVARCHAR(500) NULL,
        Description NVARCHAR(MAX) NULL,
        ThumbnailUrl NVARCHAR(500) NULL,
        StartingPrice DECIMAL(18,2) NOT NULL CONSTRAINT DF_Products_StartingPrice DEFAULT 0,
        AverageRating DECIMAL(3,1) NOT NULL CONSTRAINT DF_Products_AverageRating DEFAULT 0,
        ReviewCount INT NOT NULL CONSTRAINT DF_Products_ReviewCount DEFAULT 0,
        IsActive BIT NOT NULL CONSTRAINT DF_Products_IsActive DEFAULT 1,
        IsDeleted BIT NOT NULL CONSTRAINT DF_Products_IsDeleted DEFAULT 0,
        -- SEO Metadata chuẩn Google / OpenGraph
        MetaTitle NVARCHAR(160) NULL,
        MetaDescription NVARCHAR(320) NULL,
        MetaKeywords NVARCHAR(300) NULL,
        CanonicalUrl NVARCHAR(300) NULL,
        OgImageUrl NVARCHAR(500) NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_Products_CreatedAt DEFAULT GETDATE(),
        UpdatedAt DATETIME2 NULL,
        CONSTRAINT CK_Products_Type CHECK (ProductType IN (N'Cruise', N'Hotel')),
        CONSTRAINT UQ_Products_Slug UNIQUE (Slug),
        CONSTRAINT FK_Products_Destinations FOREIGN KEY (DestinationId) REFERENCES dbo.Destinations(DestinationId)
    );
END
GO

-- Index cho bảng Products
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Products_Type_Active_Deleted' AND object_id = OBJECT_ID(N'dbo.Products'))
    CREATE NONCLUSTERED INDEX IX_Products_Type_Active_Deleted ON dbo.Products (ProductType, IsDeleted, IsActive, DestinationId) INCLUDE (Name, Slug, StartingPrice, AverageRating);
GO

-- Bổ sung cột SEO cho BlogPosts và Destinations
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.BlogPosts') AND name = N'MetaTitle')
    ALTER TABLE dbo.BlogPosts ADD MetaTitle NVARCHAR(160) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.BlogPosts') AND name = N'MetaDescription')
    ALTER TABLE dbo.BlogPosts ADD MetaDescription NVARCHAR(320) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.BlogPosts') AND name = N'MetaKeywords')
    ALTER TABLE dbo.BlogPosts ADD MetaKeywords NVARCHAR(300) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.BlogPosts') AND name = N'CanonicalUrl')
    ALTER TABLE dbo.BlogPosts ADD CanonicalUrl NVARCHAR(300) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Destinations') AND name = N'MetaTitle')
    ALTER TABLE dbo.Destinations ADD MetaTitle NVARCHAR(160) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Destinations') AND name = N'MetaDescription')
    ALTER TABLE dbo.Destinations ADD MetaDescription NVARCHAR(320) NULL;
GO

-- ============================================================================
-- PHẦN 3: LIÊN KẾT BẢNG CON dbo.Cruises -> dbo.Products
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Cruises') AND name = N'ProductId')
BEGIN
    ALTER TABLE dbo.Cruises ADD ProductId INT NULL;
END
GO

-- Backfill Product cha cho toàn bộ Cruise hiện có (nếu chưa có ProductId)
DECLARE @cId INT;
DECLARE cur_cruises CURSOR LOCAL FAST_FORWARD FOR
SELECT CruiseId FROM dbo.Cruises WHERE ProductId IS NULL ORDER BY CruiseId;

OPEN cur_cruises;
FETCH NEXT FROM cur_cruises INTO @cId;
WHILE @@FETCH_STATUS = 0
BEGIN
    DECLARE @cSlug NVARCHAR(250), @cName NVARCHAR(200), @cDest INT, @cShort NVARCHAR(500), @cDesc NVARCHAR(MAX),
            @cThumb NVARCHAR(500), @cAvg DECIMAL(3,1), @cRev INT, @cActive BIT, @cDel BIT, @cCreated DATETIME2, @cUpd DATETIME2, @cStartPrice DECIMAL(18,2);

    SELECT
        @cSlug = Slug, @cName = Name, @cDest = DestinationId, @cShort = ShortDescription, @cDesc = Description,
        @cThumb = ThumbnailUrl, @cAvg = AverageRating, @cRev = ReviewCount, @cActive = IsActive, @cDel = IsDeleted,
        @cCreated = CreatedAt, @cUpd = UpdatedAt
    FROM dbo.Cruises WHERE CruiseId = @cId;

    SET @cStartPrice = ISNULL((SELECT MIN(BasePrice) FROM dbo.CabinTypes WHERE CruiseId = @cId), 0);

    -- Đảm bảo Slug không trùng trong Products
    DECLARE @finalSlug NVARCHAR(250) = CASE
        WHEN EXISTS (SELECT 1 FROM dbo.Products WHERE Slug = @cSlug) THEN @cSlug + N'-cruise-' + CAST(@cId AS NVARCHAR(20))
        ELSE @cSlug
    END;

    DECLARE @existingProdId INT = (
        SELECT TOP 1 ProductId FROM dbo.Products WHERE CanonicalUrl = N'/du-thuyen/' + CAST(@cId AS NVARCHAR(20)) + N'-' + @cSlug
    );

    IF @existingProdId IS NULL
    BEGIN
        INSERT INTO dbo.Products (
            ProductType, DestinationId, Name, Slug, ShortDescription, Description, ThumbnailUrl,
            StartingPrice, AverageRating, ReviewCount, IsActive, IsDeleted,
            MetaTitle, MetaDescription, MetaKeywords, CanonicalUrl, OgImageUrl, CreatedAt, UpdatedAt
        )
        VALUES (
            N'Cruise', @cDest, @cName, @finalSlug, @cShort, @cDesc, @cThumb,
            @cStartPrice, @cAvg, @cRev, @cActive, @cDel,
            LEFT(@cName + N' - Du Thuyền 5 Sao Vịnh Hạ Long | DuThuyenViet', 160),
            LEFT(COALESCE(NULLIF(@cShort, N''), @cName + N' sang trọng với lịch trình 2N1Đ, 3N2Đ giá tốt nhất tại Du Thuyền Việt.'), 320),
            @cName + N', du thuyền hạ long, đặt phòng du thuyền',
            N'/du-thuyen/' + CAST(@cId AS NVARCHAR(20)) + N'-' + @cSlug,
            @cThumb,
            @cCreated, @cUpd
        );
        SET @existingProdId = SCOPE_IDENTITY();
    END

    UPDATE dbo.Cruises SET ProductId = @existingProdId WHERE CruiseId = @cId;

    FETCH NEXT FROM cur_cruises INTO @cId;
END
CLOSE cur_cruises;
DEALLOCATE cur_cruises;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Cruises_Products')
BEGIN
    ALTER TABLE dbo.Cruises WITH CHECK
    ADD CONSTRAINT FK_Cruises_Products FOREIGN KEY (ProductId) REFERENCES dbo.Products(ProductId);
END

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_Cruises_ProductId' AND object_id = OBJECT_ID(N'dbo.Cruises'))
    CREATE UNIQUE NONCLUSTERED INDEX UQ_Cruises_ProductId ON dbo.Cruises (ProductId) WHERE ProductId IS NOT NULL;
GO

-- ============================================================================
-- PHẦN 4: BẢNG CON dbo.Hotels & PHÒNG KHÁCH SẠN Ở VỊNH HẠ LONG
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'Hotels')
BEGIN
    CREATE TABLE dbo.Hotels (
        HotelId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        ProductId INT NOT NULL UNIQUE,
        DestinationId INT NOT NULL,
        Name NVARCHAR(200) NOT NULL,
        Slug NVARCHAR(250) NOT NULL UNIQUE,
        StarRating INT NOT NULL CONSTRAINT DF_Hotels_StarRating DEFAULT 5,
        Address NVARCHAR(300) NOT NULL,
        District NVARCHAR(100) NULL, -- Bãi Cháy, Tuần Châu, Hòn Gai, Cát Bà
        CheckInTime NVARCHAR(10) NOT NULL CONSTRAINT DF_Hotels_CheckIn DEFAULT N'14:00',
        CheckOutTime NVARCHAR(10) NOT NULL CONSTRAINT DF_Hotels_CheckOut DEFAULT N'12:00',
        DistanceToBayKm DECIMAL(5,2) NULL,
        TotalRooms INT NOT NULL CONSTRAINT DF_Hotels_TotalRooms DEFAULT 20,
        ShortDescription NVARCHAR(500) NULL,
        Description NVARCHAR(MAX) NULL,
        ThumbnailUrl NVARCHAR(500) NULL,
        AverageRating DECIMAL(3,1) NOT NULL CONSTRAINT DF_Hotels_AvgRating DEFAULT 0,
        ReviewCount INT NOT NULL CONSTRAINT DF_Hotels_ReviewCount DEFAULT 0,
        IsActive BIT NOT NULL CONSTRAINT DF_Hotels_IsActive DEFAULT 1,
        IsDeleted BIT NOT NULL CONSTRAINT DF_Hotels_IsDeleted DEFAULT 0,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_Hotels_CreatedAt DEFAULT GETDATE(),
        UpdatedAt DATETIME2 NULL,
        CONSTRAINT CK_Hotels_StarRating CHECK (StarRating BETWEEN 1 AND 5),
        CONSTRAINT CK_Hotels_TotalRooms CHECK (TotalRooms > 0),
        CONSTRAINT FK_Hotels_Products FOREIGN KEY (ProductId) REFERENCES dbo.Products(ProductId),
        CONSTRAINT FK_Hotels_Destinations FOREIGN KEY (DestinationId) REFERENCES dbo.Destinations(DestinationId)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'HotelRoomTypes')
BEGIN
    CREATE TABLE dbo.HotelRoomTypes (
        HotelRoomTypeId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        HotelId INT NOT NULL,
        Name NVARCHAR(150) NOT NULL,
        Description NVARCHAR(500) NULL,
        BedType NVARCHAR(80) NULL,
        AreaSqm INT NULL,
        MaxOccupancy INT NOT NULL CONSTRAINT DF_HotelRoomTypes_MaxOcc DEFAULT 2,
        PricePerNight DECIMAL(18,2) NOT NULL,
        TotalRooms INT NOT NULL CONSTRAINT DF_HotelRoomTypes_TotalRooms DEFAULT 5,
        BreakfastIncluded BIT NOT NULL CONSTRAINT DF_HotelRoomTypes_Breakfast DEFAULT 1,
        SeaView BIT NOT NULL CONSTRAINT DF_HotelRoomTypes_SeaView DEFAULT 0,
        ImageUrl NVARCHAR(500) NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_HotelRoomTypes_IsActive DEFAULT 1,
        CONSTRAINT CK_HotelRoomTypes_Price CHECK (PricePerNight >= 0),
        CONSTRAINT CK_HotelRoomTypes_Counts CHECK (MaxOccupancy > 0 AND TotalRooms > 0),
        CONSTRAINT FK_HotelRoomTypes_Hotels FOREIGN KEY (HotelId) REFERENCES dbo.Hotels(HotelId) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'HotelImages')
BEGIN
    CREATE TABLE dbo.HotelImages (
        HotelImageId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        HotelId INT NOT NULL,
        ImageUrl NVARCHAR(500) NOT NULL,
        Caption NVARCHAR(200) NULL,
        DisplayOrder INT NOT NULL CONSTRAINT DF_HotelImages_Order DEFAULT 0,
        CONSTRAINT FK_HotelImages_Hotels FOREIGN KEY (HotelId) REFERENCES dbo.Hotels(HotelId) ON DELETE CASCADE
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = N'HotelAmenities')
BEGIN
    CREATE TABLE dbo.HotelAmenities (
        HotelId INT NOT NULL,
        AmenityId INT NOT NULL,
        CONSTRAINT PK_HotelAmenities PRIMARY KEY (HotelId, AmenityId),
        CONSTRAINT FK_HotelAmenities_Hotels FOREIGN KEY (HotelId) REFERENCES dbo.Hotels(HotelId) ON DELETE CASCADE,
        CONSTRAINT FK_HotelAmenities_Amenities FOREIGN KEY (AmenityId) REFERENCES dbo.Amenities(AmenityId) ON DELETE CASCADE
    );
END
GO

-- ============================================================================
-- PHẦN 5: MỞ RỘNG BẢNG Bookings HỖ TRỢ CẢ DU THUYỀN & KHÁCH SẠN HẠ LONG
-- ============================================================================
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'ScheduleId' AND is_nullable = 0)
    ALTER TABLE dbo.Bookings ALTER COLUMN ScheduleId INT NULL;

IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'CabinTypeId' AND is_nullable = 0)
    ALTER TABLE dbo.Bookings ALTER COLUMN CabinTypeId INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'BookingType')
    ALTER TABLE dbo.Bookings ADD BookingType NVARCHAR(20) NOT NULL CONSTRAINT DF_Bookings_BookingType DEFAULT N'Cruise';

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'ProductId')
    ALTER TABLE dbo.Bookings ADD ProductId INT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'HotelRoomTypeId')
    ALTER TABLE dbo.Bookings ADD HotelRoomTypeId INT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'CheckInDate')
    ALTER TABLE dbo.Bookings ADD CheckInDate DATE NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'CheckOutDate')
    ALTER TABLE dbo.Bookings ADD CheckOutDate DATE NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.Bookings') AND name = N'Nights')
    ALTER TABLE dbo.Bookings ADD Nights INT NULL;
GO

-- Backfill ProductId cho toàn bộ Bookings cũ
UPDATE b
SET b.ProductId = c.ProductId
FROM dbo.Bookings b
INNER JOIN dbo.Schedules s ON b.ScheduleId = s.ScheduleId
INNER JOIN dbo.Cruises c ON s.CruiseId = c.CruiseId
WHERE b.ProductId IS NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Bookings_Products')
    ALTER TABLE dbo.Bookings WITH CHECK ADD CONSTRAINT FK_Bookings_Products FOREIGN KEY (ProductId) REFERENCES dbo.Products(ProductId);

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Bookings_HotelRoomTypes')
    ALTER TABLE dbo.Bookings WITH CHECK ADD CONSTRAINT FK_Bookings_HotelRoomTypes FOREIGN KEY (HotelRoomTypeId) REFERENCES dbo.HotelRoomTypes(HotelRoomTypeId);

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_Bookings_Type')
    ALTER TABLE dbo.Bookings WITH CHECK ADD CONSTRAINT CK_Bookings_Type CHECK (BookingType IN (N'Cruise', N'Hotel'));

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bookings_ProductId_BookingType' AND object_id = OBJECT_ID(N'dbo.Bookings'))
    CREATE NONCLUSTERED INDEX IX_Bookings_ProductId_BookingType ON dbo.Bookings (ProductId, BookingType, Status) INCLUDE (TotalPrice, CreatedAt);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bookings_HotelRoomTypeId_Dates' AND object_id = OBJECT_ID(N'dbo.Bookings'))
    CREATE NONCLUSTERED INDEX IX_Bookings_HotelRoomTypeId_Dates ON dbo.Bookings (HotelRoomTypeId, CheckInDate, CheckOutDate) WHERE HotelRoomTypeId IS NOT NULL;
GO

-- ============================================================================
-- PHẦN 6: SEED 6 KHÁCH SẠN HẠ LONG ĐẲNG CẤP + HẠNG PHÒNG + TIỆN ÍCH + SEO
-- ============================================================================
DECLARE @HotelSeed TABLE (
    Name NVARCHAR(200), Slug NVARCHAR(250), DestId INT, Star INT, Address NVARCHAR(300), District NVARCHAR(100),
    DistKm DECIMAL(5,2), TotalRooms INT, ShortDesc NVARCHAR(500), FullDesc NVARCHAR(MAX), Thumb NVARCHAR(500),
    AvgRating DECIMAL(3,1), RevCount INT,
    R1Name NVARCHAR(150), R1Bed NVARCHAR(80), R1Area INT, R1Price DECIMAL(18,2), R1View BIT,
    R2Name NVARCHAR(150), R2Bed NVARCHAR(80), R2Area INT, R2Price DECIMAL(18,2), R2View BIT
);

INSERT INTO @HotelSeed VALUES
(
    N'Wyndham Legend Halong Hotel', N'wyndham-legend-halong-hotel', 1, 5,
    N'Số 12 Đường Hạ Long, Phường Bãi Cháy, TP. Hạ Long, Quảng Ninh', N'Bãi Cháy', 0.20, 217,
    N'Khách sạn 5 sao quốc tế nằm bên bờ vịnh Bãi Cháy, tầm nhìn trực diện cầu Bãi Cháy và Vịnh Hạ Long.',
    N'<p>Wyndham Legend Halong tọa lạc tại vị trí vàng trên đường Hạ Long, cách bãi biển Bãi Cháy chỉ vài bước chân và rất thuận tiện di chuyển ra Cảng tàu khách quốc tế Hạ Long.</p><p>Khách sạn sở hữu bể bơi ngoài trời ngắm vịnh, hệ thống nhà hàng Á - Âu đẳng cấp và 217 phòng nghỉ rộng rãi có ban công riêng.</p>',
    N'/images/hero-bg.jpg', 4.8, 124,
    N'Superior Hướng Thành Phố', N'1 Giường Đôi / 2 Giường Đơn', 33, 2150000, 0,
    N'Deluxe Ban Công Hướng Vịnh', N'1 Giường King', 40, 2950000, 1
),
(
    N'Vinpearl Resort & Spa Hạ Long', N'vinpearl-resort-spa-ha-long', 1, 5,
    N'Đảo Rều, Phường Bãi Cháy, TP. Hạ Long, Quảng Ninh', N'Đảo Rều - Bãi Cháy', 0.05, 384,
    N'Khu nghỉ dưỡng 5 sao độc bản nằm trọn trên Đảo Rều giữa biển khơi, tầm nhìn 360 độ ra Vịnh Hạ Long.',
    N'<p>Lấy cảm hứng từ Nhà hát thành phố Rennes (Pháp), Vinpearl Resort & Spa Hạ Long mang vẻ đẹp kiến trúc tân cổ điển tráng lệ với 4 mặt hướng biển.</p><p>Du khách được miễn phí tàu cao tốc khứ hồi ra đảo, sử dụng bãi biển riêng, hồ bơi bốn mùa và khu Akoya Spa trên mặt biển.</p>',
    N'/images/default-cruise.jpg', 4.9, 218,
    N'Deluxe Hướng Vườn', N'1 Giường King / Twin', 38, 3450000, 0,
    N'Deluxe Ocean View Ban Công Rộng', N'1 Giường King', 42, 4250000, 1
),
(
    N'Mường Thanh Luxury Quảng Ninh', N'muong-thanh-luxury-quang-ninh', 1, 5,
    N'Khu 2, Đường Hạ Long, Phường Bãi Cháy, TP. Hạ Long', N'Bãi Cháy', 0.35, 320,
    N'Khách sạn 5 sao biểu tượng ngay trung tâm du lịch Bãi Cháy, gần Sun World Hạ Long và cảng tàu.',
    N'<p>Sở hữu 34 tầng cao nổi bật bên bờ vịnh, Mường Thanh Luxury Quảng Ninh mang đến tầm nhìn toàn cảnh Vịnh Hạ Long từ trên cao cùng dịch vụ ẩm thực hải sản Quảng Ninh đặc sắc.</p>',
    N'/images/default-cabin.jpg', 4.6, 95,
    N'Deluxe Twin Hướng Phố', N'2 Giường Đơn', 32, 1650000, 0,
    N'Executive Suite Hướng Vịnh', N'1 Giường King Lớn', 64, 2850000, 1
),
(
    N'FLC Grand Hotel Halong', N'flc-grand-hotel-halong', 1, 5,
    N'Đồi Văn Nghệ, Đường Nguyễn Văn Cừ, Hòn Gai, TP. Hạ Long', N'Hòn Gai', 1.20, 649,
    N'Tổ hợp nghỉ dưỡng trên đỉnh đồi với sân golf 18 hố quốc tế và hồ bơi vô cực ngắm toàn vịnh.',
    N'<p>Nằm trên đỉnh đồi cao tại Hòn Gai, FLC Grand Hotel Halong tự hào với tầm nhìn ngoạn mục ôm trọn Vịnh Hạ Long và thành phố biển rực rỡ về đêm.</p>',
    N'/images/hero-bg.jpg', 4.7, 152,
    N'Deluxe Golf View', N'1 Giường King / Twin', 45, 2290000, 0,
    N'Grand Suite Panorama Vịnh', N'1 Giường King', 85, 3890000, 1
),
(
    N'Paradise Suites Hotel Tuần Châu', N'paradise-suites-hotel-tuan-chau', 1, 4,
    N'Đảo Tuần Châu, TP. Hạ Long, Quảng Ninh', N'Tuần Châu', 0.15, 156,
    N'Khách sạn boutique 4 sao cao cấp ngay sát Cảng Tuần Châu — điểm dừng chân lý tưởng trước hoặc sau chuyến du thuyền.',
    N'<p>Tọa lạc ngay trung tâm Đảo Ngọc Tuần Châu, Paradise Suites Hotel kết nối chỉ 2 phút đi bộ tới bến tàu du thuyền và bãi biển riêng Paradise Bay.</p>',
    N'/images/default-cruise.jpg', 4.7, 86,
    N'Classic Suite Tuần Châu', N'1 Giường Queen / Twin', 32, 1490000, 0,
    N'Trend Suite Ban Công Biển', N'1 Giường King', 38, 1990000, 1
),
(
    N'Citadines Marina Halong', N'citadines-marina-halong', 1, 5,
    N'Bán đảo 3, Khu đô thị Hạ Long Marina, Bãi Cháy, Quảng Ninh', N'Hùng Thắng - Bãi Cháy', 0.40, 290,
    N'Căn hộ khách sạn 5 sao hiện đại với đầy đủ bếp riêng, ban công ngắm vịnh và 2 hồ bơi vô cực.',
    N'<p>Citadines Marina Halong phù hợp cho gia đình và nhóm bạn muốn không gian rộng rãi, có phòng khách riêng và khu vực bếp tiện nghi bên bờ vịnh di sản.</p>',
    N'/images/default-cabin.jpg', 4.7, 74,
    N'Studio Deluxe Hướng Biển', N'1 Giường King', 34, 1790000, 1,
    N'Căn Hộ 2 Phòng Ngủ Gia Đình', N'2 Phòng Ngủ Riêng', 72, 3290000, 1
);

DECLARE @hName NVARCHAR(200), @hSlug NVARCHAR(250), @hDest INT, @hStar INT, @hAddr NVARCHAR(300), @hDist NVARCHAR(100),
        @hKm DECIMAL(5,2), @hTot INT, @hShort NVARCHAR(500), @hFull NVARCHAR(MAX), @hThumb NVARCHAR(500),
        @hAvg DECIMAL(3,1), @hRev INT,
        @r1Name NVARCHAR(150), @r1Bed NVARCHAR(80), @r1Area INT, @r1Price DECIMAL(18,2), @r1View BIT,
        @r2Name NVARCHAR(150), @r2Bed NVARCHAR(80), @r2Area INT, @r2Price DECIMAL(18,2), @r2View BIT;

DECLARE cur_h CURSOR LOCAL FAST_FORWARD FOR
SELECT * FROM @HotelSeed;

OPEN cur_h;
FETCH NEXT FROM cur_h INTO @hName, @hSlug, @hDest, @hStar, @hAddr, @hDist, @hKm, @hTot, @hShort, @hFull, @hThumb,
    @hAvg, @hRev, @r1Name, @r1Bed, @r1Area, @r1Price, @r1View, @r2Name, @r2Bed, @r2Area, @r2Price, @r2View;

WHILE @@FETCH_STATUS = 0
BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Hotels WHERE Slug = @hSlug)
    BEGIN
        INSERT INTO dbo.Products (
            ProductType, DestinationId, Name, Slug, ShortDescription, Description, ThumbnailUrl,
            StartingPrice, AverageRating, ReviewCount, IsActive, IsDeleted,
            MetaTitle, MetaDescription, MetaKeywords, CanonicalUrl, OgImageUrl, CreatedAt
        )
        VALUES (
            N'Hotel', @hDest, @hName, @hSlug, @hShort, @hFull, @hThumb,
            @r1Price, @hAvg, @hRev, 1, 0,
            LEFT(@hName + N' - Khách Sạn Vịnh Hạ Long ' + CAST(@hStar AS NVARCHAR(2)) + N' Sao | DuThuyenViet', 160),
            LEFT(@hShort, 320),
            @hName + N', khách sạn hạ long, đặt phòng ' + COALESCE(@hDist, N'bãi cháy'),
            NULL, @hThumb, GETDATE()
        );
        DECLARE @newProdId INT = SCOPE_IDENTITY();

        INSERT INTO dbo.Hotels (
            ProductId, DestinationId, Name, Slug, StarRating, Address, District,
            CheckInTime, CheckOutTime, DistanceToBayKm, TotalRooms,
            ShortDescription, Description, ThumbnailUrl, AverageRating, ReviewCount, IsActive, IsDeleted, CreatedAt
        )
        VALUES (
            @newProdId, @hDest, @hName, @hSlug, @hStar, @hAddr, @hDist,
            N'14:00', N'12:00', @hKm, @hTot,
            @hShort, @hFull, @hThumb, @hAvg, @hRev, 1, 0, GETDATE()
        );
        DECLARE @newHotelId INT = SCOPE_IDENTITY();

        -- Cập nhật CanonicalUrl chuẩn theo HotelId
        UPDATE dbo.Products
        SET CanonicalUrl = N'/khach-san/' + CAST(@newHotelId AS NVARCHAR(20)) + N'-' + @hSlug
        WHERE ProductId = @newProdId;

        INSERT INTO dbo.HotelRoomTypes (HotelId, Name, Description, BedType, AreaSqm, MaxOccupancy, PricePerNight, TotalRooms, BreakfastIncluded, SeaView, ImageUrl, IsActive)
        VALUES
        (@newHotelId, @r1Name, N'Phòng tiêu chuẩn đầy đủ tiện nghi cao cấp, bao gồm ăn sáng buffet cho 2 khách.', @r1Bed, @r1Area, 2, @r1Price, 15, 1, @r1View, N'/images/default-cabin.jpg', 1),
        (@newHotelId, @r2Name, N'Hạng phòng cao cấp không gian rộng rãi, tầm nhìn đẹp và đặc quyền tiện ích 5 sao.', @r2Bed, @r2Area, 3, @r2Price, 8, 1, @r2View, @hThumb, 1);

        INSERT INTO dbo.HotelImages (HotelId, ImageUrl, Caption, DisplayOrder)
        VALUES
        (@newHotelId, @hThumb, @hName + N' - Toàn cảnh', 1),
        (@newHotelId, N'/images/default-cabin.jpg', N'Không gian phòng nghỉ sang trọng', 2),
        (@newHotelId, N'/images/default-cruise.jpg', N'Khung cảnh Vịnh Hạ Long gần khách sạn', 3);

        INSERT INTO dbo.HotelAmenities (HotelId, AmenityId)
        SELECT @newHotelId, AmenityId
        FROM dbo.Amenities
        WHERE Name IN (
            N'Hồ Bơi 4 Mùa Trên Boong', N'Spa & Massage Trị Liệu', N'Wifi Miễn Phí Toàn Tàu',
            N'Ban Công Riêng Hướng Vịnh', N'Phòng Gia Đình Kết Nối', N'Xe Limousine Đưa Đón 2 Chiều'
        );
    END

    FETCH NEXT FROM cur_h INTO @hName, @hSlug, @hDest, @hStar, @hAddr, @hDist, @hKm, @hTot, @hShort, @hFull, @hThumb,
        @hAvg, @hRev, @r1Name, @r1Bed, @r1Area, @r1Price, @r1View, @r2Name, @r2Bed, @r2Area, @r2Price, @r2View;
END
CLOSE cur_h;
DEALLOCATE cur_h;
GO

-- Backfill SEO cho BlogPosts và Destinations hiện có
UPDATE dbo.BlogPosts
SET
    MetaTitle = COALESCE(MetaTitle, LEFT(Title + N' | Cẩm Nang Du Thuyền Việt', 160)),
    MetaDescription = COALESCE(MetaDescription, LEFT(COALESCE(Summary, Title), 320)),
    MetaKeywords = COALESCE(MetaKeywords, N'cẩm nang hạ long, kinh nghiệm du thuyền, du lịch quảng ninh'),
    CanonicalUrl = COALESCE(CanonicalUrl, N'/cam-nang/' + Slug);

UPDATE dbo.Destinations
SET
    MetaTitle = COALESCE(MetaTitle, LEFT(Name + N' - Du Thuyền & Khách Sạn Sang Trọng', 160)),
    MetaDescription = COALESCE(MetaDescription, LEFT(COALESCE(Description, Name), 320));
GO

-- ============================================================================
-- PHẦN 7: CẬP NHẬT VIEWS ĐỂ HỖ TRỢ CẢ PRODUCTS, CRUISES, HOTELS & BOOKINGS
-- ============================================================================
CREATE OR ALTER VIEW dbo.vw_ProductCatalog
AS
SELECT
    p.ProductId,
    p.ProductType,
    p.Name,
    p.Slug,
    p.DestinationId,
    d.Name AS DestinationName,
    p.StartingPrice,
    p.AverageRating,
    p.ReviewCount,
    p.ThumbnailUrl,
    p.MetaTitle,
    p.MetaDescription,
    p.CanonicalUrl,
    p.IsActive,
    p.IsDeleted,
    c.CruiseId,
    h.HotelId,
    h.StarRating,
    h.District
FROM dbo.Products p
INNER JOIN dbo.Destinations d ON p.DestinationId = d.DestinationId
LEFT JOIN dbo.Cruises c ON c.ProductId = p.ProductId
LEFT JOIN dbo.Hotels h ON h.ProductId = p.ProductId;
GO

CREATE OR ALTER VIEW dbo.vw_BookingDetails
AS
SELECT
    b.BookingId,
    b.BookingCode,
    b.BookingType,
    b.Status AS BookingStatus,
    b.CreatedAt AS BookedAt,
    b.UserId,
    u.UserName,
    u.FullName AS AccountFullName,
    b.ContactName,
    b.ContactPhone,
    b.ContactEmail,
    COALESCE(p.ProductId, c.ProductId) AS ProductId,
    COALESCE(p.Name, c.Name, h.Name) AS ProductName,
    d.Name AS DestinationName,
    s.ScheduleId,
    COALESCE(CAST(s.DepartureDate AS DATE), b.CheckInDate) AS StartDate,
    COALESCE(CAST(s.ReturnDate AS DATE), b.CheckOutDate) AS EndDate,
    s.DurationLabel,
    b.Nights,
    COALESCE(cb.Name, hr.Name) AS RoomOrCabinName,
    b.NumberOfRooms,
    b.NumberOfGuests,
    pr.Code AS PromoCode,
    pr.DiscountPercent,
    b.TotalPrice,
    pay.PaymentMethod,
    pay.Status AS PaymentStatus,
    pay.PaidAt
FROM dbo.Bookings b
INNER JOIN dbo.AspNetUsers u ON b.UserId = u.Id
LEFT JOIN dbo.Products p ON b.ProductId = p.ProductId
LEFT JOIN dbo.Schedules s ON b.ScheduleId = s.ScheduleId
LEFT JOIN dbo.Cruises c ON s.CruiseId = c.CruiseId
LEFT JOIN dbo.CabinTypes cb ON b.CabinTypeId = cb.CabinTypeId
LEFT JOIN dbo.HotelRoomTypes hr ON b.HotelRoomTypeId = hr.HotelRoomTypeId
LEFT JOIN dbo.Hotels h ON hr.HotelId = h.HotelId
LEFT JOIN dbo.Destinations d ON COALESCE(p.DestinationId, c.DestinationId, h.DestinationId) = d.DestinationId
LEFT JOIN dbo.Promotions pr ON b.PromotionId = pr.PromotionId
OUTER APPLY (
    SELECT TOP 1 PaymentMethod, Status, PaidAt
    FROM dbo.Payments
    WHERE BookingId = b.BookingId AND Status <> N'Superseded'
    ORDER BY PaymentId DESC
) pay;
GO

CREATE OR ALTER VIEW dbo.vw_RevenueSummary
AS
SELECT
    YEAR(b.CreatedAt) AS RevenueYear,
    MONTH(b.CreatedAt) AS RevenueMonth,
    b.BookingType,
    COALESCE(p.ProductId, c.ProductId) AS ProductId,
    COALESCE(p.Name, c.Name, h.Name) AS ProductName,
    COUNT(DISTINCT b.BookingId) AS TotalBookings,
    SUM(CASE WHEN b.Status IN (N'Confirmed', N'Completed') THEN b.TotalPrice ELSE 0 END) AS ConfirmedRevenue,
    SUM(CASE WHEN b.Status IN (N'Pending', N'AwaitingConfirmation') THEN b.TotalPrice ELSE 0 END) AS PendingRevenue,
    SUM(CASE WHEN b.Status = N'Cancelled' THEN 1 ELSE 0 END) AS CancelledCount
FROM dbo.Bookings b
LEFT JOIN dbo.Products p ON b.ProductId = p.ProductId
LEFT JOIN dbo.Schedules s ON b.ScheduleId = s.ScheduleId
LEFT JOIN dbo.Cruises c ON s.CruiseId = c.CruiseId
LEFT JOIN dbo.HotelRoomTypes hr ON b.HotelRoomTypeId = hr.HotelRoomTypeId
LEFT JOIN dbo.Hotels h ON hr.HotelId = h.HotelId
GROUP BY YEAR(b.CreatedAt), MONTH(b.CreatedAt), b.BookingType, COALESCE(p.ProductId, c.ProductId), COALESCE(p.Name, c.Name, h.Name);
GO

PRINT N'=== NÂNG CẤP PRODUCTS + HOTELS + RBAC + SEO THÀNH CÔNG ===';
GO

