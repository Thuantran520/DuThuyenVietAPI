using DuThuyenVietAPI.Models;
using DuThuyenVietAPI.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.AspNetCore.Rewrite;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.AspNetCore.HttpOverrides;
using System.IO.Compression;
using System.Text;
using System.Security.Claims;
var builder = WebApplication.CreateBuilder(args);

// Nạp file bảo mật appsettings.Secrets.json (tự động đè các giá trị bí mật như VNPAY, PayPal, JWT nếu file tồn tại)
builder.Configuration.AddJsonFile("appsettings.Secrets.json", optional: true, reloadOnChange: true);

// Add services to the container.                                                                                                                                            
builder.Services.AddControllersWithViews();
builder.Services.AddHttpClient<MailchimpService>();
builder.Services.AddHostedService<CloudflareTunnelHostedService>();
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
    options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Concat(new[]
    {
        "application/json",
        "text/plain",
        "text/css",
        "application/javascript",
        "text/javascript",
        "image/svg+xml"
    });
});
builder.Services.Configure<BrotliCompressionProviderOptions>(options =>
{
    options.Level = CompressionLevel.Fastest;
});
builder.Services.Configure<GzipCompressionProviderOptions>(options =>
{
    options.Level = CompressionLevel.Fastest;
});
// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle                                                                                     
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Lấy chuỗi kết nối từ appsettings.json                                                                                                                                     
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");

// Add CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll", builder =>
        builder.AllowAnyOrigin()
               .AllowAnyMethod()
               .AllowAnyHeader());
});

// Kích hoạt Database                                                                                                                                                        
builder.Services.AddDbContext<DuThuyenVietDBContext>(options =>
        options.UseSqlServer(connectionString));

// Add Identity + Giới hạn đăng nhập sai chống Brute-Force / Spam
builder.Services.AddIdentity<ApplicationUser, IdentityRole>(options =>
{
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.AllowedForNewUsers = true;
})
    .AddEntityFrameworkStores<DuThuyenVietDBContext>()
    .AddDefaultTokenProviders();

// Add JWT Authentication
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme;
})
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Issuer"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!)),
            RoleClaimType = ClaimTypes.Role,
            NameClaimType = ClaimTypes.Name
        };
    });

var app = builder.Build();

// Hỗ trợ Reverse Proxy / Cloudflare Tunnel / Render / Azure nhận đúng HTTPS & Domain thật
var forwardedHeaderOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost
};
forwardedHeaderOptions.KnownNetworks.Clear();
forwardedHeaderOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedHeaderOptions);

// Xử lý trang 404 tự động cho các route tĩnh không tìm thấy (không áp dụng cho /api để tránh trả HTML thay JSON)
app.UseWhen(ctx => !ctx.Request.Path.StartsWithSegments("/api"), appBuilder =>
{
    appBuilder.UseStatusCodePagesWithReExecute("/404.html");
});

// Configure the HTTP request pipeline.                                                                                                                                      

if (app.Environment.IsDevelopment())
{
    // Chỉ cho phép mở Swagger trên máy cục bộ (localhost), chặn hoàn toàn khi truy cập qua Internet / Cloudflare Tunnel
    app.UseWhen(ctx =>
        (ctx.Request.Host.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || ctx.Request.Host.Host == "127.0.0.1")
        && !ctx.Request.Headers.ContainsKey("X-Forwarded-Host")
        && !ctx.Request.Headers.ContainsKey("CF-Connecting-IP")
        && !ctx.Request.Headers.ContainsKey("CF-Ray"),
        swaggerApp =>
        {
            swaggerApp.UseSwagger();
            swaggerApp.UseSwaggerUI();
        });
}

// Security Headers bảo vệ ứng dụng khi công khai trên Internet
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    await next();
});

app.UseWhen(ctx => !ctx.Request.Headers.ContainsKey("X-Forwarded-Proto"), appBuilder =>
{
    appBuilder.UseHttpsRedirection();
});
app.UseResponseCompression();

// Rewrite ảnh nền hero nặng đang bị khóa sang bản nén hero-bg-opt.jpg
app.UseRewriter(new RewriteOptions()
    .AddRewrite(@"^images/hero-bg\.jpg$", "images/hero-bg-opt.jpg", skipRemainingRules: true));

// Các trang chính (/, /index.html, /search.html, /hotels.html, /blog.html) đi qua SeoPagesController
// để tự động gắn thẻ OpenGraph/Twitter Card chuẩn theo tên miền thật (hỗ trợ embed Zalo, Facebook, Teams).
var seoHandledPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
    "/", "/index.html", "/search.html", "/hotels.html", "/blog.html"
};
app.UseWhen(ctx => !seoHandledPaths.Contains(ctx.Request.Path.Value ?? string.Empty), staticApp =>
{
    staticApp.UseDefaultFiles();
    staticApp.UseStaticFiles(new StaticFileOptions
    {
        OnPrepareResponse = ctx =>
        {
            var reqPath = ctx.Context.Request.Path.Value ?? string.Empty;
            if (reqPath.StartsWith("/images/", StringComparison.OrdinalIgnoreCase)
                || reqPath.StartsWith("/vendor/", StringComparison.OrdinalIgnoreCase))
            {
                ctx.Context.Response.Headers["Cache-Control"] = "public,max-age=604800";
            }
            else
            {
                // Tránh trình duyệt giữ Disk Cache giao diện cũ (.html, .css, .js) sau khi cập nhật
                ctx.Context.Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
                ctx.Context.Response.Headers["Pragma"] = "no-cache";
                ctx.Context.Response.Headers["Expires"] = "0";
            }
        }
    });
});

