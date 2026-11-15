using DuThuyenVietAPI.Models;
using DuThuyenVietAPI.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Net;
using System.Net.Mail;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class MarketingController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;
    private readonly IConfiguration _configuration;
    private readonly MailchimpService _mailchimp;

    public MarketingController(DuThuyenVietDBContext context, IConfiguration configuration, MailchimpService mailchimp)
    {
        _context = context;
        _configuration = configuration;
        _mailchimp = mailchimp;
    }

    public class SubscribeDTO
    {
        public string Email { get; set; } = string.Empty;
        public string? FullName { get; set; }
    }

    [HttpPost("Subscribe")]
    [AllowAnonymous]
    public async Task<IActionResult> Subscribe([FromBody] SubscribeDTO dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email) || !dto.Email.Contains('@'))
            return BadRequest(new { message = "Email đăng ký nhận tin không hợp lệ." });

        var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
        var existing = await _context.NewsletterSubscribers
            .FirstOrDefaultAsync(s => s.Email.ToLower() == normalizedEmail);

        if (existing != null)
        {
            existing.IsActive = true;
            if (!string.IsNullOrWhiteSpace(dto.FullName)) existing.FullName = dto.FullName.Trim();
            await _context.SaveChangesAsync();

            var syncedExisting = false;
            if (_mailchimp.IsConfigured)
            {
                var (ok, _) = await _mailchimp.UpsertMemberAsync(normalizedEmail, existing.FullName, "subscribed");
                syncedExisting = ok;
            }
            return Ok(new { message = "Email của bạn đã được kích hoạt lại danh sách nhận ưu đãi Du Thuyền Việt!", mailchimpSynced = syncedExisting });
        }

        _context.NewsletterSubscribers.Add(new NewsletterSubscriber
        {
            Email = normalizedEmail,
            FullName = dto.FullName?.Trim(),
            IsActive = true,
            SubscribedAt = DateTime.Now
        });
        await _context.SaveChangesAsync();

        var syncedNew = false;
        if (_mailchimp.IsConfigured)
        {
            var (ok, _) = await _mailchimp.UpsertMemberAsync(normalizedEmail, dto.FullName?.Trim(), "subscribed");
            syncedNew = ok;
        }

        return Ok(new { message = "Đăng ký nhận bản tin ưu đãi Du Thuyền & Khách Sạn Hạ Long thành công!", mailchimpSynced = syncedNew });
    }

    public class UnsubscribeDTO
    {
        public string Email { get; set; } = string.Empty;
    }

    [HttpPost("Unsubscribe")]
    [AllowAnonymous]
    public async Task<IActionResult> Unsubscribe([FromBody] UnsubscribeDTO dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email) || !dto.Email.Contains('@'))
            return BadRequest(new { message = "Địa chỉ Email cần hủy nhận tin không hợp lệ." });

        var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
        var existing = await _context.NewsletterSubscribers
            .FirstOrDefaultAsync(s => s.Email.ToLower() == normalizedEmail);

        if (existing != null)
        {
            existing.IsActive = false;
        }
        else
        {
            _context.NewsletterSubscribers.Add(new NewsletterSubscriber
            {
                Email = normalizedEmail,
                IsActive = false,
                SubscribedAt = DateTime.Now
            });
        }

        await _context.SaveChangesAsync();

        var mailchimpSynced = false;
        if (_mailchimp.IsConfigured)
        {
            var (ok, _) = await _mailchimp.UpsertMemberAsync(normalizedEmail, existing?.FullName, "unsubscribed");
            mailchimpSynced = ok;
        }

        return Ok(new
        {
            email = normalizedEmail,
            isActive = false,
            mailchimpSynced,
            message = "Đã hủy nhận thông báo quảng cáo và đồng bộ trạng thái thành công."
        });
    }

    private async Task<int> SyncUnsubscribedFromMailchimpAsync()
    {
        if (!_mailchimp.IsConfigured) return 0;

        var remoteStatuses = await _mailchimp.FetchRemoteMemberStatusesAsync();
        if (remoteStatuses.Count == 0) return 0;

        var activeSubs = await _context.NewsletterSubscribers
            .Where(s => s.IsActive)
            .ToListAsync();

        int updated = 0;
        foreach (var sub in activeSubs)
        {
            var key = (sub.Email ?? string.Empty).Trim().ToLowerInvariant();
            if (remoteStatuses.TryGetValue(key, out var remoteStatus)
                && (remoteStatus == "unsubscribed" || remoteStatus == "cleaned" || remoteStatus == "archived"))
            {
                sub.IsActive = false;
                updated++;
            }
        }

        if (updated > 0)
        {
            await _context.SaveChangesAsync();
        }

        return updated;
    }

    [HttpGet("Subscribers")]
    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    public async Task<IActionResult> GetSubscribers()
    {
        await SyncUnsubscribedFromMailchimpAsync();

        var list = await _context.NewsletterSubscribers
            .OrderByDescending(s => s.SubscribedAt)
            .Select(s => new
            {
                s.SubscriberId,
                s.Email,
                s.FullName,
                s.IsActive,
                s.SubscribedAt
            })
            .ToListAsync();

        return Ok(new { total = list.Count, activeCount = list.Count(x => x.IsActive), items = list });
    }

    public class UpdateSubscriberStatusDTO
    {
        public bool IsActive { get; set; }
    }

    [HttpPut("Subscribers/{id:int}/Status")]
    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    public async Task<IActionResult> UpdateSubscriberStatus(int id, [FromBody] UpdateSubscriberStatusDTO dto)
    {
        var subscriber = await _context.NewsletterSubscribers.FindAsync(id);
        if (subscriber == null)
            return NotFound(new { message = "Không tìm thấy email đăng ký trong hệ thống." });

        subscriber.IsActive = dto.IsActive;
        await _context.SaveChangesAsync();

        var mailchimpSynced = false;
        string? syncErr = null;
        if (_mailchimp.IsConfigured)
        {
            var (ok, err) = await _mailchimp.UpsertMemberAsync(subscriber.Email, subscriber.FullName, dto.IsActive ? "subscribed" : "unsubscribed");
            mailchimpSynced = ok;
            syncErr = err;
        }

        return Ok(new
        {
            subscriberId = subscriber.SubscriberId,
            email = subscriber.Email,
            isActive = subscriber.IsActive,
            mailchimpSynced,
            message = dto.IsActive
                ? $"Đã kích hoạt lại nhận tin cho {subscriber.Email}."
                : $"Đã chuyển {subscriber.Email} sang trạng thái Hủy nhận tin{(mailchimpSynced ? " và đồng bộ Mailchimp" : string.IsNullOrEmpty(syncErr) ? "" : $" (lỗi đồng bộ Mailchimp: {syncErr})")}"
        });
    }

    [HttpDelete("Subscribers/{id:int}")]
    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    public async Task<IActionResult> DeleteSubscriber(int id)
    {
        var subscriber = await _context.NewsletterSubscribers.FindAsync(id);
        if (subscriber == null)
            return NotFound(new { message = "Không tìm thấy email cần xóa." });

        var email = subscriber.Email;
        _context.NewsletterSubscribers.Remove(subscriber);
        await _context.SaveChangesAsync();

        var mailchimpDeleted = false;
        string? deleteErr = null;
        if (_mailchimp.IsConfigured)
        {
            var (ok, err) = await _mailchimp.DeleteMemberAsync(email);
            mailchimpDeleted = ok;
            deleteErr = err;
        }

        return Ok(new
        {
            subscriberId = id,
            email,
            mailchimpDeleted,
            message = $"Đã xóa email {email} khỏi danh sách Email Marketing{(mailchimpDeleted ? " và Mailchimp Audience." : string.IsNullOrEmpty(deleteErr) ? "." : $" (lưu ý Mailchimp: {deleteErr}).")}"
        });
    }

    [HttpGet("MailchimpStatus")]
    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    public IActionResult GetMailchimpStatus()
    {
        return Ok(new
        {
            configured = _mailchimp.IsConfigured,
            serverPrefix = _mailchimp.IsConfigured ? _mailchimp.ServerPrefix : null,
            audienceIdMasked = _mailchimp.IsConfigured ? _mailchimp.MaskedAudienceId : null
        });
    }

    [HttpPost("SyncMailchimp")]
    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    public async Task<IActionResult> SyncMailchimp()
    {
        if (!_mailchimp.IsConfigured)
        {
            return BadRequest(new { message = "Chưa cấu hình Mailchimp:ApiKey và Mailchimp:AudienceId trong appsettings.Secrets.json." });
        }

        var subscribers = await _context.NewsletterSubscribers.ToListAsync();
        if (subscribers.Count == 0)
        {
            return Ok(new { syncedCount = 0, failedCount = 0, message = "Chưa có email đăng ký nào để đồng bộ." });
        }

        var (syncedCount, failedCount, errors) = await _mailchimp.SyncSubscribersAsync(subscribers);
        await _context.SaveChangesAsync();
        return Ok(new
        {
            syncedCount,
            failedCount,
            errors,
            message = $"Đã đồng bộ 2 chiều {syncedCount}/{subscribers.Count} subscriber với Mailchimp Audience."
        });
    }

    public class SendCampaignDTO
    {
        public string Subject { get; set; } = string.Empty;
        public string HtmlBody { get; set; } = string.Empty;
        public string? TestEmail { get; set; }
        public string? Provider { get; set; } // "auto" | "mailchimp" | "smtp"
    }

    [HttpPost("SendCampaign")]
    [Authorize(Roles = "Admin,Manager,Merchandiser")]
    public async Task<IActionResult> SendCampaign([FromBody] SendCampaignDTO dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Subject) || string.IsNullOrWhiteSpace(dto.HtmlBody))
            return BadRequest(new { message = "Vui lòng nhập tiêu đề và nội dung Email Marketing." });

        var provider = (dto.Provider ?? "auto").Trim().ToLowerInvariant();
        if (provider == "mailchimp" || (provider == "auto" && _mailchimp.IsConfigured))
        {
            if (!_mailchimp.IsConfigured)
            {
                return BadRequest(new { message = "Chưa cấu hình Mailchimp:ApiKey và Mailchimp:AudienceId trong appsettings.Secrets.json." });
            }

            List<NewsletterSubscriber>? activeSubscribers = null;
            string? testRecipientName = null;
            int recipientCount = 1;
            if (string.IsNullOrWhiteSpace(dto.TestEmail))
            {
                await SyncUnsubscribedFromMailchimpAsync();
                activeSubscribers = await _context.NewsletterSubscribers
                    .Where(s => s.IsActive)
                    .ToListAsync();
                recipientCount = activeSubscribers.Count;
                if (recipientCount == 0)
                    return BadRequest(new { message = "Chưa có email khách hàng nào đăng ký nhận tin." });
            }
            else
            {
                var testNorm = dto.TestEmail.Trim().ToLowerInvariant();
                testRecipientName = await _context.NewsletterSubscribers
                    .Where(s => s.Email.ToLower() == testNorm && !string.IsNullOrWhiteSpace(s.FullName))
                    .Select(s => s.FullName)
                    .FirstOrDefaultAsync();

                if (string.IsNullOrWhiteSpace(testRecipientName))
                {
                    testRecipientName = await _context.Users
                        .Where(u => u.NormalizedEmail == testNorm.ToUpperInvariant() && !string.IsNullOrWhiteSpace(u.FullName))
                        .Select(u => u.FullName)
                        .FirstOrDefaultAsync();
                }
            }

            var mcResult = await _mailchimp.SendCampaignAsync(dto.Subject, dto.HtmlBody, dto.TestEmail, activeSubscribers, testRecipientName);
            if (!mcResult.Success)
                return BadRequest(new { message = mcResult.Message, campaignId = mcResult.CampaignId });

            return Ok(new
            {
                sentVia = "Mailchimp",
                sentViaMailchimp = true,
                sentViaSmtp = false,
                campaignId = mcResult.CampaignId,
                isTest = mcResult.IsTest,
                syncedCount = mcResult.SyncedCount,
                recipientCount,
                message = mcResult.Message
            });
        }

        var recipients = new List<string>();
        if (!string.IsNullOrWhiteSpace(dto.TestEmail))
        {
            recipients.Add(dto.TestEmail.Trim());
        }
        else
        {
            recipients = await _context.NewsletterSubscribers
                .Where(s => s.IsActive)
                .Select(s => s.Email)
                .ToListAsync();
        }

        if (recipients.Count == 0)
            return BadRequest(new { message = "Chưa có email khách hàng nào đăng ký nhận tin." });

        var smtpHost = _configuration["Smtp:Host"];
        var smtpPort = int.TryParse(_configuration["Smtp:Port"], out var p) ? p : 587;
        var smtpUser = _configuration["Smtp:Username"];
        var smtpPass = _configuration["Smtp:Password"];
        var fromEmail = _configuration["Smtp:FromEmail"] ?? smtpUser ?? "marketing@duthuyenviet.vn";
        var fromName = _configuration["Smtp:FromName"] ?? "Du Thuyền Việt";

        bool hasSmtpCreds = !string.IsNullOrWhiteSpace(smtpHost)
            && !string.IsNullOrWhiteSpace(smtpUser)
            && !string.IsNullOrWhiteSpace(smtpPass)
            && !smtpPass.StartsWith("YOUR_");

        if (!hasSmtpCreds)
        {
            return Ok(new
            {
                sentViaSmtp = false,
                recipientCount = recipients.Count,
                recipients,
                subject = dto.Subject,
                message = $"Đã tạo chiến dịch Email Marketing tới {recipients.Count} người nhận (chế độ mô phỏng vì chưa cấu hình Smtp:Host/Username/Password trong appsettings.Secrets.json)."
            });
        }

        int sentCount = 0;
        var errors = new List<string>();
        using var client = new SmtpClient(smtpHost, smtpPort)
        {
            EnableSsl = true,
            Credentials = new NetworkCredential(smtpUser, smtpPass)
        };

        foreach (var to in recipients)
        {
            try
            {
                using var mail = new MailMessage
                {
                    From = new MailAddress(fromEmail, fromName),
                    Subject = dto.Subject,
                    Body = dto.HtmlBody,
                    IsBodyHtml = true
                };
                mail.To.Add(to);
                await client.SendMailAsync(mail);
                sentCount++;
            }
            catch (Exception ex)
            {
                errors.Add($"{to}: {ex.Message}");
            }
        }

        return Ok(new
        {
            sentViaSmtp = true,
            sentCount,
            recipientCount = recipients.Count,
            errors,
            message = $"Đã gửi thành công {sentCount}/{recipients.Count} email marketing qua SMTP."
        });
    }
}

