using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace DuThuyenVietAPI.Controllers;

/// <summary>
/// Server-side SEO HTML Renderer cho Facebook Sharing Scraper, Zalo Crawler, và SEOquake.
/// Đảm bảo mở link thân thiện (/du-thuyen/..., /khach-san/..., /cam-nang/...) trả về HTML có sẵn
/// OpenGraph (og:title, og:description, og:image, og:url), canonical, meta description &amp; JSON-LD.
/// </summary>
public class SeoPagesController : Controller
{
    private readonly DuThuyenVietDBContext _context;
    private readonly IWebHostEnvironment _env;

    public SeoPagesController(DuThuyenVietDBContext context, IWebHostEnvironment env)
    {
        _context = context;
        _env = env;
    }

    [HttpGet("/du-thuyen/{idOrSlug}")]
    public async Task<IActionResult> CruiseSeoPage(string idOrSlug)
    {
        var m = Regex.Match(idOrSlug ?? "", @"^(\d+)(?:-|$)");
        if (!m.Success || !int.TryParse(m.Groups[1].Value, out int id))
            return ServeHtmlTemplate("404.html", 404);

        var cruise = await _context.Cruises
            .Include(c => c.Product)
            .Include(c => c.Destination)
            .Include(c => c.CabinTypes)
            .Include(c => c.CruiseImages)
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CruiseId == id && !c.IsDeleted);

        if (cruise == null)
            return ServeHtmlTemplate("404.html", 404);

        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var canonicalPath = cruise.Product?.CanonicalUrl ?? $"/du-thuyen/{cruise.CruiseId}-{cruise.Slug}";
        var title = cruise.Product?.MetaTitle ?? $"{cruise.Name} - Du Thuyền 5 Sao Vịnh Hạ Long | DuThuyenViet";
        var desc = cruise.Product?.MetaDescription ?? cruise.ShortDescription ?? $"Đặt phòng {cruise.Name} tại {cruise.Destination?.Name ?? "Vịnh Hạ Long"} giá ưu đãi nhất.";
        var keywords = cruise.Product?.MetaKeywords ?? $"{cruise.Name}, du thuyền hạ long, đặt phòng du thuyền";
        var rawImg = cruise.Product?.OgImageUrl
            ?? cruise.CruiseImages.OrderBy(i => i.DisplayOrder).Select(i => i.ImageUrl).FirstOrDefault()
            ?? cruise.ThumbnailUrl
            ?? "/images/default-cruise.jpg";
        var absImg = rawImg.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? rawImg : baseUrl + (rawImg.StartsWith("/") ? rawImg : "/" + rawImg);

