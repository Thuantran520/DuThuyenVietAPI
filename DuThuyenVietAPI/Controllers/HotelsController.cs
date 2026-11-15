using DuThuyenVietAPI.Helpers;
using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class HotelsController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public HotelsController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    [HttpGet]
    public async Task<IActionResult> GetHotels(
        [FromQuery] int? destinationId,
        [FromQuery] string? district,
        [FromQuery] int? starRating,
        [FromQuery] string? keyword,
        [FromQuery] string? priceRange,
        [FromQuery] bool includeInactive = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 12)
    {
        try
        {
            var query = _context.Hotels
                .Include(h => h.Destination)
                .Include(h => h.Product)
                .Include(h => h.RoomTypes)
                .Include(h => h.HotelImages)
                .Include(h => h.Amenities)
                .Where(h => !h.IsDeleted)
                .AsQueryable();

            if (!includeInactive)
                query = query.Where(h => h.IsActive);

            if (destinationId.HasValue && destinationId.Value > 0)
                query = query.Where(h => h.DestinationId == destinationId.Value);

            if (!string.IsNullOrWhiteSpace(district))
                query = query.Where(h => h.District != null && h.District.Contains(district));

            if (starRating.HasValue && starRating.Value > 0)
                query = query.Where(h => h.StarRating == starRating.Value);

            if (!string.IsNullOrWhiteSpace(keyword))
            {
                var kw = keyword.Trim();
                query = query.Where(h => h.Name.Contains(kw) || h.Address.Contains(kw) || (h.District != null && h.District.Contains(kw)));
            }

            if (!string.IsNullOrWhiteSpace(priceRange))
            {
                var parts = priceRange.Split('-');
                if (parts.Length == 2 && decimal.TryParse(parts[0], out var minP) && decimal.TryParse(parts[1], out var maxP))
                    query = query.Where(h => h.RoomTypes.Any(r => r.IsActive && r.PricePerNight >= minP && r.PricePerNight <= maxP));
                else if (parts.Length == 1 && decimal.TryParse(parts[0], out var minOnly))
                    query = query.Where(h => h.RoomTypes.Any(r => r.IsActive && r.PricePerNight >= minOnly));
            }

            int totalItems = await query.CountAsync();
            int totalPages = (int)Math.Ceiling(totalItems / (double)pageSize);

            var data = await query
                .OrderByDescending(h => h.StarRating)
                .ThenByDescending(h => h.AverageRating)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(h => new
                {
                    h.HotelId,
                    h.ProductId,
                    h.Name,
                    h.Slug,
                    h.StarRating,
                    h.Address,
                    h.District,
                    h.CheckInTime,
                    h.CheckOutTime,
                    h.DistanceToBayKm,
                    h.TotalRooms,
                    h.ShortDescription,
                    ThumbnailUrl = h.HotelImages.OrderBy(i => i.DisplayOrder).Select(i => i.ImageUrl).FirstOrDefault() ?? h.ThumbnailUrl ?? "/images/hero-bg.jpg",
                    h.AverageRating,
                    h.ReviewCount,
                    h.DestinationId,
                    DestinationName = h.Destination != null ? h.Destination.Name : "Vịnh Hạ Long",
                    StartingPrice = h.RoomTypes.Where(r => r.IsActive).Any() ? h.RoomTypes.Where(r => r.IsActive).Min(r => r.PricePerNight) : 0,
                    RoomTypeCount = h.RoomTypes.Count(r => r.IsActive),
                    Amenities = h.Amenities.Select(a => new { a.AmenityId, a.Name, a.IconClass }).ToList(),
                    CanonicalUrl = h.Product != null ? h.Product.CanonicalUrl : $"/khach-san/{h.HotelId}-{h.Slug}",
                    MapUrl = h.Product != null ? h.Product.MapUrl : null,
                    Latitude = h.Product != null ? h.Product.Latitude : null,
                    Longitude = h.Product != null ? h.Product.Longitude : null,
                    h.IsActive
                })
                .ToListAsync();

            return Ok(new { TotalItems = totalItems, TotalPages = totalPages, CurrentPage = page, PageSize = pageSize, Data = data });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetHotelById(int id)
    {
        try
        {
            var hotel = await _context.Hotels
                .Include(h => h.Destination)
                .Include(h => h.Product)
                .Include(h => h.RoomTypes)
                .Include(h => h.HotelImages)
                .Include(h => h.Amenities)
                .FirstOrDefaultAsync(h => h.HotelId == id && !h.IsDeleted);

            if (hotel == null)
                return NotFound(new { message = "Không tìm thấy khách sạn." });

            return Ok(new
            {
                hotel.HotelId,
                hotel.ProductId,
                hotel.Name,
                hotel.Slug,
                hotel.StarRating,
                hotel.Address,
                hotel.District,
                hotel.CheckInTime,
                hotel.CheckOutTime,
                hotel.DistanceToBayKm,
                hotel.TotalRooms,
                hotel.ShortDescription,
                hotel.Description,
                hotel.ThumbnailUrl,
                hotel.AverageRating,
                hotel.ReviewCount,
                hotel.DestinationId,
                DestinationName = hotel.Destination?.Name ?? "Vịnh Hạ Long",
                hotel.IsActive,
                Seo = new
                {
                    MetaTitle = hotel.Product?.MetaTitle ?? $"{hotel.Name} - Khách Sạn Vịnh Hạ Long {hotel.StarRating} Sao | DuThuyenViet",
                    MetaDescription = hotel.Product?.MetaDescription ?? hotel.ShortDescription ?? $"Đặt phòng {hotel.Name} tại {hotel.District ?? "Hạ Long"} giá tốt nhất.",
                    MetaKeywords = hotel.Product?.MetaKeywords ?? $"{hotel.Name}, khách sạn hạ long",
                    CanonicalUrl = hotel.Product?.CanonicalUrl ?? $"/khach-san/{hotel.HotelId}-{hotel.Slug}",
                    OgImageUrl = hotel.Product?.OgImageUrl ?? hotel.ThumbnailUrl
                },
                MapUrl = hotel.Product?.MapUrl,
                Latitude = hotel.Product?.Latitude,
                Longitude = hotel.Product?.Longitude,
                Images = hotel.HotelImages.Any()
                    ? hotel.HotelImages.OrderBy(i => i.DisplayOrder).Select(i => i.ImageUrl).ToList()
                    : new List<string> { hotel.ThumbnailUrl ?? "/images/hero-bg.jpg" },
                Amenities = hotel.Amenities.Select(a => new { a.AmenityId, a.Name, a.IconClass }).ToList(),
                RoomTypes = hotel.RoomTypes.Where(r => r.IsActive).OrderBy(r => r.PricePerNight).Select(r => new
                {
                    r.HotelRoomTypeId,
                    r.Name,
                    r.Description,
                    r.BedType,
                    r.AreaSqm,
                    r.MaxOccupancy,
                    r.PricePerNight,
                    r.TotalRooms,
                    r.BreakfastIncluded,
                    r.SeaView,
                    ImageUrl = r.ImageUrl ?? "/images/default-cabin.jpg"
                }).ToList()
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    public class HotelUpsertDTO
    {
        public int DestinationId { get; set; } = 1;
        public string Name { get; set; } = string.Empty;
        public int StarRating { get; set; } = 5;
        public string Address { get; set; } = string.Empty;
        public string? District { get; set; }
        public string CheckInTime { get; set; } = "14:00";
        public string CheckOutTime { get; set; } = "12:00";
        public decimal? DistanceToBayKm { get; set; }
        public int TotalRooms { get; set; } = 30;
        public string? ShortDescription { get; set; }
        public string? Description { get; set; }
        public string? ThumbnailUrl { get; set; }
        public bool? IsActive { get; set; }
        public string? MetaTitle { get; set; }
        public string? MetaDescription { get; set; }
        public string? MetaKeywords { get; set; }
        public string? MapUrl { get; set; }
        public decimal? Latitude { get; set; }
        public decimal? Longitude { get; set; }
        public List<int>? AmenityIds { get; set; }
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpPost]
    public async Task<IActionResult> CreateHotel([FromBody] HotelUpsertDTO dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name) || string.IsNullOrWhiteSpace(dto.Address))
            return BadRequest(new { message = "Tên khách sạn và địa chỉ không được để trống." });

        var baseSlug = SlugHelper.ToSlug(dto.Name, "khach-san");
        var slug = await _context.Products.AnyAsync(p => p.Slug == baseSlug)
            ? $"{baseSlug}-{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}"
            : baseSlug;

        var thumb = string.IsNullOrWhiteSpace(dto.ThumbnailUrl) ? "/images/hero-bg.jpg" : dto.ThumbnailUrl.Trim();

        var product = new Product
        {
            ProductType = "Hotel",
            DestinationId = dto.DestinationId > 0 ? dto.DestinationId : 1,
            Name = dto.Name.Trim(),
            Slug = slug,
            ShortDescription = dto.ShortDescription?.Trim(),
            Description = dto.Description,
            ThumbnailUrl = thumb,
            IsActive = dto.IsActive ?? true,
            IsDeleted = false,
            MetaTitle = string.IsNullOrWhiteSpace(dto.MetaTitle) ? $"{dto.Name.Trim()} - Khách Sạn Vịnh Hạ Long {dto.StarRating} Sao | DuThuyenViet" : dto.MetaTitle.Trim(),
            MetaDescription = string.IsNullOrWhiteSpace(dto.MetaDescription) ? dto.ShortDescription?.Trim() : dto.MetaDescription.Trim(),
            MetaKeywords = dto.MetaKeywords ?? $"{dto.Name.Trim()}, khách sạn hạ long, {dto.District ?? "Bãi Cháy"}",
            OgImageUrl = thumb,
            MapUrl = string.IsNullOrWhiteSpace(dto.MapUrl) ? null : dto.MapUrl.Trim(),
            Latitude = dto.Latitude,
            Longitude = dto.Longitude,
            CreatedAt = DateTime.Now
        };
        _context.Products.Add(product);
        await _context.SaveChangesAsync();

        var hotel = new Hotel
        {
            ProductId = product.ProductId,
            DestinationId = product.DestinationId,
            Name = product.Name,
            Slug = slug,
            StarRating = Math.Clamp(dto.StarRating, 1, 5),
            Address = dto.Address.Trim(),
            District = dto.District?.Trim(),
            CheckInTime = string.IsNullOrWhiteSpace(dto.CheckInTime) ? "14:00" : dto.CheckInTime,
            CheckOutTime = string.IsNullOrWhiteSpace(dto.CheckOutTime) ? "12:00" : dto.CheckOutTime,
            DistanceToBayKm = dto.DistanceToBayKm,
            TotalRooms = Math.Max(1, dto.TotalRooms),
            ShortDescription = dto.ShortDescription?.Trim(),
            Description = dto.Description,
            ThumbnailUrl = thumb,
            IsActive = product.IsActive,
            IsDeleted = false,
            CreatedAt = DateTime.Now
        };
        _context.Hotels.Add(hotel);
        if (dto.AmenityIds != null && dto.AmenityIds.Any())
        {
            var matchedAmenities = await _context.Amenities
                .Where(a => dto.AmenityIds.Contains(a.AmenityId))
                .ToListAsync();
            foreach (var am in matchedAmenities) hotel.Amenities.Add(am);
        }
        await _context.SaveChangesAsync();

        product.CanonicalUrl = $"/khach-san/{hotel.HotelId}-{hotel.Slug}";
        _context.HotelImages.Add(new HotelImage { HotelId = hotel.HotelId, ImageUrl = thumb, Caption = hotel.Name, DisplayOrder = 1 });
        await _context.SaveChangesAsync();

        return Ok(new { hotel.HotelId, hotel.ProductId, hotel.Name, hotel.Slug, hotel.IsActive });
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateHotel(int id, [FromBody] HotelUpsertDTO dto)
    {
        var hotel = await _context.Hotels
            .Include(h => h.Product)
            .Include(h => h.Amenities)
            .FirstOrDefaultAsync(h => h.HotelId == id && !h.IsDeleted);
        if (hotel == null) return NotFound(new { message = "Không tìm thấy khách sạn." });

        hotel.DestinationId = dto.DestinationId > 0 ? dto.DestinationId : hotel.DestinationId;
        hotel.Name = dto.Name.Trim();
        hotel.StarRating = Math.Clamp(dto.StarRating, 1, 5);
        hotel.Address = dto.Address.Trim();
        hotel.District = dto.District?.Trim();
        hotel.CheckInTime = string.IsNullOrWhiteSpace(dto.CheckInTime) ? hotel.CheckInTime : dto.CheckInTime;
        hotel.CheckOutTime = string.IsNullOrWhiteSpace(dto.CheckOutTime) ? hotel.CheckOutTime : dto.CheckOutTime;
        hotel.DistanceToBayKm = dto.DistanceToBayKm;
        hotel.TotalRooms = Math.Max(1, dto.TotalRooms);
        hotel.ShortDescription = dto.ShortDescription?.Trim();
        hotel.Description = dto.Description;
        if (!string.IsNullOrWhiteSpace(dto.ThumbnailUrl)) hotel.ThumbnailUrl = dto.ThumbnailUrl.Trim();
        if (dto.IsActive.HasValue) hotel.IsActive = dto.IsActive.Value;
        hotel.UpdatedAt = DateTime.Now;

        if (hotel.Product != null)
        {
            hotel.Product.DestinationId = hotel.DestinationId;
            hotel.Product.Name = hotel.Name;
            hotel.Product.ShortDescription = hotel.ShortDescription;
            hotel.Product.Description = hotel.Description;
            hotel.Product.ThumbnailUrl = hotel.ThumbnailUrl;
            hotel.Product.IsActive = hotel.IsActive;
            hotel.Product.UpdatedAt = DateTime.Now;
            if (!string.IsNullOrWhiteSpace(dto.MetaTitle)) hotel.Product.MetaTitle = dto.MetaTitle.Trim();
            if (!string.IsNullOrWhiteSpace(dto.MetaDescription)) hotel.Product.MetaDescription = dto.MetaDescription.Trim();
            if (!string.IsNullOrWhiteSpace(dto.MetaKeywords)) hotel.Product.MetaKeywords = dto.MetaKeywords.Trim();
            hotel.Product.OgImageUrl = hotel.ThumbnailUrl;
            hotel.Product.CanonicalUrl = $"/khach-san/{hotel.HotelId}-{hotel.Slug}";
            if (dto.MapUrl != null) hotel.Product.MapUrl = string.IsNullOrWhiteSpace(dto.MapUrl) ? null : dto.MapUrl.Trim();
            if (dto.Latitude.HasValue) hotel.Product.Latitude = dto.Latitude;
            if (dto.Longitude.HasValue) hotel.Product.Longitude = dto.Longitude;
        }

        if (dto.AmenityIds != null)
        {
            hotel.Amenities.Clear();
            if (dto.AmenityIds.Any())
            {
                var matchedAmenities = await _context.Amenities
                    .Where(a => dto.AmenityIds.Contains(a.AmenityId))
                    .ToListAsync();
                foreach (var am in matchedAmenities) hotel.Amenities.Add(am);
            }
        }

        await _context.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật thông tin khách sạn.", hotel.HotelId });
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpPut("{id}/toggle-maintenance")]
    public async Task<IActionResult> ToggleMaintenance(int id)
    {
        var hotel = await _context.Hotels
            .Include(h => h.Product)
            .Include(h => h.Amenities)
            .FirstOrDefaultAsync(h => h.HotelId == id && !h.IsDeleted);
        if (hotel == null) return NotFound(new { message = "Không tìm thấy khách sạn." });

        hotel.IsActive = !hotel.IsActive;
        hotel.UpdatedAt = DateTime.Now;
        if (hotel.Product != null)
        {
            hotel.Product.IsActive = hotel.IsActive;
            hotel.Product.UpdatedAt = DateTime.Now;
        }

        await _context.SaveChangesAsync();
        return Ok(new
        {
            hotel.HotelId,
            hotel.Name,
            hotel.IsActive,
            Message = hotel.IsActive
                ? $"Đã mở lại nhận đặt phòng cho \"{hotel.Name}\""
                : $"Đã chuyển \"{hotel.Name}\" sang trạng thái tạm ngưng/bảo trì"
        });
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteHotel(int id)
    {
        var hotel = await _context.Hotels
            .Include(h => h.Product)
            .Include(h => h.RoomTypes)
            .FirstOrDefaultAsync(h => h.HotelId == id && !h.IsDeleted);

        if (hotel == null) return NotFound(new { message = "Không tìm thấy khách sạn." });

        var roomTypeIds = hotel.RoomTypes.Select(r => r.HotelRoomTypeId).ToList();
        bool hasBookings = await _context.Bookings.AnyAsync(b => b.HotelRoomTypeId.HasValue && roomTypeIds.Contains(b.HotelRoomTypeId.Value));

        if (hasBookings)
        {
            hotel.IsDeleted = true;
            hotel.IsActive = false;
            hotel.UpdatedAt = DateTime.Now;
            if (hotel.Product != null)
            {
                hotel.Product.IsDeleted = true;
                hotel.Product.IsActive = false;
                hotel.Product.UpdatedAt = DateTime.Now;
            }
            await _context.SaveChangesAsync();
        }
        else
        {
            var prod = hotel.Product;
            _context.Hotels.Remove(hotel);
            await _context.SaveChangesAsync();
            if (prod != null)
            {
                _context.Products.Remove(prod);
                await _context.SaveChangesAsync();
            }
        }

        return Ok(new { message = "Đã xóa khách sạn thành công." });
    }

    public class CreateRoomDTO
    {
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string? BedType { get; set; }
        public int? AreaSqm { get; set; }
        public int MaxOccupancy { get; set; } = 2;
        public decimal PricePerNight { get; set; }
        public int TotalRooms { get; set; } = 5;
        public bool BreakfastIncluded { get; set; } = true;
        public bool SeaView { get; set; } = false;
        public string? ImageUrl { get; set; }
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpPost("{id}/Rooms")]
    public async Task<IActionResult> AddRoomType(int id, [FromBody] CreateRoomDTO dto)
    {
        var hotel = await _context.Hotels
            .Include(h => h.Product)
            .Include(h => h.Amenities)
            .FirstOrDefaultAsync(h => h.HotelId == id && !h.IsDeleted);
        if (hotel == null) return NotFound(new { message = "Không tìm thấy khách sạn." });

        var room = new HotelRoomType
        {
            HotelId = id,
            Name = dto.Name.Trim(),
            Description = dto.Description?.Trim(),
            BedType = dto.BedType?.Trim() ?? "1 Giường Đôi",
            AreaSqm = dto.AreaSqm,
            MaxOccupancy = Math.Max(1, dto.MaxOccupancy),
            PricePerNight = Math.Max(0, dto.PricePerNight),
            TotalRooms = Math.Max(1, dto.TotalRooms),
            BreakfastIncluded = dto.BreakfastIncluded,
            SeaView = dto.SeaView,
            ImageUrl = string.IsNullOrWhiteSpace(dto.ImageUrl) ? "/images/default-cabin.jpg" : dto.ImageUrl.Trim(),
            IsActive = true
        };
        _context.HotelRoomTypes.Add(room);
        await _context.SaveChangesAsync();

        // Cập nhật StartingPrice trên Product cha
        if (hotel.Product != null)
        {
            hotel.Product.StartingPrice = await _context.HotelRoomTypes
                .Where(r => r.HotelId == id && r.IsActive)
                .MinAsync(r => r.PricePerNight);
            await _context.SaveChangesAsync();
        }

        return Ok(room);
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpPut("Rooms/{roomId}")]
    public async Task<IActionResult> UpdateRoomType(int roomId, [FromBody] CreateRoomDTO dto)
    {
        var room = await _context.HotelRoomTypes.Include(r => r.Hotel).ThenInclude(h => h.Product).FirstOrDefaultAsync(r => r.HotelRoomTypeId == roomId);
        if (room == null) return NotFound(new { message = "Không tìm thấy hạng phòng." });

        room.Name = dto.Name.Trim();
        room.Description = dto.Description?.Trim();
        room.BedType = string.IsNullOrWhiteSpace(dto.BedType) ? room.BedType : dto.BedType.Trim();
        room.AreaSqm = dto.AreaSqm;
        room.MaxOccupancy = Math.Max(1, dto.MaxOccupancy);
        room.PricePerNight = Math.Max(0, dto.PricePerNight);
        room.TotalRooms = Math.Max(1, dto.TotalRooms);
        room.BreakfastIncluded = dto.BreakfastIncluded;
        room.SeaView = dto.SeaView;
        if (!string.IsNullOrWhiteSpace(dto.ImageUrl)) room.ImageUrl = dto.ImageUrl.Trim();
        await _context.SaveChangesAsync();

        if (room.Hotel?.Product != null)
        {
            var activePrices = await _context.HotelRoomTypes
                .Where(r => r.HotelId == room.HotelId && r.IsActive)
                .Select(r => r.PricePerNight)
                .ToListAsync();
            room.Hotel.Product.StartingPrice = activePrices.Any() ? activePrices.Min() : 0;
            await _context.SaveChangesAsync();
        }

        return Ok(room);
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    [HttpDelete("Rooms/{roomId}")]
    public async Task<IActionResult> DeleteRoomType(int roomId)
    {
        var room = await _context.HotelRoomTypes.FindAsync(roomId);
        if (room == null) return NotFound();

        bool hasBookings = await _context.Bookings.AnyAsync(b => b.HotelRoomTypeId == roomId);
        if (hasBookings)
        {
            room.IsActive = false;
        }
        else
        {
            _context.HotelRoomTypes.Remove(room);
        }
        await _context.SaveChangesAsync();
        return Ok(new { message = "Đã xóa hạng phòng khách sạn." });
    }
}

