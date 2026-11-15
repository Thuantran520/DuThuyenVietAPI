using System.Text.RegularExpressions;
using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class AmenitiesController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;
    private readonly IWebHostEnvironment _env;

    public AmenitiesController(DuThuyenVietDBContext context, IWebHostEnvironment env)
    {
        _context = context;
        _env = env;
    }

    /// <summary>
    /// Lấy danh sách tất cả các tiện ích (Public)
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAllAmenities()
    {
        try
        {
            var amenities = await _context.Amenities
                .OrderBy(a => a.Name)
                .ToListAsync();

            return Ok(amenities);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    /// <summary>
    /// Lấy danh sách bộ Icon Hệ Thống Web (chỉ các file .svg, .png trong /images/icons)
    /// Nhân viên chỉ được chọn icon từ bộ icon hệ thống web, không dùng emoji của Windows.
    /// </summary>
    [HttpGet("SystemIcons")]
    public IActionResult GetSystemIcons()
    {
        try
        {
            var iconsDir = Path.Combine(_env.WebRootPath, "images", "icons");
            if (!Directory.Exists(iconsDir))
                Directory.CreateDirectory(iconsDir);

            var allowedExts = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".svg", ".png" };
            var files = Directory.GetFiles(iconsDir)
                .Where(f => allowedExts.Contains(Path.GetExtension(f)))
                .OrderByDescending(f => Path.GetExtension(f).Equals(".svg", StringComparison.OrdinalIgnoreCase))
                .ThenBy(f => Path.GetFileNameWithoutExtension(f))
                .Select(f =>
                {
                    var fileName = Path.GetFileName(f);
                    var baseName = Path.GetFileNameWithoutExtension(f);
                    return new
                    {
                        fileName,
                        label = baseName.Replace("-", " "),
                        url = $"/images/icons/{fileName}",
                        ext = Path.GetExtension(f).ToLowerInvariant()
                    };
                })
                .ToList();

            return Ok(files);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Không thể đọc bộ icon hệ thống: " + ex.Message });
        }
    }

    /// <summary>
    /// Tải lên file icon mới (.svg hoặc .png) vào trực tiếp bộ Icon Hệ Thống Web (/images/icons/)
    /// </summary>
    [Authorize(Roles = "Admin,Manager,Merchandiser,IT,Staff")]
    [HttpPost("UploadIcon")]
    public async Task<IActionResult> UploadSystemIcon(IFormFile? file)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Vui lòng chọn file icon (.svg hoặc .png)." });

        if (file.Length > 2 * 1024 * 1024)
            return BadRequest(new { message = "Kích thước file icon tối đa là 2MB." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext != ".svg" && ext != ".png")
            return BadRequest(new { message = "Hệ thống chỉ cho phép tải lên định dạng icon .svg hoặc .png." });

        var rawName = Path.GetFileNameWithoutExtension(file.FileName).ToLowerInvariant();
        var cleanName = Regex.Replace(rawName, @"[^a-z0-9\-_]", "-").Trim('-');
        if (string.IsNullOrWhiteSpace(cleanName))
            cleanName = "custom-icon";

        var iconsDir = Path.Combine(_env.WebRootPath, "images", "icons");
        if (!Directory.Exists(iconsDir))
            Directory.CreateDirectory(iconsDir);

        var finalFileName = $"{cleanName}-{DateTime.Now:HHmmss}{ext}";
        var fullPath = Path.Combine(iconsDir, finalFileName);

        await using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var url = $"/images/icons/{finalFileName}";
        return Ok(new
        {
            message = "Đã nạp icon mới vào bộ Icon Hệ Thống Web.",
            fileName = finalFileName,
            label = cleanName.Replace("-", " "),
            url
        });
    }

    public class CreateAmenityDTO
    {
        public string Name { get; set; } = null!;
        public string? IconClass { get; set; }
    }

    /// <summary>
    /// Thêm tiện ích mới (chỉ chấp nhận đường dẫn icon thuộc bộ icon hệ thống web .svg / .png)
    /// </summary>
    [Authorize(Roles = "Admin,Manager,Merchandiser,IT,Staff")]
    [HttpPost]
    public async Task<IActionResult> CreateAmenity([FromBody] CreateAmenityDTO dto)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(dto.Name))
                return BadRequest(new { message = "Tên tiện ích không được để trống." });

            var iconPath = (dto.IconClass ?? string.Empty).Trim();
            // Chặn hoàn toàn emoji Windows hoặc text tự do: bắt buộc thuộc /images/ và có đuôi .svg hoặc .png
            if (string.IsNullOrWhiteSpace(iconPath) ||
                !iconPath.StartsWith("/images/", StringComparison.OrdinalIgnoreCase) ||
                (!iconPath.EndsWith(".png", StringComparison.OrdinalIgnoreCase) &&
                 !iconPath.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)))
            {
                iconPath = "/images/icons/special-offer.png";
            }

            var amenity = new Amenity
            {
                Name = dto.Name.Trim(),
                IconClass = iconPath
            };

            _context.Amenities.Add(amenity);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "Đã thêm tiện ích thành công.",
                amenityId = amenity.AmenityId,
                name = amenity.Name,
                iconClass = amenity.IconClass
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    /// <summary>
    /// Xóa một mục tiện ích khỏi hệ thống (gỡ liên kết khỏi Du thuyền & Khách sạn trước khi xóa)
    /// </summary>
    [Authorize(Roles = "Admin,Manager,Merchandiser,IT,Staff")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteAmenity(int id)
    {
        try
        {
            var amenity = await _context.Amenities.FindAsync(id);
            if (amenity == null)
                return NotFound(new { message = "Không tìm thấy mục tiện ích cần xóa." });

            await _context.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM dbo.CruiseAmenities WHERE AmenityId = {id};");
            await _context.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM dbo.HotelAmenities WHERE AmenityId = {id};");

            _context.Amenities.Remove(amenity);
            await _context.SaveChangesAsync();

            return Ok(new { message = $"Đã xóa tiện ích \"{amenity.Name}\" khỏi hệ thống." });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi khi xóa tiện ích: " + ex.Message });
        }
    }
}
