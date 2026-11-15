using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class CruisesController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public CruisesController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    [HttpGet]
    public async Task<IActionResult> GetCruises(
        [FromQuery] int? destinationId,
        [FromQuery] string? keyword,
        [FromQuery] string? priceRange,
        [FromQuery] DateTime? departureDate,
        [FromQuery] bool includeInactive = false,
        [FromQuery] string? status = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10)
    {
        try
        {
            var query = _context.Cruises
                .Include(c => c.Destination)
                .Include(c => c.CabinTypes)
                .Include(c => c.CruiseImages)
                .Include(c => c.Schedules)
                .Where(c => !c.IsDeleted)
                .AsQueryable();

            // Filter status: active / maintenance / all
            if (!string.IsNullOrEmpty(status))
            {
                if (status.Equals("active", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(c => c.IsActive);
                }
                else if (status.Equals("maintenance", StringComparison.OrdinalIgnoreCase) || status.Equals("inactive", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(c => !c.IsActive);
                }
            }
            else if (!includeInactive)
            {
                // Default customer view: only show active cruises
                query = query.Where(c => c.IsActive);
            }

            if (destinationId.HasValue && destinationId.Value > 0)
            {
                query = query.Where(c => c.DestinationId == destinationId.Value);
            }

            if (!string.IsNullOrEmpty(keyword))
            {
                query = query.Where(c => c.Name.Contains(keyword) || c.Destination.Name.Contains(keyword));
            }

            if (!string.IsNullOrEmpty(priceRange))
            {
                var parts = priceRange.Split('-');
                if (parts.Length == 2 && decimal.TryParse(parts[0], out var minPrice) && decimal.TryParse(parts[1], out var maxPrice))
                {
                    query = query.Where(c => c.CabinTypes.Any(cb => cb.BasePrice >= minPrice && cb.BasePrice <= maxPrice));
                }
                else if (parts.Length == 1 && decimal.TryParse(parts[0], out var minP))
                {
                    query = query.Where(c => c.CabinTypes.Any(cb => cb.BasePrice >= minP));
                }
            }

            if (departureDate.HasValue)
            {
                var targetDate = departureDate.Value.Date;
                query = query.Where(c => c.Schedules.Any(s => s.DepartureDate.Date == targetDate));
            }

            int totalItems = await query.CountAsync();
            int totalPages = (int)Math.Ceiling(totalItems / (double)pageSize);

            var cruises = await query
                .OrderByDescending(c => c.AverageRating)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(c => new
                {
                    c.CruiseId,
                    c.Name,
                    c.Slug,
                    c.AverageRating,
                    c.ReviewCount,
                    c.DestinationId,
                    DestinationName = c.Destination != null ? c.Destination.Name : "Đang cập nhật",
                    ThumbnailUrl = c.CruiseImages.OrderBy(img => img.DisplayOrder).Select(img => img.ImageUrl).FirstOrDefault() ?? c.ThumbnailUrl,
                    c.ShortDescription,
                    StartingPrice = c.CabinTypes.Any() ? c.CabinTypes.Min(cb => cb.BasePrice) : 0,
                    c.IsActive
                })
                .ToListAsync();

            return Ok(new
            {
                TotalItems = totalItems,
                TotalPages = totalPages,
                CurrentPage = page,
                PageSize = pageSize,
                Data = cruises
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, "Lỗi server: " + ex.Message);
        }
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetCruiseById(int id)
    {
        try
        {
            var cruise = await _context.Cruises
                .Include(c => c.Destination)
                .Include(c => c.Product)
                .Include(c => c.CruiseImages)
                .Include(c => c.CabinTypes)
                .Include(c => c.Amenities)
                .Include(c => c.Schedules)
                    .ThenInclude(s => s.ScheduleCabinInventories)
                .Include(c => c.Reviews)
                .FirstOrDefaultAsync(c => c.CruiseId == id && !c.IsDeleted);

            if (cruise == null)
                return NotFound("Không tìm thấy du thuyền");

            var result = new
            {
                cruise.CruiseId,
                cruise.Name,
                cruise.Slug,
                cruise.AverageRating,
                cruise.ReviewCount,
                cruise.ShortDescription,
                cruise.Description,
                cruise.TotalCabins,
                cruise.ThumbnailUrl,
                cruise.IsActive,
                DestinationId = cruise.DestinationId,
                DestinationName = cruise.Destination != null ? cruise.Destination.Name : "Đang cập nhật",
                Seo = new
                {
                    MetaTitle = cruise.Product?.MetaTitle ?? $"{cruise.Name} - Du Thuyền Hạ Long | DuThuyenViet",
                    MetaDescription = cruise.Product?.MetaDescription ?? cruise.ShortDescription ?? $"Đặt phòng {cruise.Name} giá tốt nhất tại DuThuyenViet.",
                    MetaKeywords = cruise.Product?.MetaKeywords ?? $"{cruise.Name}, du thuyền hạ long",
                    CanonicalUrl = cruise.Product?.CanonicalUrl ?? $"/du-thuyen/{cruise.CruiseId}-{cruise.Slug}",
                    OgImageUrl = cruise.Product?.OgImageUrl ?? cruise.ThumbnailUrl
                },
                MapUrl = cruise.Product?.MapUrl,
                Latitude = cruise.Product?.Latitude,
                Longitude = cruise.Product?.Longitude,
                Images = cruise.CruiseImages.Any() 
                    ? cruise.CruiseImages.OrderBy(img => img.DisplayOrder).Select(img => img.ImageUrl).ToList() 
                    : (!string.IsNullOrEmpty(cruise.ThumbnailUrl) ? new List<string> { cruise.ThumbnailUrl } : new List<string>()),

                Amenities = cruise.Amenities.Select(a => new
                {
                    a.AmenityId,
                    a.Name,
                    a.IconClass
                }).ToList(),

                Cabins = cruise.CabinTypes.Select(cb => new
                {
                    cb.CabinTypeId,
                    cb.Name,
                    cb.MaxOccupancy,
                    cb.BasePrice,
                    cb.ImageUrl,
                    cb.Description,
                    cb.TotalRooms
                }).ToList(),
                Schedules = cruise.Schedules
                    .Where(s => s.DepartureDate.Date > DateTime.Now.Date)
                    .OrderBy(s => s.DepartureDate)
                    .Select(s => new
                {
                    s.ScheduleId,
                    s.DepartureDate,
                    s.ReturnDate,
                    s.DurationLabel,
                    Inventories = s.ScheduleCabinInventories.Select(i => new { i.CabinTypeId, i.AvailableRooms, i.PriceOverride }).ToList()
                }).ToList(),
                RecentReviews = cruise.Reviews.OrderByDescending(r => r.CreatedAt).Take(5).Select(r => new
                {
                    r.ReviewId,
                    r.Rating,
                    r.Comment,
                    r.CreatedAt
                }).ToList()
            };

            return Ok(result);
        }
        catch (Exception ex)
        {
            return StatusCode(500, "Lỗi server: " + ex.Message);
        }
    }

    public class CruiseDTO
    {
        public int DestinationId { get; set; }
        public string Name { get; set; } = string.Empty;
        public int TotalCabins { get; set; }
        public string ShortDescription { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string ThumbnailUrl { get; set; } = string.Empty;
        public bool? IsActive { get; set; }
        public List<string>? GalleryUrls { get; set; }
        public string? MetaTitle { get; set; }
        public string? MetaDescription { get; set; }
        public string? MetaKeywords { get; set; }
        public string? MapUrl { get; set; }
        public decimal? Latitude { get; set; }
        public decimal? Longitude { get; set; }
        public List<int>? AmenityIds { get; set; }
    }

    private static string MakeSeoSlug(string input)
    {
        if (string.IsNullOrWhiteSpace(input)) return "du-thuyen";
        string s = input.Trim().ToLowerInvariant()
            .Replace("đ", "d")
            .Replace("á", "a").Replace("à", "a").Replace("ả", "a").Replace("ã", "a").Replace("ạ", "a")
            .Replace("ă", "a").Replace("ắ", "a").Replace("ằ", "a").Replace("ẳ", "a").Replace("ẵ", "a").Replace("ặ", "a")
            .Replace("â", "a").Replace("ấ", "a").Replace("ầ", "a").Replace("ẩ", "a").Replace("ẫ", "a").Replace("ậ", "a")
            .Replace("é", "e").Replace("è", "e").Replace("ẻ", "e").Replace("ẽ", "e").Replace("ẹ", "e")
            .Replace("ê", "e").Replace("ế", "e").Replace("ề", "e").Replace("ể", "e").Replace("ễ", "e").Replace("ệ", "e")
            .Replace("í", "i").Replace("ì", "i").Replace("ỉ", "i").Replace("ĩ", "i").Replace("ị", "i")
            .Replace("ó", "o").Replace("ò", "o").Replace("ỏ", "o").Replace("õ", "o").Replace("ọ", "o")
            .Replace("ô", "o").Replace("ố", "o").Replace("ồ", "o").Replace("ổ", "o").Replace("ỗ", "o").Replace("ộ", "o")
            .Replace("ơ", "o").Replace("ớ", "o").Replace("ờ", "o").Replace("ở", "o").Replace("ỡ", "o").Replace("ợ", "o")
            .Replace("ú", "u").Replace("ù", "u").Replace("ủ", "u").Replace("ũ", "u").Replace("ụ", "u")
            .Replace("ư", "u").Replace("ứ", "u").Replace("ừ", "u").Replace("ử", "u").Replace("ữ", "u").Replace("ự", "u")
            .Replace("ý", "y").Replace("ỳ", "y").Replace("ỷ", "y").Replace("ỹ", "y").Replace("ỵ", "y");
        s = System.Text.RegularExpressions.Regex.Replace(s, @"[^a-z0-9]+", "-").Trim('-');
        return string.IsNullOrEmpty(s) ? "du-thuyen" : s;
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser,Staff")]
    [HttpPost]
    public async Task<IActionResult> CreateCruise([FromBody] CruiseDTO dto)
    {
        var baseSlug = MakeSeoSlug(dto.Name);
        var uniqueSlug = await _context.Products.AnyAsync(p => p.Slug == baseSlug)
            ? $"{baseSlug}-{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}"
            : baseSlug;

        var product = new Product
        {
            ProductType = "Cruise",
            DestinationId = dto.DestinationId,
            Name = dto.Name,
            Slug = uniqueSlug,
            ShortDescription = dto.ShortDescription,
            Description = dto.Description,
            ThumbnailUrl = dto.ThumbnailUrl,
            IsActive = dto.IsActive ?? true,
            IsDeleted = false,
            MetaTitle = string.IsNullOrWhiteSpace(dto.MetaTitle) ? $"{dto.Name} - Du Thuyền 5 Sao Vịnh Hạ Long | DuThuyenViet" : dto.MetaTitle.Trim(),
            MetaDescription = string.IsNullOrWhiteSpace(dto.MetaDescription) ? dto.ShortDescription : dto.MetaDescription.Trim(),
            MetaKeywords = dto.MetaKeywords ?? $"{dto.Name}, du thuyền hạ long",
            OgImageUrl = dto.ThumbnailUrl,
            MapUrl = string.IsNullOrWhiteSpace(dto.MapUrl) ? null : dto.MapUrl.Trim(),
            Latitude = dto.Latitude,
            Longitude = dto.Longitude,
            CreatedAt = DateTime.Now
        };
        _context.Products.Add(product);
        await _context.SaveChangesAsync();

        var cruise = new Cruise
        {
            ProductId = product.ProductId,
            DestinationId = dto.DestinationId,
            Name = dto.Name,
            Slug = uniqueSlug,
            TotalCabins = dto.TotalCabins,
            ShortDescription = dto.ShortDescription,
            Description = dto.Description,
            ThumbnailUrl = dto.ThumbnailUrl,
            IsActive = dto.IsActive ?? true,
            IsDeleted = false,
            CreatedAt = DateTime.Now
        };
        _context.Cruises.Add(cruise);
        if (dto.AmenityIds != null && dto.AmenityIds.Any())
        {
            var matchedAmenities = await _context.Amenities
                .Where(a => dto.AmenityIds.Contains(a.AmenityId))
                .ToListAsync();
            foreach (var am in matchedAmenities) cruise.Amenities.Add(am);
        }
        await _context.SaveChangesAsync();

        product.CanonicalUrl = $"/du-thuyen/{cruise.CruiseId}-{cruise.Slug}";
        await _context.SaveChangesAsync();
        
        if (dto.GalleryUrls != null && dto.GalleryUrls.Any())
        {
            int order = 2;
            foreach (var url in dto.GalleryUrls)
            {
                _context.CruiseImages.Add(new CruiseImage
                {
                    CruiseId = cruise.CruiseId,
                    ImageUrl = url,
                    DisplayOrder = order++
                });
            }
            await _context.SaveChangesAsync();
        }
        
        return Ok(new { cruise.CruiseId, cruise.Name, cruise.Slug, cruise.ThumbnailUrl, cruise.IsActive });
    }
    
    [Authorize(Roles = "Admin,Manager,Merchandiser,Staff")]
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateCruise(int id, [FromBody] CruiseDTO dto)
    {
        var cruise = await _context.Cruises
            .Include(c => c.CruiseImages)
            .Include(c => c.Amenities)
            .Include(c => c.Product)
            .FirstOrDefaultAsync(c => c.CruiseId == id && !c.IsDeleted);
        if (cruise == null) return NotFound();
        var uploadsFolder = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads");

        // Delete old thumbnail if it has changed
        if (!string.IsNullOrEmpty(cruise.ThumbnailUrl) && cruise.ThumbnailUrl != dto.ThumbnailUrl && cruise.ThumbnailUrl.StartsWith("/uploads/"))
        {
            var oldFilePath = Path.Combine(uploadsFolder, Path.GetFileName(cruise.ThumbnailUrl));
            if (System.IO.File.Exists(oldFilePath)) System.IO.File.Delete(oldFilePath);
        }

        cruise.DestinationId = dto.DestinationId;
        cruise.Name = dto.Name;
        cruise.Slug = MakeSeoSlug(dto.Name);
        cruise.TotalCabins = dto.TotalCabins;
        cruise.ShortDescription = dto.ShortDescription;
        cruise.Description = dto.Description;
        cruise.ThumbnailUrl = dto.ThumbnailUrl;
        if (dto.IsActive.HasValue) cruise.IsActive = dto.IsActive.Value;
        cruise.UpdatedAt = DateTime.Now;

        if (cruise.Product != null)
        {
            cruise.Product.DestinationId = dto.DestinationId;
            cruise.Product.Name = dto.Name;
            cruise.Product.ShortDescription = dto.ShortDescription;
            cruise.Product.Description = dto.Description;
            cruise.Product.ThumbnailUrl = dto.ThumbnailUrl;
            cruise.Product.IsActive = cruise.IsActive;
            cruise.Product.UpdatedAt = DateTime.Now;
            if (!string.IsNullOrWhiteSpace(dto.MetaTitle)) cruise.Product.MetaTitle = dto.MetaTitle.Trim();
            if (!string.IsNullOrWhiteSpace(dto.MetaDescription)) cruise.Product.MetaDescription = dto.MetaDescription.Trim();
            if (!string.IsNullOrWhiteSpace(dto.MetaKeywords)) cruise.Product.MetaKeywords = dto.MetaKeywords.Trim();
            cruise.Product.OgImageUrl = dto.ThumbnailUrl;
            cruise.Product.CanonicalUrl = $"/du-thuyen/{cruise.CruiseId}-{cruise.Slug}";
            if (dto.MapUrl != null) cruise.Product.MapUrl = string.IsNullOrWhiteSpace(dto.MapUrl) ? null : dto.MapUrl.Trim();
            if (dto.Latitude.HasValue) cruise.Product.Latitude = dto.Latitude;
            if (dto.Longitude.HasValue) cruise.Product.Longitude = dto.Longitude;
        }
        
        // Also update CruiseImages to reflect the new ThumbnailUrl as primary
        if (!string.IsNullOrEmpty(dto.ThumbnailUrl))
        {
            var primaryImage = cruise.CruiseImages.FirstOrDefault(i => i.DisplayOrder == 1);
            if (primaryImage != null)
            {
                primaryImage.ImageUrl = dto.ThumbnailUrl;
            }
            else if (!cruise.CruiseImages.Any(i => i.ImageUrl == dto.ThumbnailUrl))
            {
                cruise.CruiseImages.Add(new CruiseImage
                {
                    ImageUrl = dto.ThumbnailUrl,
                    DisplayOrder = 1
                });
            }
        }
        
        if (dto.GalleryUrls != null)
        {
            var existingGallery = cruise.CruiseImages.Where(i => i.DisplayOrder > 1).ToList();
            
            // Delete removed gallery images from disk
            var removedImages = existingGallery.Where(i => !dto.GalleryUrls.Contains(i.ImageUrl)).ToList();
            foreach (var img in removedImages)
            {
                if (!string.IsNullOrEmpty(img.ImageUrl) && img.ImageUrl.StartsWith("/uploads/"))
                {
                    var oldFilePath = Path.Combine(uploadsFolder, Path.GetFileName(img.ImageUrl));
                    if (System.IO.File.Exists(oldFilePath)) System.IO.File.Delete(oldFilePath);
                }
            }

            _context.CruiseImages.RemoveRange(existingGallery);
            
            int order = 2;
            foreach (var url in dto.GalleryUrls)
            {
                cruise.CruiseImages.Add(new CruiseImage
                {
                    ImageUrl = url,
                    DisplayOrder = order++
                });
            }
        }
        
        if (dto.AmenityIds != null)
        {
            cruise.Amenities.Clear();
            if (dto.AmenityIds.Any())
            {
                var matchedAmenities = await _context.Amenities
                    .Where(a => dto.AmenityIds.Contains(a.AmenityId))
                    .ToListAsync();
                foreach (var am in matchedAmenities) cruise.Amenities.Add(am);
            }
        }

        await _context.SaveChangesAsync();
        return Ok(new { cruise.CruiseId, cruise.Name, cruise.Slug, cruise.ThumbnailUrl, cruise.IsActive, cruise.UpdatedAt });
    }

    [Authorize(Roles = "Admin,Manager,Merchandiser,Staff")]
    [HttpPut("{id}/toggle-maintenance")]
    public async Task<IActionResult> ToggleMaintenance(int id)
    {
        var cruise = await _context.Cruises.Include(c => c.Product).FirstOrDefaultAsync(c => c.CruiseId == id && !c.IsDeleted);
        if (cruise == null) return NotFound(new { message = "Không tìm thấy du thuyền." });

        cruise.IsActive = !cruise.IsActive;
        cruise.UpdatedAt = DateTime.Now;
        if (cruise.Product != null)
        {
            cruise.Product.IsActive = cruise.IsActive;
            cruise.Product.UpdatedAt = DateTime.Now;
        }

        await _context.SaveChangesAsync();
        return Ok(new
        {
            cruise.CruiseId,
            cruise.Name,
            cruise.IsActive,
            Message = cruise.IsActive
                ? $"Đã mở lại hoạt động cho du thuyền \"{cruise.Name}\""
                : $"Đã đưa du thuyền \"{cruise.Name}\" vào chế độ bảo trì"
        });
    }
    
    [Authorize(Roles = "Admin,Manager,Merchandiser,Staff")]
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteCruise(int id)
    {
        var cruise = await _context.Cruises
            .Include(c => c.Product)
            .Include(c => c.CabinTypes)
            .Include(c => c.Schedules)
            .Include(c => c.CruiseImages)
            .Include(c => c.Reviews)
            .FirstOrDefaultAsync(c => c.CruiseId == id && !c.IsDeleted);
            
        if (cruise == null) return NotFound(new { message = "Không tìm thấy du thuyền hoặc đã bị xóa." });
        
        var scheduleIds = cruise.Schedules.Select(s => s.ScheduleId).ToList();
        var cabinTypeIds = cruise.CabinTypes.Select(c => c.CabinTypeId).ToList();
        
        bool hasBookings = await _context.Bookings.AnyAsync(b => 
            (b.ScheduleId.HasValue && scheduleIds.Contains(b.ScheduleId.Value)) ||
            (b.CabinTypeId.HasValue && cabinTypeIds.Contains(b.CabinTypeId.Value)));
            
        if (hasBookings)
        {
            // Du thuyền đã có dữ liệu đơn đặt phòng lịch sử -> Đánh dấu IsDeleted = true
            // để bảo toàn dữ liệu hóa đơn/thanh toán nhưng biến mất hoàn toàn khỏi danh sách quản lý
            cruise.IsDeleted = true;
            cruise.IsActive = false;
            cruise.UpdatedAt = DateTime.Now;
            if (cruise.Product != null)
            {
                cruise.Product.IsDeleted = true;
                cruise.Product.IsActive = false;
                cruise.Product.UpdatedAt = DateTime.Now;
            }
            await _context.SaveChangesAsync();
        }
        else
        {
            // Du thuyền chưa từng phát sinh đơn đặt phòng -> Xóa dứt điểm khỏi Database
            var inventories = await _context.ScheduleCabinInventories
                .Where(i => scheduleIds.Contains(i.ScheduleId) || cabinTypeIds.Contains(i.CabinTypeId))
                .ToListAsync();
            if (inventories.Any())
            {
                _context.ScheduleCabinInventories.RemoveRange(inventories);
            }

            var prodToRemove = cruise.Product;
            _context.Cruises.Remove(cruise);
            await _context.SaveChangesAsync();
            if (prodToRemove != null)
            {
                _context.Products.Remove(prodToRemove);
                await _context.SaveChangesAsync();
            }
        }
        
        return Ok(new { Message = $"Đã xóa vĩnh viễn du thuyền \"{cruise.Name}\" thành công." });
    }
}