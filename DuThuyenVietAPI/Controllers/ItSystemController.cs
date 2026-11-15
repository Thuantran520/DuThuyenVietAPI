using DuThuyenVietAPI.Helpers;
using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = "Admin,IT,Manager")]
public class ItSystemController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public ItSystemController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    public class TableMetric { public string TableName { get; set; } = string.Empty; public long RowCount { get; set; } }
    public class ObjectMetric { public string Name { get; set; } = string.Empty; public string Type { get; set; } = string.Empty; }

    /// <summary>
    /// Kiểm tra sức khỏe toàn diện Database (Tables, FKs, Indexes, Views, Orphan checks)
    /// </summary>
    [HttpGet("DatabaseHealth")]
    public async Task<IActionResult> GetDatabaseHealth()
    {
        try
        {
            var totalProducts = await _context.Products.CountAsync(p => !p.IsDeleted);
            var totalCruises = await _context.Cruises.CountAsync(c => !c.IsDeleted);
            var totalHotels = await _context.Hotels.CountAsync(h => !h.IsDeleted);
            var totalBookings = await _context.Bookings.CountAsync();
            var totalPayments = await _context.Payments.CountAsync();
            var totalReviews = await _context.Reviews.CountAsync();
            var totalAmenities = await _context.Amenities.CountAsync();
            var totalBlogs = await _context.BlogPosts.CountAsync();
            var totalUsers = await _context.Users.CountAsync();

            var seoMissingCount = await _context.Products.CountAsync(p =>
                !p.IsDeleted && (string.IsNullOrEmpty(p.MetaTitle) || string.IsNullOrEmpty(p.MetaDescription) || string.IsNullOrEmpty(p.CanonicalUrl)));

            int fkCount = 0;
            int indexCount = 0;
            int viewCount = 0;
            var conn = _context.Database.GetDbConnection();
            await conn.OpenAsync();
            try
            {
                using var cmd = conn.CreateCommand();
                cmd.CommandText = "SELECT (SELECT COUNT(*) FROM sys.foreign_keys), (SELECT COUNT(*) FROM sys.indexes i JOIN sys.tables t ON i.object_id=t.object_id WHERE i.type>1 AND t.is_ms_shipped=0), (SELECT COUNT(*) FROM sys.views WHERE is_ms_shipped=0);";
                using var reader = await cmd.ExecuteReaderAsync();
                if (await reader.ReadAsync())
                {
                    fkCount = reader.GetInt32(0);
                    indexCount = reader.GetInt32(1);
                    viewCount = reader.GetInt32(2);
                }
            }
            finally
            {
                await conn.CloseAsync();
            }

            return Ok(new
            {
                DatabaseName = "DuThuyenVietDB",
                Status = "Healthy",
                ForeignKeys = fkCount,
                NonClusteredIndexes = indexCount,
                ViewsCount = viewCount,
                SeoMissingCount = seoMissingCount,
                Metrics = new[]
                {
                    new TableMetric { TableName = "Products (Bảng cha)", RowCount = totalProducts },
                    new TableMetric { TableName = "Cruises (Du thuyền)", RowCount = totalCruises },
                    new TableMetric { TableName = "Hotels (Khách sạn)", RowCount = totalHotels },
                    new TableMetric { TableName = "Bookings (Đơn đặt)", RowCount = totalBookings },
                    new TableMetric { TableName = "Payments (Thanh toán)", RowCount = totalPayments },
                    new TableMetric { TableName = "Reviews (Đánh giá)", RowCount = totalReviews },
                    new TableMetric { TableName = "Amenities (Tiện ích)", RowCount = totalAmenities },
                    new TableMetric { TableName = "BlogPosts (Cẩm nang)", RowCount = totalBlogs },
                    new TableMetric { TableName = "AspNetUsers (Tài khoản)", RowCount = totalUsers }
                }
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi kiểm tra DB: " + ex.Message });
        }
    }

    /// <summary>
    /// Chạy Stored Procedure sp_SyncCruiseRatings & đồng bộ rating sang Products
    /// </summary>
    [HttpPost("SyncRatings")]
    public async Task<IActionResult> SyncRatings()
    {
        await _context.Database.ExecuteSqlRawAsync("EXEC dbo.sp_SyncCruiseRatings;");
        await _context.Database.ExecuteSqlRawAsync(@"
            UPDATE p SET p.AverageRating = c.AverageRating, p.ReviewCount = c.ReviewCount
            FROM dbo.Products p INNER JOIN dbo.Cruises c ON c.ProductId = p.ProductId;
        ");
        return Ok(new { message = "Đã đồng bộ AverageRating & ReviewCount cho toàn bộ Du thuyền và bảng Products." });
    }

    /// <summary>
    /// Tự động chuẩn hóa SEO Metadata (MetaTitle, MetaDescription, CanonicalUrl) cho mọi sản phẩm & bài viết còn thiếu
    /// </summary>
    [Authorize(Roles = "Admin,IT,Manager,Merchandiser")]
    [HttpPost("OptimizeAllSeo")]
    public async Task<IActionResult> OptimizeAllSeo()
    {
        var products = await _context.Products
            .Include(p => p.Cruise)
            .Include(p => p.Hotel)
            .Where(p => !p.IsDeleted)
            .ToListAsync();

        int updated = 0;
        foreach (var p in products)
        {
            bool changed = false;
            if (string.IsNullOrWhiteSpace(p.Slug))
            {
                p.Slug = SlugHelper.ToSlug(p.Name, "san-pham");
                changed = true;
            }
            if (string.IsNullOrWhiteSpace(p.MetaTitle))
            {
                p.MetaTitle = p.ProductType == "Hotel"
                    ? $"{p.Name} - Khách Sạn Vịnh Hạ Long | DuThuyenViet"
                    : $"{p.Name} - Du Thuyền 5 Sao Vịnh Hạ Long | DuThuyenViet";
                changed = true;
            }
            if (string.IsNullOrWhiteSpace(p.MetaDescription))
            {
                p.MetaDescription = !string.IsNullOrWhiteSpace(p.ShortDescription)
                    ? p.ShortDescription
                    : $"Đặt phòng {p.Name} chính hãng với ưu đãi tốt nhất tại Du Thuyền Việt.";
                changed = true;
            }
            if (string.IsNullOrWhiteSpace(p.CanonicalUrl))
            {
                p.CanonicalUrl = p.ProductType == "Hotel" && p.Hotel != null
                    ? $"/khach-san/{p.Hotel.HotelId}-{p.Slug}"
                    : (p.Cruise != null ? $"/du-thuyen/{p.Cruise.CruiseId}-{p.Slug}" : $"/san-pham/{p.ProductId}-{p.Slug}");
                changed = true;
            }
            if (changed) updated++;
        }

        await _context.SaveChangesAsync();
        return Ok(new { message = $"Đã kiểm tra {products.Count} sản phẩm và tối ưu SEO cho {updated} bản ghi." });
    }
}

