using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class ProductsController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public ProductsController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    /// <summary>
    /// Danh mục hợp nhất từ bảng cha Products (Du thuyền + Khách sạn Hạ Long)
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetCatalog(
        [FromQuery] string? productType = null,
        [FromQuery] int? destinationId = null,
        [FromQuery] string? keyword = null,
        [FromQuery] bool includeInactive = false)
    {
        var query = _context.Products
            .Include(p => p.Destination)
            .Include(p => p.Cruise)
            .Include(p => p.Hotel)
            .Where(p => !p.IsDeleted)
            .AsQueryable();

        if (!includeInactive)
            query = query.Where(p => p.IsActive);

        if (!string.IsNullOrWhiteSpace(productType) && !productType.Equals("All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(p => p.ProductType == productType);

        if (destinationId.HasValue && destinationId.Value > 0)
            query = query.Where(p => p.DestinationId == destinationId.Value);

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = keyword.Trim();
            query = query.Where(p => p.Name.Contains(kw) || p.Slug.Contains(kw));
        }

        var items = await query
            .OrderBy(p => p.ProductType)
            .ThenByDescending(p => p.AverageRating)
            .Select(p => new
            {
                p.ProductId,
                p.ProductType,
                CruiseId = p.Cruise != null ? p.Cruise.CruiseId : (int?)null,
                HotelId = p.Hotel != null ? p.Hotel.HotelId : (int?)null,
                p.Name,
                p.Slug,
                p.DestinationId,
                DestinationName = p.Destination.Name,
                p.StartingPrice,
                p.AverageRating,
                p.ReviewCount,
                p.ThumbnailUrl,
                p.ShortDescription,
                p.MetaTitle,
                p.MetaDescription,
                p.MetaKeywords,
                p.CanonicalUrl,
                p.MapUrl,
                p.Latitude,
                p.Longitude,
                p.IsActive,
                DetailUrl = p.ProductType == "Hotel" && p.Hotel != null
                    ? $"/khach-san/{p.Hotel.HotelId}-{p.Slug}"
                    : (p.Cruise != null ? $"/du-thuyen/{p.Cruise.CruiseId}-{p.Slug}" : "#")
            })
            .ToListAsync();

        return Ok(new
        {
            Total = items.Count,
            CruiseCount = items.Count(i => i.ProductType == "Cruise"),
            HotelCount = items.Count(i => i.ProductType == "Hotel"),
            Items = items
        });
    }

    public class UpdateSeoDTO
    {
        public string? MetaTitle { get; set; }
        public string? MetaDescription { get; set; }
        public string? MetaKeywords { get; set; }
        public string? CanonicalUrl { get; set; }
        public string? MapUrl { get; set; }
        public decimal? Latitude { get; set; }
        public decimal? Longitude { get; set; }
    }

    /// <summary>
    /// Cập nhật nhanh Metadata SEO cho Product (Merchandiser / IT / Manager / Admin)
    /// </summary>
    [Authorize(Roles = "Admin,Manager,Merchandiser,IT")]
    [HttpPut("{productId}/seo")]
    public async Task<IActionResult> UpdateProductSeo(int productId, [FromBody] UpdateSeoDTO dto)
    {
        var product = await _context.Products.FindAsync(productId);
        if (product == null || product.IsDeleted)
            return NotFound(new { message = "Không tìm thấy sản phẩm." });

        if (!string.IsNullOrWhiteSpace(dto.MetaTitle)) product.MetaTitle = dto.MetaTitle.Trim();
        if (!string.IsNullOrWhiteSpace(dto.MetaDescription)) product.MetaDescription = dto.MetaDescription.Trim();
        if (dto.MetaKeywords != null) product.MetaKeywords = dto.MetaKeywords.Trim();
        if (!string.IsNullOrWhiteSpace(dto.CanonicalUrl)) product.CanonicalUrl = dto.CanonicalUrl.Trim();
        if (dto.MapUrl != null) product.MapUrl = string.IsNullOrWhiteSpace(dto.MapUrl) ? null : dto.MapUrl.Trim();
        if (dto.Latitude.HasValue) product.Latitude = dto.Latitude;
        if (dto.Longitude.HasValue) product.Longitude = dto.Longitude;
        product.UpdatedAt = DateTime.Now;

        await _context.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật SEO metadata thành công.", product.ProductId });
    }
}

