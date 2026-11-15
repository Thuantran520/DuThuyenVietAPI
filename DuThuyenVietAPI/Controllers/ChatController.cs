using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using DuThuyenVietAPI.Models;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
public class ChatController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public ChatController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    private static DateTime AsUtc(DateTime dt) => DateTime.SpecifyKind(dt, DateTimeKind.Utc);
    private static DateTime? AsUtc(DateTime? dt) => dt.HasValue ? DateTime.SpecifyKind(dt.Value, DateTimeKind.Utc) : null;

    private async Task<List<object>> FormatMessagesWithStaffAsync(
        IEnumerable<ChatMessage> sourceMessages,
        bool hasAssignedStaff,
        (string? StaffId, string StaffName, string StaffRole, string StaffAvatar) staffProfile)
    {
        var ordered = sourceMessages.OrderBy(m => m.SentAt).ToList();
        var staffSenderNames = ordered
            .Where(m => m.SenderType == "Staff" && !string.IsNullOrWhiteSpace(m.SenderName) && m.SenderName != "Hệ Thống" && m.SenderName != "Tư Vấn Viên")
            .Select(m => m.SenderName!.Trim())
            .Distinct()
            .ToList();

        var staffUsersByName = new Dictionary<string, (string Role, string Avatar)>(StringComparer.OrdinalIgnoreCase);
        if (staffSenderNames.Any())
        {
            var matchedUsers = await _context.Users.AsNoTracking()
                .Where(u => (u.FullName != null && staffSenderNames.Contains(u.FullName))
                         || (u.UserName != null && staffSenderNames.Contains(u.UserName)))
                .Select(u => new { u.Id, u.FullName, u.UserName, u.AvatarUrl })
                .ToListAsync();

            var matchedIds = matchedUsers.Select(u => u.Id).ToList();
            var userRolesList = await (from ur in _context.UserRoles.AsNoTracking()
                                       join r in _context.Roles.AsNoTracking() on ur.RoleId equals r.Id
                                       where matchedIds.Contains(ur.UserId)
                                       select new { ur.UserId, r.Name }).ToListAsync();

            foreach (var u in matchedUsers)
            {
                var roles = userRolesList.Where(x => x.UserId == u.Id).Select(x => x.Name);
                var info = (MapRoleTitle(roles), !string.IsNullOrWhiteSpace(u.AvatarUrl) ? u.AvatarUrl! : "/images/icons/staff.png");
                if (!string.IsNullOrWhiteSpace(u.FullName)) staffUsersByName[u.FullName.Trim()] = info;
                if (!string.IsNullOrWhiteSpace(u.UserName) && !staffUsersByName.ContainsKey(u.UserName.Trim()))
                    staffUsersByName[u.UserName.Trim()] = info;
            }
        }

        return ordered.Select(m =>
        {
            string? senderAvatar = null;
            string? senderRole = null;
            if (m.SenderType == "Staff" && !string.IsNullOrWhiteSpace(m.SenderName))
            {
                if (staffUsersByName.TryGetValue(m.SenderName.Trim(), out var info))
                {
                    senderAvatar = info.Avatar;
                    senderRole = info.Role;
                }
                else if (hasAssignedStaff && string.Equals(m.SenderName.Trim(), staffProfile.StaffName, StringComparison.OrdinalIgnoreCase))
                {
                    senderAvatar = staffProfile.StaffAvatar;
                    senderRole = staffProfile.StaffRole;
                }
                else
                {
                    senderAvatar = "/images/icons/staff.png";
                    senderRole = "Chuyên viên hỗ trợ";
                }
            }

            return (object)new
            {
                m.MessageId,
                m.ConversationId,
                m.SenderType,
                m.SenderName,
                m.MessageText,
                sentAt = AsUtc(m.SentAt),
                m.IsRead,
                senderAvatar,
                senderRole
            };
        }).ToList();
    }

    private static string MapRoleTitle(IEnumerable<string?> roles)
    {
        var roleSet = new HashSet<string>(
            roles.Where(r => !string.IsNullOrWhiteSpace(r))!,
            StringComparer.OrdinalIgnoreCase);

        if (roleSet.Contains("Admin")) return "Quản trị viên";
        if (roleSet.Contains("Manager")) return "Quản lý tư vấn";
        if (roleSet.Contains("Staff")) return "Chuyên viên tư vấn";
        return "Chuyên viên hỗ trợ";
    }

    private async Task<(string? StaffId, string StaffName, string StaffRole, string StaffAvatar)> GetStaffProfileAsync(string? staffId, string? fallbackName)
    {
        ApplicationUser? staffUser = null;
        if (!string.IsNullOrWhiteSpace(staffId))
        {
            staffUser = await _context.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == staffId);
        }
        else if (!string.IsNullOrWhiteSpace(fallbackName))
        {
            var trimmed = fallbackName.Trim();
            staffUser = await _context.Users.AsNoTracking()
                .FirstOrDefaultAsync(u => u.FullName == trimmed || u.UserName == trimmed);
        }

        if (staffUser == null)
        {
            return (null, fallbackName?.Trim() ?? string.Empty, "Chuyên viên hỗ trợ", "/images/icons/staff.png");
        }

        var roleNames = await (from ur in _context.UserRoles.AsNoTracking()
                               join r in _context.Roles.AsNoTracking() on ur.RoleId equals r.Id
                               where ur.UserId == staffUser.Id
                               select r.Name).ToListAsync();

        var displayName = !string.IsNullOrWhiteSpace(staffUser.FullName)
            ? staffUser.FullName
            : (!string.IsNullOrWhiteSpace(staffUser.UserName) ? staffUser.UserName : (fallbackName ?? "Chuyên viên hỗ trợ"));
        var avatarUrl = !string.IsNullOrWhiteSpace(staffUser.AvatarUrl)
            ? staffUser.AvatarUrl
            : "/images/icons/staff.png";

        return (staffUser.Id, displayName, MapRoleTitle(roleNames), avatarUrl);
    }

    /// <summary>
    /// Kiểm tra và tự động giải quyết các phiên chat mà nhân viên đã trả lời nhưng khách không phản hồi sau 5 phút
    /// </summary>
    private async Task CheckAutoResolveInactivityAsync()
    {
        try
        {
            var fiveMinutesAgo = DateTime.UtcNow.AddMinutes(-5);
            var inactiveChats = await _context.ChatConversations
                .Where(c => c.Status == "StaffReplied" && c.LastStaffReplyAt.HasValue && c.LastStaffReplyAt.Value <= fiveMinutesAgo)
                .ToListAsync();

            if (inactiveChats.Any())
            {
                foreach (var chat in inactiveChats)
                {
                    chat.Status = "Resolved";
                    chat.ResolvedAt = DateTime.UtcNow;
                    chat.ResolvedBy = "Tự động (5 phút)";

                    var autoMsg = new ChatMessage
                    {
                        ConversationId = chat.ConversationId,
                        SenderType = "Staff",
                        SenderName = "Hệ Thống",
                        MessageText = "Phiên trò chuyện đã được tự động gắn cờ Đã giải quyết sau 5 phút không có phản hồi mới. Quý khách vui lòng gửi đánh giá chất lượng phục vụ hoặc gửi tin nhắn mới để tiếp tục.",
                        SentAt = DateTime.UtcNow,
                        IsRead = true
                    };
                    _context.ChatMessages.Add(autoMsg);
                }
                await _context.SaveChangesAsync();
            }
        }
        catch { }
    }

    public class StartChatDTO
    {
        public string SessionId { get; set; } = null!;
        public string? CustomerName { get; set; }
        public string? CustomerEmail { get; set; }
    }

    /// <summary>
    /// Khởi tạo hoặc lấy lại phiên chat của khách theo SessionId
    /// </summary>
    [HttpPost("StartOrGet")]
    public async Task<IActionResult> StartOrGetConversation([FromBody] StartChatDTO dto)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(dto.SessionId))
            {
                return BadRequest(new { message = "SessionId là bắt buộc." });
            }

            await CheckAutoResolveInactivityAsync();

            var conversation = await _context.ChatConversations
                .Include(c => c.Messages.OrderBy(m => m.SentAt))
                .FirstOrDefaultAsync(c => c.SessionId == dto.SessionId && c.Status != "Resolved");

            // Nếu không có phiên đang mở hoặc phiên cũ đã giải quyết thì tạo mới
            if (conversation == null)
            {
                var currentUserId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (string.IsNullOrEmpty(currentUserId) && !string.IsNullOrWhiteSpace(dto.CustomerEmail))
                {
                    var normalizedEmail = dto.CustomerEmail.Trim().ToUpper();
                    currentUserId = await _context.Users
                        .Where(u => u.NormalizedEmail == normalizedEmail)
                        .Select(u => u.Id)
                        .FirstOrDefaultAsync();
                }

                conversation = new ChatConversation
                {
                    SessionId = dto.SessionId,
                    UserId = currentUserId,
                    CustomerName = string.IsNullOrWhiteSpace(dto.CustomerName) ? "Khách hàng" : dto.CustomerName.Trim(),
                    CustomerEmail = dto.CustomerEmail?.Trim(),
                    Status = "Open",
                    CreatedAt = DateTime.UtcNow,
                    LastMessageAt = DateTime.UtcNow,
                    LastMessageSnippet = "Phiên hỗ trợ đã bắt đầu.",
                    UnreadStaffCount = 0,
                    UnreadCustomerCount = 0
                };
                _context.ChatConversations.Add(conversation);
                await _context.SaveChangesAsync();

                // Tin nhắn chào mừng tự động từ hệ thống
                var welcomeMsg = new ChatMessage
                {
                    ConversationId = conversation.ConversationId,
                    SenderType = "Staff",
                    SenderName = "Tư Vấn Viên",
                    MessageText = "Xin chào Quý khách! Du Thuyền Việt rất hân hạnh được hỗ trợ. Chuyên viên tư vấn đang kết nối để giải đáp cho Quý khách.",
                    SentAt = DateTime.UtcNow,
                    IsRead = false
                };
                _context.ChatMessages.Add(welcomeMsg);
                await _context.SaveChangesAsync();

                conversation = await _context.ChatConversations
                    .Include(c => c.Messages)
                    .FirstOrDefaultAsync(c => c.ConversationId == conversation.ConversationId);
            }
            else
            {
                bool needsSave = false;
                if (!string.IsNullOrWhiteSpace(dto.CustomerName) && dto.CustomerName.Trim() != "Khách hàng")
                {
                    var nextName = dto.CustomerName.Trim();
                    if (conversation.CustomerName != nextName)
                    {
                        conversation.CustomerName = nextName;
                        needsSave = true;
                    }
                }
                if (!string.IsNullOrWhiteSpace(dto.CustomerEmail))
                {
                    var nextEmail = dto.CustomerEmail.Trim();
                    if (conversation.CustomerEmail != nextEmail)
                    {
                        conversation.CustomerEmail = nextEmail;
                        needsSave = true;
                    }
                }
                if (string.IsNullOrEmpty(conversation.UserId))
                {
                    var currentUserId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                    if (string.IsNullOrEmpty(currentUserId) && !string.IsNullOrWhiteSpace(conversation.CustomerEmail))
                    {
                        var normalizedEmail = conversation.CustomerEmail.Trim().ToUpper();
                        currentUserId = await _context.Users
                            .Where(u => u.NormalizedEmail == normalizedEmail)
                            .Select(u => u.Id)
                            .FirstOrDefaultAsync();
                    }
                    if (!string.IsNullOrEmpty(currentUserId))
                    {
                        conversation.UserId = currentUserId;
                        needsSave = true;
                    }
                }
                if (needsSave)
                {
                    await _context.SaveChangesAsync();
                }
            }

            var hasAssignedStaff = !string.IsNullOrWhiteSpace(conversation!.AssignedStaffId)
                || !string.IsNullOrWhiteSpace(conversation.AssignedStaffName);
            var staffProfile = hasAssignedStaff
                ? await GetStaffProfileAsync(conversation.AssignedStaffId, conversation.AssignedStaffName)
                : (StaffId: (string?)null, StaffName: string.Empty, StaffRole: "Chuyên viên hỗ trợ", StaffAvatar: "/images/icons/staff.png");
            var formattedMessages = await FormatMessagesWithStaffAsync(conversation.Messages, hasAssignedStaff, staffProfile);

            return Ok(new
            {
                conversationId = conversation.ConversationId,
                status = conversation.Status,
                customerName = conversation.CustomerName,
                customerEmail = conversation.CustomerEmail,
                assignedStaffId = staffProfile.StaffId ?? conversation.AssignedStaffId,
                assignedStaffName = hasAssignedStaff
                    ? (!string.IsNullOrWhiteSpace(staffProfile.StaffName) ? staffProfile.StaffName : conversation.AssignedStaffName)
                    : null,
                assignedStaffRole = staffProfile.StaffRole,
                assignedStaffAvatar = staffProfile.StaffAvatar,
                rating = conversation.Rating,
                ratingComment = conversation.RatingComment,
                resolvedBy = conversation.ResolvedBy,
                resolvedAt = AsUtc(conversation.ResolvedAt),
                messages = formattedMessages
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    /// <summary>
    /// Lấy danh sách tin nhắn theo ConversationId
    /// </summary>
    [HttpGet("Messages/{conversationId}")]
    public async Task<IActionResult> GetMessages(int conversationId)
    {
        try
        {
            await CheckAutoResolveInactivityAsync();

            var conversation = await _context.ChatConversations.FindAsync(conversationId);
            if (conversation == null) return NotFound(new { message = "Không tìm thấy cuộc trò chuyện." });

            var messages = await _context.ChatMessages
                .AsNoTracking()
                .Where(m => m.ConversationId == conversationId)
                .OrderBy(m => m.SentAt)
                .ToListAsync();

            var hasAssignedStaff = !string.IsNullOrWhiteSpace(conversation.AssignedStaffId)
                || !string.IsNullOrWhiteSpace(conversation.AssignedStaffName);
            var staffProfile = hasAssignedStaff
                ? await GetStaffProfileAsync(conversation.AssignedStaffId, conversation.AssignedStaffName)
                : (StaffId: (string?)null, StaffName: string.Empty, StaffRole: "Chuyên viên hỗ trợ", StaffAvatar: "/images/icons/staff.png");
            var formattedMessages = await FormatMessagesWithStaffAsync(messages, hasAssignedStaff, staffProfile);

            return Ok(new
            {
                conversationId = conversation.ConversationId,
                status = conversation.Status,
                customerName = conversation.CustomerName,
                customerEmail = conversation.CustomerEmail,
                assignedStaffId = staffProfile.StaffId ?? conversation.AssignedStaffId,
                assignedStaffName = hasAssignedStaff
                    ? (!string.IsNullOrWhiteSpace(staffProfile.StaffName) ? staffProfile.StaffName : conversation.AssignedStaffName)
                    : null,
                assignedStaffRole = staffProfile.StaffRole,
                assignedStaffAvatar = staffProfile.StaffAvatar,
                lastStaffReplyAt = AsUtc(conversation.LastStaffReplyAt),
                rating = conversation.Rating,
                ratingComment = conversation.RatingComment,
                ratedAt = AsUtc(conversation.RatedAt),
                resolvedAt = AsUtc(conversation.ResolvedAt),
                resolvedBy = conversation.ResolvedBy,
                messages = formattedMessages
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    public class SendMessageDTO
    {
        public int ConversationId { get; set; }
        public string SenderType { get; set; } = "Customer"; // Customer hoặc Staff
        public string? SenderName { get; set; }
        public string MessageText { get; set; } = null!;
    }

    /// <summary>
    /// Gửi tin nhắn mới (Khách hoặc Nhân viên)
    /// </summary>
    [HttpPost("SendMessage")]
    public async Task<IActionResult> SendMessage([FromBody] SendMessageDTO dto)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(dto.MessageText))
            {
                return BadRequest(new { message = "Nội dung tin nhắn không được để trống." });
            }

            var conversation = await _context.ChatConversations.FindAsync(dto.ConversationId);
            if (conversation == null) return NotFound(new { message = "Không tìm thấy cuộc hội thoại." });

            var now = DateTime.UtcNow;
            var trimmedText = dto.MessageText.Trim();
            bool isTawkAgent = dto.SenderType == "TawkAgent";
            string senderType = (dto.SenderType == "Staff" || isTawkAgent) ? "Staff" : "Customer";

            // Xử lý tên người gửi: nếu nhân viên chat thì gắn hồ sơ thực của nhân viên phụ trách
            string senderName;
            string staffRole = "Chuyên viên hỗ trợ";
            string staffAvatar = "/images/icons/staff.png";
            if (isTawkAgent)
            {
                var duplicateMsg = await _context.ChatMessages.AsNoTracking()
                    .FirstOrDefaultAsync(m => m.ConversationId == conversation.ConversationId
                        && m.SenderType == "Staff"
                        && m.MessageText == trimmedText
                        && m.SentAt >= now.AddSeconds(-5));
                if (duplicateMsg != null)
                {
                    return Ok(new
                    {
                        messageId = duplicateMsg.MessageId,
                        conversationId = conversation.ConversationId,
                        status = conversation.Status,
                        senderName = duplicateMsg.SenderName,
                        assignedStaffId = conversation.AssignedStaffId,
                        assignedStaffName = conversation.AssignedStaffName,
                        assignedStaffRole = "Chuyên viên tư vấn",
                        assignedStaffAvatar = "/images/icons/staff.png",
                        sentAt = AsUtc(duplicateMsg.SentAt)
                    });
                }

                senderName = !string.IsNullOrWhiteSpace(dto.SenderName)
                    ? dto.SenderName.Trim()
                    : "Chuyên viên tư vấn";
                staffRole = "Chuyên viên tư vấn";

                conversation.AssignedStaffName = senderName;
                conversation.Status = "StaffReplied";
                conversation.LastStaffReplyAt = now;
                conversation.ResolvedAt = null;
                conversation.ResolvedBy = null;
                conversation.UnreadCustomerCount++;
                conversation.UnreadStaffCount = 0;
            }
            else if (senderType == "Staff")
            {
                if (User.Identity?.IsAuthenticated != true)
                {
                    return Unauthorized(new { message = "Phiên đăng nhập nhân viên đã hết hạn. Vui lòng đăng nhập lại." });
                }
                if (!User.IsInRole("Admin") && !User.IsInRole("Manager") && !User.IsInRole("Staff"))
                {
                    return StatusCode(403, new { message = "Bạn không có quyền gửi tin nhắn với tư cách nhân viên." });
                }

                var staffClaim = User.Identity?.Name;
                var staffId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var staffEmail = User.FindFirst(ClaimTypes.Email)?.Value;

                ApplicationUser? staffUser = null;
                if (!string.IsNullOrWhiteSpace(staffId))
                {
                    staffUser = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == staffId);
                }
                if (staffUser == null && !string.IsNullOrWhiteSpace(staffEmail))
                {
                    var normalizedEmail = staffEmail.Trim().ToUpper();
                    staffUser = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.NormalizedEmail == normalizedEmail);
                }

                if (staffUser != null)
                {
                    var profile = await GetStaffProfileAsync(staffUser.Id, staffUser.FullName ?? staffClaim);
                    senderName = profile.StaffName;
                    staffRole = profile.StaffRole;
                    staffAvatar = profile.StaffAvatar;
                    conversation.AssignedStaffId = staffUser.Id;
                }
                else
                {
                    senderName = !string.IsNullOrWhiteSpace(dto.SenderName)
                        ? dto.SenderName.Trim()
                        : (!string.IsNullOrWhiteSpace(staffClaim) ? staffClaim : (conversation.AssignedStaffName ?? "Chuyên viên Du Thuyền Việt"));
                    if (!string.IsNullOrWhiteSpace(staffId))
                    {
                        conversation.AssignedStaffId = staffId;
                    }
                }

                // Gán chuyên viên phụ trách tư vấn khách hàng này
                conversation.AssignedStaffName = senderName;
                conversation.Status = "StaffReplied";
                conversation.LastStaffReplyAt = now;
                conversation.ResolvedAt = null;
                conversation.ResolvedBy = null;
                conversation.UnreadCustomerCount++;
                conversation.UnreadStaffCount = 0;
            }
            else
            {
                senderName = conversation.CustomerName;
                // Nếu khách nhắn tin sau khi cuộc trò chuyện đã Resolved thì tự động mở lại
                if (conversation.Status == "Resolved" || conversation.Status == "StaffReplied")
                {
                    conversation.Status = "Open";
                    conversation.ResolvedAt = null;
                    conversation.ResolvedBy = null;
                }
                conversation.UnreadStaffCount++;
                conversation.UnreadCustomerCount = 0;
            }

            var message = new ChatMessage
            {
                ConversationId = conversation.ConversationId,
                SenderType = senderType,
                SenderName = senderName,
                MessageText = trimmedText,
                SentAt = now,
                IsRead = false
            };

            _context.ChatMessages.Add(message);

            // Cập nhật trạng thái cuộc hội thoại
            conversation.LastMessageAt = now;
            conversation.LastMessageSnippet = trimmedText.Length > 100
                ? trimmedText.Substring(0, 97) + "..."
                : trimmedText;

            await _context.SaveChangesAsync();

            return Ok(new
            {
                messageId = message.MessageId,
                conversationId = conversation.ConversationId,
                status = conversation.Status,
                senderName,
                assignedStaffId = conversation.AssignedStaffId,
                assignedStaffName = conversation.AssignedStaffName,
                assignedStaffRole = staffRole,
                assignedStaffAvatar = staffAvatar,
                sentAt = AsUtc(message.SentAt)
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    public class RateChatDTO
    {
        public int ConversationId { get; set; }
        public int Rating { get; set; } // 1 - 5 stars
        public string? Comment { get; set; }
    }

    /// <summary>
    /// Đánh giá chất lượng phục vụ sau khi tư vấn (Khách hàng)
    /// </summary>
    [HttpPost("Rate")]
    public async Task<IActionResult> RateConversation([FromBody] RateChatDTO dto)
    {
        try
        {
            if (dto.Rating < 1 || dto.Rating > 5)
            {
                return BadRequest(new { message = "Số sao đánh giá phải từ 1 đến 5." });
            }

            var conversation = await _context.ChatConversations.FindAsync(dto.ConversationId);
            if (conversation == null) return NotFound(new { message = "Không tìm thấy cuộc trò chuyện." });

            conversation.Rating = dto.Rating;
            conversation.RatingComment = dto.Comment?.Trim();
            conversation.RatedAt = DateTime.UtcNow;

            var staffName = conversation.AssignedStaffName ?? "Chuyên viên";
            var ratingMsg = new ChatMessage
            {
                ConversationId = conversation.ConversationId,
                SenderType = "Staff",
                SenderName = "Hệ Thống",
                MessageText = $"Khách hàng đã đánh giá dịch vụ {dto.Rating}/5 sao: \"{dto.Comment ?? "Rất hài lòng"}\". Cảm ơn Quý khách đã tin chọn Du Thuyền Việt!",
                SentAt = DateTime.UtcNow,
                IsRead = true
            };
            _context.ChatMessages.Add(ratingMsg);

            await _context.SaveChangesAsync();
            return Ok(new { message = "Đã gửi đánh giá thành công!", rating = dto.Rating });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    /// <summary>
    /// Đánh dấu đã đọc các tin nhắn
    /// </summary>
    [HttpPost("MarkAsRead/{conversationId}")]
    public async Task<IActionResult> MarkAsRead(int conversationId, [FromQuery] string viewerType = "Customer")
    {
        try
        {
            var conversation = await _context.ChatConversations.FindAsync(conversationId);
            if (conversation == null) return NotFound();

            if (viewerType == "Staff")
            {
                conversation.UnreadStaffCount = 0;
            }
            else
            {
                conversation.UnreadCustomerCount = 0;
            }

            var unreadMessages = await _context.ChatMessages
                .Where(m => m.ConversationId == conversationId && !m.IsRead && m.SenderType != viewerType)
                .ToListAsync();

            foreach (var msg in unreadMessages)
            {
                msg.IsRead = true;
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    /// <summary>
    /// Danh sách toàn bộ cuộc trò chuyện cho Quản trị viên & Nhân viên
    /// </summary>
    [HttpGet("Admin/Conversations")]
    [Authorize(Roles = "Admin,Manager,Staff")]
    public async Task<IActionResult> GetAdminConversations([FromQuery] string? status = null)
    {
        try
        {
            await CheckAutoResolveInactivityAsync();

            var query = _context.ChatConversations.AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(status) && status.ToLower() != "all")
            {
                query = query.Where(c => c.Status.ToLower() == status.ToLower());
            }

            var list = await query
                .OrderByDescending(c => c.LastMessageAt)
                .Select(c => new
                {
                    c.ConversationId,
                    c.SessionId,
                    c.CustomerName,
                    c.CustomerEmail,
                    c.Status,
                    c.AssignedStaffId,
                    c.AssignedStaffName,
                    c.Rating,
                    c.RatingComment,
                    c.RatedAt,
                    c.ResolvedAt,
                    c.ResolvedBy,
                    c.CreatedAt,
                    c.LastMessageAt,
                    c.LastStaffReplyAt,
                    c.LastMessageSnippet,
                    c.UnreadStaffCount,
                    // Tính số giây còn lại trước khi tự động giải quyết (5 phút = 300 giây)
                    autoResolveRemainingSeconds = (c.Status == "StaffReplied" && c.LastStaffReplyAt.HasValue)
                        ? Math.Max(0, 300 - (int)(DateTime.UtcNow - c.LastStaffReplyAt.Value).TotalSeconds)
                        : (int?)null
                })
                .ToListAsync();

            var staffIds = list
                .Where(c => !string.IsNullOrWhiteSpace(c.AssignedStaffId))
                .Select(c => c.AssignedStaffId!)
                .Distinct()
                .ToList();

            var staffProfiles = new Dictionary<string, (string Name, string Role, string Avatar)>();
            if (staffIds.Any())
            {
                var staffUsers = await _context.Users.AsNoTracking()
                    .Where(u => staffIds.Contains(u.Id))
                    .Select(u => new { u.Id, u.FullName, u.UserName, u.AvatarUrl })
                    .ToListAsync();

                var roleRows = await (from ur in _context.UserRoles.AsNoTracking()
                                      join r in _context.Roles.AsNoTracking() on ur.RoleId equals r.Id
                                      where staffIds.Contains(ur.UserId)
                                      select new { ur.UserId, r.Name }).ToListAsync();

                foreach (var u in staffUsers)
                {
                    var roleNames = roleRows.Where(x => x.UserId == u.Id).Select(x => x.Name);
                    var displayName = !string.IsNullOrWhiteSpace(u.FullName)
                        ? u.FullName!
                        : (!string.IsNullOrWhiteSpace(u.UserName) ? u.UserName! : "Chuyên viên hỗ trợ");
                    var avatarUrl = !string.IsNullOrWhiteSpace(u.AvatarUrl)
                        ? u.AvatarUrl!
                        : "/images/icons/staff.png";
                    staffProfiles[u.Id] = (displayName, MapRoleTitle(roleNames), avatarUrl);
                }
            }

            var enriched = list.Select(c =>
            {
                (string Name, string Role, string Avatar) sp = (string.Empty, "Chuyên viên hỗ trợ", "/images/icons/staff.png");
                var hasStaff = !string.IsNullOrWhiteSpace(c.AssignedStaffId) && staffProfiles.TryGetValue(c.AssignedStaffId!, out sp);
                return new
                {
                    c.ConversationId,
                    c.SessionId,
                    c.CustomerName,
                    c.CustomerEmail,
                    c.Status,
                    c.AssignedStaffId,
                    assignedStaffName = hasStaff ? sp.Name : c.AssignedStaffName,
                    assignedStaffRole = hasStaff ? sp.Role : "Chuyên viên hỗ trợ",
                    assignedStaffAvatar = hasStaff ? sp.Avatar : "/images/icons/staff.png",
                    c.Rating,
                    c.RatingComment,
                    ratedAt = AsUtc(c.RatedAt),
                    resolvedAt = AsUtc(c.ResolvedAt),
                    c.ResolvedBy,
                    createdAt = AsUtc(c.CreatedAt),
                    lastMessageAt = AsUtc(c.LastMessageAt),
                    lastStaffReplyAt = AsUtc(c.LastStaffReplyAt),
                    c.LastMessageSnippet,
                    c.UnreadStaffCount,
                    c.autoResolveRemainingSeconds
                };
            });

            return Ok(enriched);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    /// <summary>
    /// Nút đánh dấu giải quyết thành công cuộc trò chuyện (Staff/Admin)
    /// </summary>
    [HttpPut("Admin/Resolve/{conversationId}")]
    [Authorize(Roles = "Admin,Manager,Staff")]
    public async Task<IActionResult> ResolveConversation(int conversationId)
    {
        try
        {
            var conversation = await _context.ChatConversations.FindAsync(conversationId);
            if (conversation == null) return NotFound(new { message = "Không tìm thấy cuộc trò chuyện." });

            var staffId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var staffProfile = await GetStaffProfileAsync(staffId, User.Identity?.Name ?? conversation.AssignedStaffName);
            var resolver = !string.IsNullOrWhiteSpace(staffProfile.StaffName)
                ? staffProfile.StaffName
                : (User.Identity?.Name ?? conversation.AssignedStaffName ?? "Chuyên viên hỗ trợ");
            conversation.Status = "Resolved";
            conversation.ResolvedAt = DateTime.UtcNow;
            conversation.ResolvedBy = resolver;
            conversation.UnreadStaffCount = 0;

            // Thêm một tin nhắn thông báo giải quyết thành công
            var systemMsg = new ChatMessage
            {
                ConversationId = conversation.ConversationId,
                SenderType = "Staff",
                SenderName = "Hệ Thống",
                MessageText = $"Phiên tư vấn đã được giải quyết thành công bởi {staffProfile.StaffRole} {resolver}. Quý khách vui lòng dành chút thời gian đánh giá chất lượng phục vụ bên dưới!",
                SentAt = DateTime.UtcNow,
                IsRead = true
            };
            _context.ChatMessages.Add(systemMsg);

            await _context.SaveChangesAsync();

            return Ok(new
            {
                message = "Đã đánh dấu cuộc trò chuyện là Giải quyết thành công.",
                status = "Resolved",
                resolvedBy = resolver
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }
}