        return await RenderWithSeoMeta("cruise-detail.html", title, desc, keywords, baseUrl + canonicalPath, absImg, "product");
    }

    [HttpGet("/khach-san/{idOrSlug}")]
    public async Task<IActionResult> HotelSeoPage(string idOrSlug)
    {
        var m = Regex.Match(idOrSlug ?? "", @"^(\d+)(?:-|$)");
        if (!m.Success || !int.TryParse(m.Groups[1].Value, out int id))
            return ServeHtmlTemplate("404.html", 404);

        var hotel = await _context.Hotels
            .Include(h => h.Product)
            .Include(h => h.HotelImages)
            .AsNoTracking()
            .FirstOrDefaultAsync(h => h.HotelId == id && !h.IsDeleted);

        if (hotel == null)
            return ServeHtmlTemplate("404.html", 404);

        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var canonicalPath = hotel.Product?.CanonicalUrl ?? $"/khach-san/{hotel.HotelId}-{hotel.Slug}";
        var title = hotel.Product?.MetaTitle ?? $"{hotel.Name} - Khách Sạn {hotel.StarRating} Sao Vịnh Hạ Long | DuThuyenViet";
        var desc = hotel.Product?.MetaDescription ?? hotel.ShortDescription ?? $"Đặt phòng {hotel.Name} tại {hotel.District ?? "Hạ Long"} gần vịnh giá tốt nhất.";
        var keywords = hotel.Product?.MetaKeywords ?? $"{hotel.Name}, khách sạn hạ long, {hotel.District ?? "Bãi Cháy"}";
        var rawImg = hotel.Product?.OgImageUrl
            ?? hotel.HotelImages.OrderBy(i => i.DisplayOrder).Select(i => i.ImageUrl).FirstOrDefault()
            ?? hotel.ThumbnailUrl
            ?? "/images/hero-bg.jpg";
        var absImg = rawImg.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? rawImg : baseUrl + (rawImg.StartsWith("/") ? rawImg : "/" + rawImg);

        return await RenderWithSeoMeta("hotel-detail.html", title, desc, keywords, baseUrl + canonicalPath, absImg, "website");
    }

    [HttpGet("/cam-nang/{slug}")]
    public async Task<IActionResult> BlogSeoPage(string slug)
    {
        var post = await _context.BlogPosts
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Slug == slug);

        if (post == null)
            return await RenderWithSeoMeta("blog.html", "Cẩm Nang Du Lịch Vịnh Hạ Long | DuThuyenViet", "Kinh nghiệm du lịch Vịnh Hạ Long, chọn du thuyền 5 sao và khách sạn ven biển.", "cẩm nang hạ long, du lịch hạ long", $"{Request.Scheme}://{Request.Host}/blog.html", $"{Request.Scheme}://{Request.Host}/images/hero-bg.jpg", "article");

        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var canonicalPath = post.CanonicalUrl ?? $"/cam-nang/{post.Slug}";
        var title = post.MetaTitle ?? $"{post.Title} | Du Thuyền Việt";
        var desc = post.MetaDescription ?? post.Summary ?? post.Title;
        var keywords = post.MetaKeywords ?? "cẩm nang du thuyền hạ long, kinh nghiệm du lịch vịnh hạ long";
        var rawImg = post.ThumbnailUrl ?? "/images/default-cruise.jpg";
        var absImg = rawImg.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? rawImg : baseUrl + (rawImg.StartsWith("/") ? rawImg : "/" + rawImg);

        return await RenderWithSeoMeta("blog.html", title, desc, keywords, baseUrl + canonicalPath, absImg, "article");
    }

    private async Task<IActionResult> RenderWithSeoMeta(
        string fileName,
        string title,
        string description,
        string keywords,
        string canonicalUrl,
        string ogImageUrl,
        string ogType)
    {
        var filePath = Path.Combine(_env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"), fileName);
        if (!System.IO.File.Exists(filePath))
            return NotFound();

        var html = await System.IO.File.ReadAllTextAsync(filePath, Encoding.UTF8);

        var eTitle = WebUtility.HtmlEncode(title);
        var eDesc = WebUtility.HtmlEncode(description);
        var eKw = WebUtility.HtmlEncode(keywords);
        var eCanon = WebUtility.HtmlEncode(canonicalUrl);
        var eImg = WebUtility.HtmlEncode(ogImageUrl);
        var eType = WebUtility.HtmlEncode(ogType);

        html = Regex.Replace(html, @"<title>.*?</title>", $"<title>{eTitle}</title>", RegexOptions.Singleline | RegexOptions.IgnoreCase);

        var seoTags = new StringBuilder();
        seoTags.AppendLine($@"    <meta name=""description"" content=""{eDesc}"">");
        seoTags.AppendLine($@"    <meta name=""keywords"" content=""{eKw}"">");
        seoTags.AppendLine(@"    <meta name=""robots"" content=""index, follow"">");
        seoTags.AppendLine($@"    <link rel=""canonical"" href=""{eCanon}"">");
        seoTags.AppendLine($@"    <meta property=""og:site_name"" content=""Du Thuyền Việt"">");
        seoTags.AppendLine($@"    <meta property=""og:type"" content=""{eType}"">");
        seoTags.AppendLine($@"    <meta property=""og:title"" content=""{eTitle}"">");
        seoTags.AppendLine($@"    <meta property=""og:description"" content=""{eDesc}"">");
        seoTags.AppendLine($@"    <meta property=""og:image"" content=""{eImg}"">");
        seoTags.AppendLine($@"    <meta property=""og:url"" content=""{eCanon}"">");
        seoTags.AppendLine(@"    <meta name=""twitter:card"" content=""summary_large_image"">");
        seoTags.AppendLine($@"    <meta name=""twitter:title"" content=""{eTitle}"">");
        seoTags.AppendLine($@"    <meta name=""twitter:description"" content=""{eDesc}"">");
        seoTags.AppendLine($@"    <meta name=""twitter:image"" content=""{eImg}"">");

        html = html.Replace("</head>", seoTags.ToString() + "</head>", StringComparison.OrdinalIgnoreCase);

        return Content(html, "text/html; charset=utf-8");
    }

    private IActionResult ServeHtmlTemplate(string fileName, int statusCode)
    {
        var filePath = Path.Combine(_env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"), fileName);
        if (!System.IO.File.Exists(filePath)) return StatusCode(statusCode);
        var html = System.IO.File.ReadAllText(filePath, Encoding.UTF8);
        return new ContentResult { Content = html, ContentType = "text/html; charset=utf-8", StatusCode = statusCode };
    }
}

