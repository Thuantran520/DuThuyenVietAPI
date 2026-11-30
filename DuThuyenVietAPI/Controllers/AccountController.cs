using DuThuyenVietAPI.DTOs;
using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class AccountController : ControllerBase
{
    // Bộ đếm chống spam đăng nhập theo địa chỉ IP (tối đa 10 lần sai / 15 phút)
    private static readonly ConcurrentDictionary<string, List<DateTime>> IpFailedLoginAttempts = new();
    private const int MaxIpFailedAttempts = 10;
    private static readonly TimeSpan IpLockoutWindow = TimeSpan.FromMinutes(15);

    private readonly UserManager<ApplicationUser> _userManager;
    private readonly RoleManager<IdentityRole> _roleManager;
    private readonly IConfiguration _configuration;

    public AccountController(UserManager<ApplicationUser> userManager, RoleManager<IdentityRole> roleManager, IConfiguration configuration)
    {
        _userManager = userManager;
        _roleManager = roleManager;
        _configuration = configuration;
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterDTO request)
    {
        var emailExists = await _userManager.FindByEmailAsync(request.Email);
        if (emailExists != null)
            return StatusCode(StatusCodes.Status400BadRequest, new { message = "Email này đã được đăng ký!" });

        var usernameExists = await _userManager.FindByNameAsync(request.Username);
        if (usernameExists != null)
            return StatusCode(StatusCodes.Status400BadRequest, new { message = "Tên đăng nhập đã có người sử dụng!" });

        if (!string.IsNullOrEmpty(request.PhoneNumber))
        {
            var phoneExists = await _userManager.Users.AnyAsync(u => u.PhoneNumber == request.PhoneNumber);
            if (phoneExists)
                return StatusCode(StatusCodes.Status400BadRequest, new { message = "Số điện thoại này đã được đăng ký!" });
        }

        ApplicationUser user = new ApplicationUser()
        {
            Email = request.Email,
            SecurityStamp = Guid.NewGuid().ToString(),
            UserName = !string.IsNullOrWhiteSpace(request.Username) ? request.Username : request.Email,
            FullName = request.FullName,
            PhoneNumber = request.PhoneNumber
        };
        var result = await _userManager.CreateAsync(user, request.Password);
        
        if (!result.Succeeded)
        {
            var errors = string.Join(", ", result.Errors.Select(e => e.Description));
            return StatusCode(StatusCodes.Status400BadRequest, new { message = $"Đăng ký thất bại! {errors}" });
        }

        // Automatically assign Customer role
        if (!await _roleManager.RoleExistsAsync("Customer"))
            await _roleManager.CreateAsync(new IdentityRole("Customer"));

        await _userManager.AddToRoleAsync(user, "Customer");

        return Ok(new { message = "User created successfully!" });
    }

    private string GetClientIp()
    {
        var cfIp = Request.Headers["CF-Connecting-IP"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(cfIp)) return cfIp.Trim();
        var fwd = Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(fwd)) return fwd.Split(',')[0].Trim();
        return HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }

    private static (bool IsBlocked, int RemainingMinutes) CheckIpRateLimit(string ip)
    {
        var now = DateTime.UtcNow;
        var list = IpFailedLoginAttempts.GetOrAdd(ip, _ => new List<DateTime>());
        lock (list)
        {
            list.RemoveAll(t => now - t > IpLockoutWindow);
            if (list.Count >= MaxIpFailedAttempts)
            {
                var oldest = list[0];
                var remaining = Math.Max(1, (int)Math.Ceiling((IpLockoutWindow - (now - oldest)).TotalMinutes));
                return (true, remaining);
            }
            return (false, 0);
        }
    }

    private static void RecordIpFailedAttempt(string ip)
    {
        var now = DateTime.UtcNow;
        var list = IpFailedLoginAttempts.GetOrAdd(ip, _ => new List<DateTime>());
        lock (list)
        {
            list.RemoveAll(t => now - t > IpLockoutWindow);
            list.Add(now);
        }
    }

    private static void ClearIpFailedAttempts(string ip)
    {
        IpFailedLoginAttempts.TryRemove(ip, out _);
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginDTO request)
    {
        var clientIp = GetClientIp();
        var (ipBlocked, ipRemainMinutes) = CheckIpRateLimit(clientIp);
        if (ipBlocked)
        {
            return StatusCode(429, new
            {
                message = $"Quá nhiều lần đăng nhập thất bại từ thiết bị của bạn. Vui lòng thử lại sau {ipRemainMinutes} phút."
            });
        }

        var identifier = (request?.UsernameOrEmail ?? string.Empty).Trim();
        var password = request?.Password ?? string.Empty;
        if (string.IsNullOrWhiteSpace(identifier) || string.IsNullOrEmpty(password))
        {
            return BadRequest(new { message = "Vui lòng nhập đầy đủ tên đăng nhập/email và mật khẩu." });
        }

        var user = await _userManager.FindByEmailAsync(identifier);
        if (user == null)
        {
            user = await _userManager.FindByNameAsync(identifier);
        }

        if (user != null)
        {
            // Bảo đảm tài khoản luôn bật cơ chế khóa khi đăng nhập sai nhiều lần
            if (!user.LockoutEnabled)
            {
                await _userManager.SetLockoutEnabledAsync(user, true);
            }

            if (await _userManager.IsLockedOutAsync(user))
            {
                var lockoutEnd = await _userManager.GetLockoutEndDateAsync(user);
                var remainMin = lockoutEnd.HasValue
                    ? Math.Max(1, (int)Math.Ceiling((lockoutEnd.Value - DateTimeOffset.UtcNow).TotalMinutes))
                    : 15;
                return StatusCode(429, new
                {
                    message = $"Tài khoản đã bị tạm khóa do đăng nhập sai quá 5 lần. Vui lòng thử lại sau {remainMin} phút."
                });
            }

            if (await _userManager.CheckPasswordAsync(user, password))
            {
                await _userManager.ResetAccessFailedCountAsync(user);
                ClearIpFailedAttempts(clientIp);

                // Hệ thống tự động lấy đúng vai trò trong DB (không cần checkbox chọn quyền quản trị)
                var userRoles = await _userManager.GetRolesAsync(user);
                if (userRoles == null || userRoles.Count == 0)
                {
                    userRoles = new List<string> { "Customer" };
                }

                var authClaims = new List<Claim>
                {
                    new Claim(ClaimTypes.Name, user.UserName ?? ""),
                    new Claim(ClaimTypes.Email, user.Email ?? ""),
                    new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
                    new Claim(ClaimTypes.NameIdentifier, user.Id ?? "")
                };

                foreach (var userRole in userRoles)
                {
                    authClaims.Add(new Claim(ClaimTypes.Role, userRole ?? ""));
                }

                var authSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_configuration["Jwt:Key"]!));

                var token = new JwtSecurityToken(
                    issuer: _configuration["Jwt:Issuer"],
                    audience: _configuration["Jwt:Issuer"],
                    expires: DateTime.Now.AddHours(3),
                    claims: authClaims,
                    signingCredentials: new SigningCredentials(authSigningKey, SecurityAlgorithms.HmacSha256)
                );

                return Ok(new
                {
                    token = new JwtSecurityTokenHandler().WriteToken(token),
                    expiration = token.ValidTo
                });
            }

            // Sai mật khẩu -> ghi nhận lần thất bại cho tài khoản và IP
            await _userManager.AccessFailedAsync(user);
            RecordIpFailedAttempt(clientIp);

            if (await _userManager.IsLockedOutAsync(user))
            {
                return StatusCode(429, new
                {
                    message = "Tài khoản đã bị tạm khóa 15 phút do đăng nhập sai quá 5 lần liên tiếp."
                });
            }

            var failedCount = await _userManager.GetAccessFailedCountAsync(user);
            var remainingAttempts = Math.Max(1, 5 - failedCount);
            return Unauthorized(new
            {
                message = $"Email hoặc mật khẩu không chính xác. Còn {remainingAttempts} lần thử trước khi tài khoản bị tạm khóa 15 phút."
            });
        }

        // Tài khoản không tồn tại -> vẫn ghi nhận giới hạn chống spam theo IP
        RecordIpFailedAttempt(clientIp);
        return Unauthorized(new { message = "Email hoặc mật khẩu không chính xác." });
    }

    [Authorize]
    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile()
    {
        // Get user from claims
        var email = User.FindFirstValue(ClaimTypes.Email);
        if (string.IsNullOrEmpty(email)) return Unauthorized();

        var user = await _userManager.FindByEmailAsync(email);
        if (user == null) return NotFound("User not found");

        var roles = User.FindAll(ClaimTypes.Role).Select(c => c.Value).ToList();

        return Ok(new
        {
            user.Id,
            user.UserName,
            user.Email,
            user.FullName,
            user.PhoneNumber,
            user.AvatarUrl,
            Roles = roles
        });
    }

    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileDTO request)
    {
        var email = User.FindFirstValue(ClaimTypes.Email);
        if (string.IsNullOrEmpty(email)) return Unauthorized();

        var user = await _userManager.FindByEmailAsync(email);
        if (user == null) return NotFound("User not found");

        user.FullName = request.FullName;
        user.PhoneNumber = request.PhoneNumber;
        
        var result = await _userManager.UpdateAsync(user);
        if (result.Succeeded)
            return Ok(new { message = "Profile updated successfully" });
            
        return BadRequest("Failed to update profile");
    }

    [Authorize]
    [HttpPost("avatar")]
    public async Task<IActionResult> UploadAvatar(IFormFile file)
    {
        try
        {
            if (file == null || file.Length == 0)
                return BadRequest("No file uploaded");

            var email = User.FindFirstValue(ClaimTypes.Email);
            var user = await _userManager.FindByEmailAsync(email ?? "");
            if (user == null) return NotFound("User not found");

            var uploadsFolder = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads");
            if (!Directory.Exists(uploadsFolder))
            {
                Directory.CreateDirectory(uploadsFolder);
            }

            var uniqueFileName = Guid.NewGuid().ToString() + "_" + Path.GetFileName(file.FileName);
            var filePath = Path.Combine(uploadsFolder, uniqueFileName);

            using (var stream = new FileStream(filePath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            if (!string.IsNullOrEmpty(user.AvatarUrl) && user.AvatarUrl.StartsWith("/uploads/"))
            {
                var oldFileName = Path.GetFileName(user.AvatarUrl);
                var oldFilePath = Path.Combine(uploadsFolder, oldFileName);
                if (System.IO.File.Exists(oldFilePath))
                {
                    System.IO.File.Delete(oldFilePath);
                }
            }

            user.AvatarUrl = $"/uploads/{uniqueFileName}";
            await _userManager.UpdateAsync(user);

            return Ok(new { message = "Avatar uploaded successfully to database", avatarUrl = user.AvatarUrl });
        }
        catch (Exception ex)
        {
            return StatusCode(500, $"Internal server error: {ex.Message}");
        }
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDTO request)
    {
        var email = User.FindFirstValue(ClaimTypes.Email);
        if (string.IsNullOrEmpty(email)) return Unauthorized();

        var user = await _userManager.FindByEmailAsync(email);
        if (user == null) return NotFound(new { message = "Không tìm thấy người dùng." });

        if (string.IsNullOrEmpty(request.OldPassword) || string.IsNullOrEmpty(request.NewPassword))
        {
            return BadRequest(new { message = "Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới." });
        }

        var result = await _userManager.ChangePasswordAsync(user, request.OldPassword, request.NewPassword);
        if (result.Succeeded)
        {
            return Ok(new { message = "Đổi mật khẩu thành công!" });
        }

        var errors = string.Join(", ", result.Errors.Select(e => e.Description));
        return BadRequest(new { message = $"Đổi mật khẩu thất bại: {errors}" });
    }
}