app.UseCors("AllowAll");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Tự động tạo các quyền (Roles) nếu chưa có trong Database
using (var scope = app.Services.CreateScope())
{
    var context = scope.ServiceProvider.GetRequiredService<DuThuyenVietDBContext>();
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Reviews') AND name = 'StaffReply') ALTER TABLE Reviews ADD StaffReply NVARCHAR(MAX) NULL;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Reviews') AND name = 'StaffReplyUserId') ALTER TABLE Reviews ADD StaffReplyUserId NVARCHAR(450) NULL;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'StoredImages') CREATE TABLE StoredImages (Id INT IDENTITY(1,1) PRIMARY KEY, FileName NVARCHAR(255) NOT NULL, ContentType NVARCHAR(100) NOT NULL, Data VARBINARY(MAX) NOT NULL, CreatedAt DATETIME DEFAULT GETDATE());"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'NewsletterSubscribers') CREATE TABLE NewsletterSubscribers (SubscriberId INT IDENTITY(1,1) PRIMARY KEY, Email NVARCHAR(255) NOT NULL UNIQUE, FullName NVARCHAR(150) NULL, IsActive BIT NOT NULL DEFAULT 1, SubscribedAt DATETIME NOT NULL DEFAULT GETDATE());"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('Cruises') AND name = 'IsDeleted') ALTER TABLE Cruises ADD IsDeleted BIT NOT NULL DEFAULT 0;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('ChatConversations') AND name = 'UserId') ALTER TABLE ChatConversations ADD UserId NVARCHAR(450) NULL;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PopupAds') AND name = 'PromotionId') ALTER TABLE PopupAds ADD PromotionId INT NULL;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF COL_LENGTH('Products', 'MapUrl') IS NULL ALTER TABLE Products ADD MapUrl NVARCHAR(1000) NULL;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF COL_LENGTH('Products', 'Latitude') IS NULL ALTER TABLE Products ADD Latitude DECIMAL(9,6) NULL;"); } catch { }
    try { context.Database.ExecuteSqlRaw("IF COL_LENGTH('Products', 'Longitude') IS NULL ALTER TABLE Products ADD Longitude DECIMAL(9,6) NULL;"); } catch { }

    var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
    var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
    string[] roles = { "Admin", "Manager", "Accountant", "Merchandiser", "IT", "Staff", "Customer" };
    foreach (var role in roles)
    {
        if (!await roleManager.RoleExistsAsync(role))
        {
            await roleManager.CreateAsync(new IdentityRole(role));
        }
    }
    
    // Seed default operational accounts if missing
    var seedAccounts = new (string Email, string UserName, string FullName, string Password, string Role)[]
    {
        ("admin@duthuyenviet.vn", "admin", "Administrator", "Admin@123", "Admin"),
        ("merchandiser@duthuyenviet.vn", "merchandiser", "Quản Lý Sản Phẩm", "Product@123", "Merchandiser"),
        ("accountant@duthuyenviet.vn", "accountant", "Kế Toán Trưởng", "Account@123", "Accountant"),
        ("it@duthuyenviet.vn", "itsystem", "Kỹ Sư Hệ Thống IT", "ItSystem@123", "IT"),
        ("staff@duthuyenviet.vn", "staff", "Nhân Viên CSKH", "Staff@123", "Staff")
    };

    foreach (var acc in seedAccounts)
    {
        if (await userManager.FindByEmailAsync(acc.Email) == null)
        {
            var newUser = new ApplicationUser
            {
                UserName = acc.UserName,
                Email = acc.Email,
                FullName = acc.FullName,
                EmailConfirmed = true
            };
            var res = await userManager.CreateAsync(newUser, acc.Password);
            if (res.Succeeded)
            {
                await userManager.AddToRoleAsync(newUser, acc.Role);
            }
        }
    }

    var dbContext = scope.ServiceProvider.GetRequiredService<DuThuyenVietDBContext>();
    if (!await dbContext.Schedules.AnyAsync())
    {
        var cruises = await dbContext.Cruises.ToListAsync();
        foreach (var cruise in cruises)
        {
            dbContext.Schedules.Add(new Schedule { CruiseId = cruise.CruiseId, DepartureDate = DateTime.Now.AddDays(2), ReturnDate = DateTime.Now.AddDays(3), DurationLabel = "2 Ngày 1 Đêm", Status = "Open", CreatedAt = DateTime.Now });
            dbContext.Schedules.Add(new Schedule { CruiseId = cruise.CruiseId, DepartureDate = DateTime.Now.AddDays(5), ReturnDate = DateTime.Now.AddDays(7), DurationLabel = "3 Ngày 2 Đêm", Status = "Open", CreatedAt = DateTime.Now });
        }
        await dbContext.SaveChangesAsync();
    }
}

app.Run();