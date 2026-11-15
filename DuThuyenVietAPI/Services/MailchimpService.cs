using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using DuThuyenVietAPI.Models;

namespace DuThuyenVietAPI.Services;

public class MailchimpService
{
    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public MailchimpService(HttpClient httpClient, IConfiguration configuration)
    {
        _httpClient = httpClient;
        _configuration = configuration;
    }

    private string ApiKey => (_configuration["Mailchimp:ApiKey"] ?? string.Empty).Trim();
    private string AudienceId => (_configuration["Mailchimp:AudienceId"] ?? string.Empty).Trim();
    private string FromEmail => (_configuration["Mailchimp:FromEmail"] ?? _configuration["Smtp:FromEmail"] ?? "marketing@duthuyenviet.vn").Trim();
    private string FromName => (_configuration["Mailchimp:FromName"] ?? _configuration["Smtp:FromName"] ?? "Du Thuyền Việt").Trim();
    private string ReplyTo => (_configuration["Mailchimp:ReplyTo"] ?? FromEmail).Trim();

    public string ServerPrefix
    {
        get
        {
            var configured = (_configuration["Mailchimp:ServerPrefix"] ?? string.Empty).Trim();
            if (!string.IsNullOrWhiteSpace(configured) && !configured.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase))
                return configured;

            var dashIdx = ApiKey.LastIndexOf('-');
            if (dashIdx > 0 && dashIdx < ApiKey.Length - 1)
                return ApiKey[(dashIdx + 1)..].Trim();

            return string.Empty;
        }
    }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(ApiKey) &&
        !ApiKey.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) &&
        !string.IsNullOrWhiteSpace(AudienceId) &&
        !AudienceId.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase) &&
        !string.IsNullOrWhiteSpace(ServerPrefix);

    public string MaskedAudienceId =>
        string.IsNullOrEmpty(AudienceId) || AudienceId.Length <= 4
            ? AudienceId
            : new string('*', AudienceId.Length - 4) + AudienceId[^4..];

    private string BaseUrl => $"https://{ServerPrefix}.api.mailchimp.com/3.0";

    private HttpRequestMessage CreateRequest(HttpMethod method, string relativePath, object? payload = null)
    {
        var req = new HttpRequestMessage(method, $"{BaseUrl}/{relativePath.TrimStart('/')}");
        var authBytes = Encoding.ASCII.GetBytes($"anystring:{ApiKey}");
        req.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(authBytes));
        if (payload != null)
        {
            var json = JsonSerializer.Serialize(payload, JsonOptions);
            req.Content = new StringContent(json, Encoding.UTF8, "application/json");
        }
        return req;
    }

    private static string ComputeSubscriberHash(string email)
    {
        var normalized = email.Trim().ToLowerInvariant();
        var bytes = MD5.HashData(Encoding.UTF8.GetBytes(normalized));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public async Task<(bool Success, string? Error)> UpsertMemberAsync(string email, string? fullName = null, string status = "subscribed")
    {
        if (!IsConfigured)
            return (false, "Chưa cấu hình Mailchimp ApiKey / AudienceId.");

        var normalizedEmail = email.Trim().ToLowerInvariant();
        var hash = ComputeSubscriberHash(normalizedEmail);

        string? firstName = null;
        string? lastName = null;
        if (!string.IsNullOrWhiteSpace(fullName))
        {
            var parts = fullName.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 1)
            {
                firstName = parts[0];
            }
            else if (parts.Length > 1)
            {
                firstName = parts[0];
                lastName = string.Join(" ", parts.Skip(1));
            }
        }
        else
        {
            firstName = "Quý khách";
        }

        var body = new Dictionary<string, object?>
        {
            ["email_address"] = normalizedEmail,
            ["status_if_new"] = status,
            ["status"] = status,
            ["merge_fields"] = new Dictionary<string, string?>
            {
                ["FNAME"] = !string.IsNullOrWhiteSpace(firstName) ? firstName : "Quý khách",
                ["LNAME"] = lastName ?? string.Empty
            }
        };

        using var req = CreateRequest(HttpMethod.Put, $"lists/{AudienceId}/members/{hash}", body);
        using var res = await _httpClient.SendAsync(req);
        if (res.IsSuccessStatusCode)
            return (true, null);

        var errText = await res.Content.ReadAsStringAsync();
        return (false, ExtractMailchimpError(errText, res.StatusCode.ToString()));
    }

    public async Task<(bool Success, string? Error)> DeleteMemberAsync(string email)
    {
        if (!IsConfigured)
            return (false, "Chưa cấu hình Mailchimp ApiKey / AudienceId.");

        var normalizedEmail = email.Trim().ToLowerInvariant();
        var hash = ComputeSubscriberHash(normalizedEmail);

        using var req = CreateRequest(HttpMethod.Delete, $"lists/{AudienceId}/members/{hash}");
        using var res = await _httpClient.SendAsync(req);
        if (res.IsSuccessStatusCode || res.StatusCode == System.Net.HttpStatusCode.NotFound)
            return (true, null);

        var errText = await res.Content.ReadAsStringAsync();
        return (false, ExtractMailchimpError(errText, res.StatusCode.ToString()));
    }

    public async Task<Dictionary<string, string>> FetchRemoteMemberStatusesAsync()
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (!IsConfigured) return result;

        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            using var req = CreateRequest(HttpMethod.Get, $"lists/{AudienceId}/members?count=1000&fields=members.email_address,members.status,members.merge_fields");
            using var res = await _httpClient.SendAsync(req, cts.Token);
            if (!res.IsSuccessStatusCode) return result;

            var json = await res.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("members", out var membersEl) || membersEl.ValueKind != JsonValueKind.Array)
                return result;

            foreach (var m in membersEl.EnumerateArray())
            {
                var email = m.TryGetProperty("email_address", out var eProp) ? eProp.GetString() : null;
                var status = m.TryGetProperty("status", out var sProp) ? sProp.GetString() : null;
                if (!string.IsNullOrWhiteSpace(email) && !string.IsNullOrWhiteSpace(status))
                {
                    result[email.Trim().ToLowerInvariant()] = status.Trim().ToLowerInvariant();
                }
            }
        }
        catch
        {
            // Giữ an toàn: nếu Mailchimp timeout/lỗi mạng, không làm gián đoạn luồng đọc DB
        }

        return result;
    }

    public async Task<(int SyncedCount, int FailedCount, List<string> Errors)> SyncSubscribersAsync(IEnumerable<NewsletterSubscriber> subscribers)
    {
        int synced = 0;
        int failed = 0;
        var errors = new List<string>();
        var remoteStatuses = await FetchRemoteMemberStatusesAsync();

        foreach (var sub in subscribers)
        {
            var emailKey = (sub.Email ?? string.Empty).Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(emailKey)) continue;
            if (remoteStatuses.TryGetValue(emailKey, out var remoteStatus)
                && (remoteStatus == "unsubscribed" || remoteStatus == "cleaned" || remoteStatus == "archived"))
            {
                // Tôn trọng trạng thái hủy nhận tin từ Mailchimp: cập nhật về DB nội bộ, không ghi đè thành subscribed
                sub.IsActive = false;
                synced++;
                continue;
            }

            var status = sub.IsActive ? "subscribed" : "unsubscribed";
            var (ok, err) = await UpsertMemberAsync(emailKey, sub.FullName, status);
            if (ok) synced++;
            else
            {
                failed++;
                errors.Add($"{sub.Email}: {err}");
            }
        }

        return (synced, failed, errors);
    }

    public record CampaignResult(bool Success, string? CampaignId, bool IsTest, int SyncedCount, string Message);

    public async Task<CampaignResult> SendCampaignAsync(string subject, string htmlBody, string? testEmail, IEnumerable<NewsletterSubscriber>? activeSubscribers = null, string? testRecipientName = null)
    {
        if (!IsConfigured)
            return new CampaignResult(false, null, !string.IsNullOrWhiteSpace(testEmail), 0, "Chưa cấu hình Mailchimp ApiKey / AudienceId.");

        int syncedCount = 0;
        if (string.IsNullOrWhiteSpace(testEmail) && activeSubscribers != null)
        {
            var syncRes = await SyncSubscribersAsync(activeSubscribers);
            syncedCount = syncRes.SyncedCount;
        }

        var finalHtml = htmlBody;
        if (!string.IsNullOrWhiteSpace(testEmail))
        {
            var cleanEmail = testEmail.Trim();
            var fallbackName = !string.IsNullOrWhiteSpace(testRecipientName) ? testRecipientName.Trim() : "Quý khách";
            finalHtml = finalHtml
                .Replace("*|FNAME|*", fallbackName, StringComparison.OrdinalIgnoreCase)
                .Replace("*|EMAIL|*", cleanEmail, StringComparison.OrdinalIgnoreCase);
        }

        // 1. Create campaign
        var createPayload = new
        {
            type = "regular",
            recipients = new { list_id = AudienceId },
            settings = new
            {
                subject_line = subject.Trim(),
                title = $"DTV - {DateTime.Now:yyyyMMdd-HHmm} - {subject.Trim()}",
                from_name = FromName,
                reply_to = ReplyTo
            }
        };

        using var createReq = CreateRequest(HttpMethod.Post, "campaigns", createPayload);
        using var createRes = await _httpClient.SendAsync(createReq);
        var createJson = await createRes.Content.ReadAsStringAsync();
        if (!createRes.IsSuccessStatusCode)
            return new CampaignResult(false, null, !string.IsNullOrWhiteSpace(testEmail), syncedCount, "Lỗi tạo chiến dịch Mailchimp: " + ExtractMailchimpError(createJson, createRes.StatusCode.ToString()));

        using var doc = JsonDocument.Parse(createJson);
        var campaignId = doc.RootElement.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;
        if (string.IsNullOrWhiteSpace(campaignId))
            return new CampaignResult(false, null, !string.IsNullOrWhiteSpace(testEmail), syncedCount, "Mailchimp không trả về campaignId.");

        // 2. Set HTML content
        var contentPayload = new { html = finalHtml };
        using var contentReq = CreateRequest(HttpMethod.Put, $"campaigns/{campaignId}/content", contentPayload);
        using var contentRes = await _httpClient.SendAsync(contentReq);
        if (!contentRes.IsSuccessStatusCode)
        {
            var errContent = await contentRes.Content.ReadAsStringAsync();
            return new CampaignResult(false, campaignId, !string.IsNullOrWhiteSpace(testEmail), syncedCount, "Lỗi cập nhật nội dung Mailchimp: " + ExtractMailchimpError(errContent, contentRes.StatusCode.ToString()));
        }

        // 3. Send test or send to full audience
        if (!string.IsNullOrWhiteSpace(testEmail))
        {
            var testPayload = new
            {
                test_emails = new[] { testEmail.Trim() },
                send_type = "html"
            };
            using var testReq = CreateRequest(HttpMethod.Post, $"campaigns/{campaignId}/actions/test", testPayload);
            using var testRes = await _httpClient.SendAsync(testReq);
            if (!testRes.IsSuccessStatusCode)
            {
                var errTest = await testRes.Content.ReadAsStringAsync();
                return new CampaignResult(false, campaignId, true, syncedCount, "Lỗi gửi email thử Mailchimp: " + ExtractMailchimpError(errTest, testRes.StatusCode.ToString()));
            }

            return new CampaignResult(true, campaignId, true, 0, $"Đã gửi email thử nghiệm qua Mailchimp tới {testEmail.Trim()} (Campaign ID: {campaignId}).");
        }

        using var sendReq = CreateRequest(HttpMethod.Post, $"campaigns/{campaignId}/actions/send");
        using var sendRes = await _httpClient.SendAsync(sendReq);
        if (!sendRes.IsSuccessStatusCode)
        {
            var errSend = await sendRes.Content.ReadAsStringAsync();
            return new CampaignResult(false, campaignId, false, syncedCount, "Lỗi phát hành chiến dịch Mailchimp: " + ExtractMailchimpError(errSend, sendRes.StatusCode.ToString()));
        }

        return new CampaignResult(true, campaignId, false, syncedCount, $"Đã phát hành chiến dịch Email Marketing qua Mailchimp (Campaign ID: {campaignId}, đã đồng bộ {syncedCount} thành viên).");
    }

    private static string ExtractMailchimpError(string json, string fallback)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("detail", out var detail) && !string.IsNullOrWhiteSpace(detail.GetString()))
                return detail.GetString()!;
            if (doc.RootElement.TryGetProperty("title", out var title) && !string.IsNullOrWhiteSpace(title.GetString()))
                return title.GetString()!;
        }
        catch { }
        return fallback;
    }
}

