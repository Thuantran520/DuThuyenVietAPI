using System.Text;
using System.Xml.Linq;
using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[ApiController]
public class SeoController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public SeoController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    /// <summary>
    /// Tự động sinh XML Sitemap chuẩn Google cho Du thuyền, Khách sạn, Cẩm nang và các trang tĩnh chính
    /// </summary>
    [HttpGet("/sitemap.xml")]
    [Produces("application/xml")]
    public async Task<IActionResult> GetSitemap()
    {
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        XNamespace ns = "http://www.sitemaps.org/schemas/sitemap/0.9";

        var urlElements = new List<XElement>
        {
            CreateUrlElement(ns, $"{baseUrl}/", DateTime.UtcNow, "daily", "1.0"),
            CreateUrlElement(ns, $"{baseUrl}/search.html", DateTime.UtcNow, "daily", "0.9"),
            CreateUrlElement(ns, $"{baseUrl}/hotels.html", DateTime.UtcNow, "daily", "0.9"),
            CreateUrlElement(ns, $"{baseUrl}/blog.html", DateTime.UtcNow, "weekly", "0.8")
        };

        var products = await _context.Products
            .Include(p => p.Cruise)
            .Include(p => p.Hotel)
            .AsNoTracking()
            .Where(p => !p.IsDeleted && p.IsActive)
            .ToListAsync();

        foreach (var p in products)
        {
            string path = p.CanonicalUrl ?? (p.ProductType == "Hotel" && p.Hotel != null
                ? $"/khach-san/{p.Hotel.HotelId}-{p.Slug}"
                : (p.Cruise != null ? $"/du-thuyen/{p.Cruise.CruiseId}-{p.Slug}" : ""));
            if (!string.IsNullOrEmpty(path))
            {
                urlElements.Add(CreateUrlElement(ns, $"{baseUrl}{path}", p.UpdatedAt ?? p.CreatedAt, "weekly", "0.8"));
            }
        }

        var blogs = await _context.BlogPosts
            .AsNoTracking()
            .Where(b => b.IsPublished)
            .ToListAsync();

        foreach (var b in blogs)
        {
            var path = !string.IsNullOrEmpty(b.CanonicalUrl) ? b.CanonicalUrl : $"/cam-nang/{b.Slug}";
            urlElements.Add(CreateUrlElement(ns, $"{baseUrl}{path}", b.PublishedAt ?? b.CreatedAt, "monthly", "0.7"));
        }

        var doc = new XDocument(
            new XDeclaration("1.0", "utf-8", "yes"),
            new XElement(ns + "urlset", urlElements)
        );

        return Content(doc.ToString(), "application/xml", Encoding.UTF8);
    }

    private static XElement CreateUrlElement(XNamespace ns, string loc, DateTime lastMod, string changeFreq, string priority)
    {
        return new XElement(ns + "url",
            new XElement(ns + "loc", loc),
            new XElement(ns + "lastmod", lastMod.ToString("yyyy-MM-dd")),
            new XElement(ns + "changefreq", changeFreq),
            new XElement(ns + "priority", priority)
        );
    }

    /// <summary>
    /// Sinh robots.txt chuẩn SEO (chặn trang admin, API, checkout, khai báo Sitemap)
    /// </summary>
    [HttpGet("/robots.txt")]
    [Produces("text/plain")]
    public IActionResult GetRobots()
    {
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var sb = new StringBuilder();
        sb.AppendLine("User-agent: *");
        sb.AppendLine("Allow: /");
        sb.AppendLine("Disallow: /admin/");
        sb.AppendLine("Disallow: /api/");
        sb.AppendLine("Disallow: /checkout.html");
        sb.AppendLine("Disallow: /login.html");
        sb.AppendLine("Disallow: /register.html");
        sb.AppendLine($"Sitemap: {baseUrl}/sitemap.xml");
        return Content(sb.ToString(), "text/plain", Encoding.UTF8);
    }

    /// <summary>
    /// Kiểm tra tình trạng SEO toàn site cho IT & Merchandiser
    /// </summary>
    [Authorize(Roles = "Admin,IT,Merchandiser,Manager")]
    [HttpGet("/api/Seo/Audit")]
    public async Task<IActionResult> GetSeoAudit()
    {
        var products = await _context.Products
            .AsNoTracking()
            .Where(p => !p.IsDeleted)
            .Select(p => new
            {
                p.ProductId,
                p.ProductType,
                CruiseId = p.Cruise != null ? p.Cruise.CruiseId : (int?)null,
                HotelId = p.Hotel != null ? p.Hotel.HotelId : (int?)null,
                p.Name,
                p.Slug,
                p.ThumbnailUrl,
                p.ShortDescription,
                p.MetaTitle,
                p.MetaDescription,
                p.MetaKeywords,
                p.CanonicalUrl,
                p.MapUrl,
                HasMetaTitle = !string.IsNullOrEmpty(p.MetaTitle),
                HasMetaDesc = !string.IsNullOrEmpty(p.MetaDescription),
                HasCanonical = !string.IsNullOrEmpty(p.CanonicalUrl)
            })
            .ToListAsync();

        return Ok(new
        {
            TotalProducts = products.Count,
            CompleteSeoCount = products.Count(p => p.HasMetaTitle && p.HasMetaDesc && p.HasCanonical),
            MissingSeoCount = products.Count(p => !p.HasMetaTitle || !p.HasMetaDesc || !p.HasCanonical),
            Items = products
        });
    }
}

