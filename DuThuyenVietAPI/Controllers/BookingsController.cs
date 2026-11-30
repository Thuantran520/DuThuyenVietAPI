using DuThuyenVietAPI.DTOs;
using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Security.Claims;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize] // Chỉ người dùng đăng nhập mới được đặt vé
public class BookingsController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public BookingsController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    [HttpPost]
    public async Task<IActionResult> CreateBooking([FromBody] CreateBookingDTO dto)
    {
        try
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;

            if (string.IsNullOrEmpty(userId))
                return Unauthorized(new { message = "Không tìm thấy thông tin người dùng." });

            // Kiểm tra Schedule và CabinType
            var schedule = await _context.Schedules.FindAsync(dto.ScheduleId);
            var cabin = await _context.CabinTypes.FindAsync(dto.CabinTypeId);

            bool isStatusValid = schedule != null && schedule.Status != null &&
                                 (schedule.Status.Equals("Open", StringComparison.OrdinalIgnoreCase) ||
                                  schedule.Status.Equals("Available", StringComparison.OrdinalIgnoreCase));

            if (schedule == null || !isStatusValid || cabin == null || cabin.CruiseId != schedule.CruiseId)
            {
                string reason = "";
                if (schedule == null) reason += " Không tìm thấy lịch trình.";
                else if (!isStatusValid) reason += $" Trạng thái lịch trình là '{schedule.Status}' (yêu cầu 'Open' hoặc 'Available').";
                if (cabin == null) reason += " Không tìm thấy loại phòng.";
                else if (schedule != null && cabin.CruiseId != schedule.CruiseId) reason += $" Phòng thuộc CruiseId={cabin.CruiseId} nhưng lịch trình thuộc CruiseId={schedule.CruiseId}.";

                return BadRequest(new { message = "Lịch trình hoặc loại phòng không hợp lệ." + reason });
            }

            // Kiểm tra tồn kho phòng (ScheduleCabinInventory) — chống bán vượt số phòng
            var inventory = await _context.ScheduleCabinInventories
                .FirstOrDefaultAsync(i => i.ScheduleId == dto.ScheduleId && i.CabinTypeId == dto.CabinTypeId);

            if (inventory != null)
            {
                if (inventory.AvailableRooms < dto.NumberOfRooms)
                    return BadRequest(new { message = $"Chỉ còn {inventory.AvailableRooms} phòng trống. Vui lòng điều chỉnh số lượng." });

                // Trừ số phòng còn lại
                inventory.AvailableRooms -= dto.NumberOfRooms;
            }

            // Tính tiền (ưu tiên PriceOverride từ tồn kho nếu có, nếu không dùng giá gốc)
            decimal unitPrice = inventory?.PriceOverride ?? cabin.BasePrice;
            decimal rawTotalPrice = unitPrice * dto.NumberOfRooms;
            decimal finalTotalPrice = rawTotalPrice;
            int? appliedPromotionId = dto.PromotionId;

            // Xử lý mã giảm giá (Promotion)
            if (!string.IsNullOrWhiteSpace(dto.PromotionCode))
            {
                var promotion = await _context.Promotions
                    .FirstOrDefaultAsync(p => p.Code.ToUpper() == dto.PromotionCode.ToUpper() && p.IsActive);

                if (promotion == null)
                {
                    return BadRequest(new { message = "Mã giảm giá không tồn tại hoặc đã bị khóa." });
                }

                var now = DateTime.Now;

                // 1. Kiểm tra thời điểm bấm đặt phòng
                if (now < promotion.StartDate)
                {
                    return BadRequest(new { message = $"Mã giảm giá chỉ bắt đầu có hiệu lực từ ngày {promotion.StartDate:MM/dd/yyyy}." });
                }

                if (promotion.EndDate.HasValue && now > promotion.EndDate.Value)
                {
                    return BadRequest(new { message = "Mã giảm giá này đã hết hạn sử dụng." });
                }

                // Kiểm tra giới hạn số lượt sử dụng
                if (promotion.UsageLimit.HasValue && promotion.UsageLimit.Value > 0 && promotion.UsedCount >= promotion.UsageLimit.Value)
                {
                    return BadRequest(new { message = $"Mã giảm giá này đã hết lượt sử dụng ({promotion.UsedCount}/{promotion.UsageLimit.Value} lượt)." });
                }

                // Nếu khách hàng đã dùng mã giảm giá này trong một BookingCode khác trước đó thì từ chối (quy tắc 1 lần / khách, nhưng cho phép áp cùng giỏ hàng)
                var reqBookingCode = string.IsNullOrWhiteSpace(dto.BookingCode) ? null : dto.BookingCode.Trim();
                var alreadyUsed = await _context.Bookings
                    .AnyAsync(b => b.UserId == userId && b.PromotionId == promotion.PromotionId && b.Status != "Cancelled"
                        && (reqBookingCode == null || b.BookingCode != reqBookingCode));
                if (alreadyUsed)
                {
                    return BadRequest(new { message = "Mã ưu đãi này chỉ áp dụng 1 lần cho mỗi khách hàng. Bạn đã sử dụng mã này trong một đơn đặt trước đó." });
                }

                // 2. Đã loại bỏ ràng buộc ngày khởi hành phải nằm trong khoảng thời gian khuyến mãi.

                appliedPromotionId = promotion.PromotionId;
                decimal discountAmount = rawTotalPrice * promotion.DiscountPercent / 100m;
                finalTotalPrice = rawTotalPrice - discountAmount;
            }

            // Sử dụng mã booking từ frontend nếu có, nếu không thì tạo mới
            string bookingCode = !string.IsNullOrEmpty(dto.BookingCode)
                ? dto.BookingCode
                : "BKG" + DateTime.Now.ToString("yyyyMMddHHmmss") + new Random().Next(100, 999);

            var cruiseProductId = await _context.Cruises
                .Where(c => c.CruiseId == schedule.CruiseId)
                .Select(c => c.ProductId)
                .FirstOrDefaultAsync();

            var booking = new Booking
            {
                BookingCode = bookingCode,
                BookingType = "Cruise",
                UserId = userId,
                ProductId = cruiseProductId,
                ScheduleId = dto.ScheduleId,
                CabinTypeId = dto.CabinTypeId,
                NumberOfRooms = dto.NumberOfRooms,
                NumberOfGuests = dto.NumberOfGuests,
                ContactName = dto.ContactName,
                ContactPhone = dto.ContactPhone,
                ContactEmail = dto.ContactEmail,
                Note = dto.Note ?? "",
                TotalPrice = finalTotalPrice,
                PromotionId = appliedPromotionId,
                Status = "Pending", // Đợi thanh toán
                CreatedAt = DateTime.Now
            };

            _context.Bookings.Add(booking);
            await _context.SaveChangesAsync();

            return Ok(new { Message = "Đặt vé thành công", BookingId = booking.BookingId, BookingCode = bookingCode });
        }
        catch (Exception ex)
        {
            var innerMsg = ex.InnerException != null ? ex.InnerException.Message : "";
            return StatusCode(500, new { message = $"Lỗi server: {ex.Message}. Chi tiết: {innerMsg}" });
        }
    }

    [HttpGet("MyBookings")]
    public async Task<IActionResult> GetMyBookings()
    {
        try
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(new { message = "Không tìm thấy thông tin người dùng." });

            var bookings = await _context.Bookings
                .Include(b => b.Schedule)
                .ThenInclude(s => s!.Cruise)
                .Include(b => b.CabinType)
                .Include(b => b.HotelRoomType)
                .ThenInclude(r => r!.Hotel)
                .Include(b => b.Payments)
                .Where(b => b.UserId == userId)
                .OrderByDescending(b => b.CreatedAt)
                .Select(b => new
                {
                    b.BookingId,
                    b.BookingCode,
                    b.BookingType,
                    b.ContactName,
                    b.ContactPhone,
                    b.Note,
                    CruiseId = b.Schedule != null ? b.Schedule.CruiseId : 0,
                    HotelId = b.HotelRoomType != null ? b.HotelRoomType.HotelId : 0,
                    CruiseName = b.BookingType == "Hotel"
                        ? (b.HotelRoomType != null && b.HotelRoomType.Hotel != null ? "🏨 " + b.HotelRoomType.Hotel.Name : "Khách sạn Hạ Long")
                        : (b.Schedule != null && b.Schedule.Cruise != null ? b.Schedule.Cruise.Name : "Không xác định"),
                    CabinName = b.BookingType == "Hotel"
                        ? (b.HotelRoomType != null ? b.HotelRoomType.Name + (b.Nights.HasValue ? $" ({b.Nights} đêm)" : "") : "Phòng khách sạn")
                        : (b.CabinType != null ? b.CabinType.Name : "Không xác định"),
                    DepartureDate = b.BookingType == "Hotel" ? b.CheckInDate : (b.Schedule != null ? b.Schedule.DepartureDate : (DateTime?)null),
                    ReturnDate = b.BookingType == "Hotel" ? b.CheckOutDate : (b.Schedule != null ? b.Schedule.ReturnDate : (DateTime?)null),
                    b.Nights,
                    b.NumberOfRooms,
                    b.TotalPrice,
                    b.Status,
                    b.CreatedAt,
                    Payments = b.Payments
                        .Where(p => p.Status != "Superseded")
                        .OrderByDescending(p => p.PaymentId)
                        .Select(p => new { p.PaymentId, p.PaymentMethod, p.PaidAt, p.Status, p.TransactionCode, p.CreatedAt })
                })
                .ToListAsync();

            return Ok(bookings);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetBookingDetail(int id)
    {
        try
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(new { message = "Không tìm thấy thông tin người dùng." });

            var booking = await _context.Bookings
                .Include(b => b.Schedule)
                .ThenInclude(s => s!.Cruise)
                .Include(b => b.CabinType)
                .Include(b => b.HotelRoomType)
                .ThenInclude(r => r!.Hotel)
                .Include(b => b.Payments)
                .FirstOrDefaultAsync(b => b.BookingId == id);

            if (booking == null) return NotFound(new { message = "Không tìm thấy đơn đặt vé." });

            // Check if user is staff/admin/accountant
            bool isStaff = User.IsInRole("Admin") || User.IsInRole("Manager") || User.IsInRole("Staff") || User.IsInRole("Accountant");

            // Chỉ người đặt vé hoặc nhân sự mới được xem
            if (booking.UserId != userId && !isStaff)
            {
                return Forbid("Bạn không có quyền xem đơn này.");
            }

            return Ok(new
            {
                booking.BookingId,
                booking.BookingCode,
                booking.BookingType,
                booking.ContactName,
                booking.ContactPhone,
                booking.ContactEmail,
                booking.NumberOfRooms,
                booking.NumberOfGuests,
                booking.Note,
                booking.TotalPrice,
                booking.Status,
                booking.CreatedAt,
                CruiseName = booking.BookingType == "Hotel"
                    ? (booking.HotelRoomType?.Hotel?.Name ?? "Khách sạn Hạ Long")
                    : (booking.Schedule?.Cruise?.Name ?? "Du thuyền"),
                CabinName = booking.BookingType == "Hotel"
                    ? (booking.HotelRoomType?.Name ?? "Phòng khách sạn")
                    : (booking.CabinType?.Name ?? "Cabin"),
                DepartureDate = booking.BookingType == "Hotel" ? booking.CheckInDate : booking.Schedule?.DepartureDate,
                ReturnDate = booking.BookingType == "Hotel" ? booking.CheckOutDate : booking.Schedule?.ReturnDate,
                booking.Nights,
                Payments = booking.Payments.Select(p => new
                {
                    p.PaymentMethod,
                    p.Amount,
                    p.Status,
                    p.PaidAt
                })
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    [Authorize(Roles = "Admin,Manager,Staff,Accountant")]
    [HttpGet("All")]
    public async Task<IActionResult> GetAllBookings()
    {
        try
        {
            var bookings = await _context.Bookings
                .Include(b => b.Schedule)
                .ThenInclude(s => s!.Cruise)
                .Include(b => b.CabinType)
                .Include(b => b.HotelRoomType)
                .ThenInclude(r => r!.Hotel)
                .Include(b => b.Payments)
                .OrderByDescending(b => b.CreatedAt)
                .Select(b => new
                {
                    b.BookingId,
                    b.BookingCode,
                    b.BookingType,
                    b.ContactName,
                    b.ContactPhone,
                    b.ContactEmail,
                    b.Note,
                    b.NumberOfGuests,
                    CruiseId = b.Schedule != null ? b.Schedule.CruiseId : 0,
                    HotelId = b.HotelRoomType != null ? b.HotelRoomType.HotelId : 0,
                    CruiseName = b.BookingType == "Hotel"
                        ? (b.HotelRoomType != null && b.HotelRoomType.Hotel != null ? "🏨 " + b.HotelRoomType.Hotel.Name : "Khách sạn Hạ Long")
                        : (b.Schedule != null && b.Schedule.Cruise != null ? b.Schedule.Cruise.Name : "Không xác định"),
                    CabinName = b.BookingType == "Hotel"
                        ? (b.HotelRoomType != null ? b.HotelRoomType.Name + (b.Nights.HasValue ? $" ({b.Nights} đêm)" : "") : "Phòng khách sạn")
                        : (b.CabinType != null ? b.CabinType.Name : "Không xác định"),
                    DepartureDate = b.BookingType == "Hotel" ? b.CheckInDate : (b.Schedule != null ? b.Schedule.DepartureDate : (DateTime?)null),
                    ReturnDate = b.BookingType == "Hotel" ? b.CheckOutDate : (b.Schedule != null ? b.Schedule.ReturnDate : (DateTime?)null),
                    b.Nights,
                    b.NumberOfRooms,
                    b.TotalPrice,
                    b.Status,
                    b.CreatedAt,
                    Payments = b.Payments
                        .Where(p => p.Status != "Superseded")
                        .OrderByDescending(p => p.PaymentId)
                        .Select(p => new
                        {
                            p.PaymentId,
                            p.PaymentMethod,
                            p.TransactionCode,
                            p.Status,
                            p.PaidAt
                        })
                })
                .ToListAsync();

            return Ok(bookings);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    public class UpdateBookingStatusDTO
    {
        public string Status { get; set; } = null!;
    }

    [Authorize(Roles = "Admin,Manager,Staff")]
    [HttpPut("{id}/Status")]
    public async Task<IActionResult> UpdateBookingStatus(int id, [FromBody] UpdateBookingStatusDTO dto)
    {
        try
        {
            var booking = await _context.Bookings.FindAsync(id);
            if (booking == null) return NotFound(new { message = "Không tìm thấy đơn hàng" });

            booking.Status = dto.Status;
            booking.UpdatedAt = DateTime.Now;

            // Also update payment status if confirmed
            if (dto.Status == "Confirmed")
            {
                var payment = await _context.Payments.FirstOrDefaultAsync(p => p.BookingId == id);
                if (payment != null && payment.Status == "Pending")
                {
                    payment.Status = "Success";
                    payment.PaidAt = DateTime.Now;
                }
            }

            await _context.SaveChangesAsync();
            return Ok(new { Message = "Đã cập nhật trạng thái đơn hàng." });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    [HttpPut("{id}/Cancel")]
    public async Task<IActionResult> CancelBooking(int id)
    {
        try
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var booking = await _context.Bookings.FindAsync(id);

            if (booking == null) return NotFound(new { message = "Không tìm thấy đơn đặt vé." });

            if (booking.UserId != userId) return Forbid();

            // CHỈ CHO PHÉP HỦY KHI ĐƠN CHƯA ĐƯỢC ADMIN XÁC NHẬN (Status: Pending hoặc AwaitingConfirmation)
            if (booking.Status == "Confirmed")
            {
                return BadRequest(new { message = "Đơn hàng đã được Admin xác nhận thành công, khách hàng không thể tự hủy!" });
            }

            if (booking.Status == "Cancelled")
            {
                return BadRequest(new { message = "Đơn hàng đã bị hủy trước đó." });
            }

            // Hoàn lại số phòng vào tồn kho khi hủy thành công (cho Du thuyền)
            if (booking.ScheduleId.HasValue && booking.CabinTypeId.HasValue)
            {
                var inventory = await _context.ScheduleCabinInventories
                    .FirstOrDefaultAsync(i => i.ScheduleId == booking.ScheduleId.Value && i.CabinTypeId == booking.CabinTypeId.Value);
                if (inventory != null)
                {
                    inventory.AvailableRooms += booking.NumberOfRooms;
                }
            }

            booking.Status = "Cancelled";
            booking.UpdatedAt = DateTime.Now;
            await _context.SaveChangesAsync();

            return Ok(new { Message = "Đã hủy đơn đặt vé thành công." });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    public class CreateHotelBookingDTO
    {
        public string? BookingCode { get; set; }
        public int HotelRoomTypeId { get; set; }
        public DateTime CheckInDate { get; set; }
        public DateTime CheckOutDate { get; set; }
        public int NumberOfRooms { get; set; } = 1;
        public int NumberOfGuests { get; set; } = 2;
        public string ContactName { get; set; } = string.Empty;
        public string ContactPhone { get; set; } = string.Empty;
        public string ContactEmail { get; set; } = string.Empty;
        public string? Note { get; set; }
        public string? PromotionCode { get; set; }
    }

    /// <summary>
    /// Đặt phòng Khách sạn Vịnh Hạ Long (sử dụng chung hệ thống thanh toán & khuyến mãi)
    /// </summary>
    [HttpPost("Hotel")]
    public async Task<IActionResult> CreateHotelBooking([FromBody] CreateHotelBookingDTO dto)
    {
        try
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(new { message = "Không tìm thấy thông tin người dùng." });

            var checkIn = dto.CheckInDate.Date;
            var checkOut = dto.CheckOutDate.Date;
            if (checkIn < DateTime.Today)
                return BadRequest(new { message = "Ngày nhận phòng không được nhỏ hơn hôm nay." });
            if (checkOut <= checkIn)
                return BadRequest(new { message = "Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm." });
            if (dto.NumberOfRooms <= 0 || dto.NumberOfGuests <= 0)
                return BadRequest(new { message = "Số phòng và số khách phải lớn hơn 0." });

            var roomType = await _context.HotelRoomTypes
                .Include(r => r.Hotel)
                .FirstOrDefaultAsync(r => r.HotelRoomTypeId == dto.HotelRoomTypeId && r.IsActive);

            if (roomType == null || roomType.Hotel == null || roomType.Hotel.IsDeleted || !roomType.Hotel.IsActive)
                return BadRequest(new { message = "Khách sạn hoặc hạng phòng không khả dụng." });

            // Kiểm tra số phòng đã được đặt trùng khoảng ngày [checkIn, checkOut)
            var overlappingBookedRooms = await _context.Bookings
                .Where(b => b.BookingType == "Hotel"
                    && b.HotelRoomTypeId == dto.HotelRoomTypeId
                    && b.Status != "Cancelled"
                    && b.CheckInDate < checkOut
                    && b.CheckOutDate > checkIn)
                .SumAsync(b => (int?)b.NumberOfRooms) ?? 0;

            int remainingRooms = roomType.TotalRooms - overlappingBookedRooms;
            if (remainingRooms < dto.NumberOfRooms)
                return BadRequest(new { message = $"Chỉ còn {Math.Max(0, remainingRooms)} phòng trống trong khoảng ngày đã chọn." });

            int nights = (checkOut - checkIn).Days;
            decimal rawTotal = roomType.PricePerNight * nights * dto.NumberOfRooms;
            decimal finalTotal = rawTotal;
            int? appliedPromotionId = null;

            if (!string.IsNullOrWhiteSpace(dto.PromotionCode))
            {
                var promotion = await _context.Promotions
                    .FirstOrDefaultAsync(p => p.Code.ToUpper() == dto.PromotionCode.Trim().ToUpper() && p.IsActive);

                if (promotion == null)
                    return BadRequest(new { message = "Mã giảm giá không tồn tại hoặc đã bị khóa." });

                var now = DateTime.Now;
                if (now < promotion.StartDate)
                    return BadRequest(new { message = $"Mã giảm giá chỉ bắt đầu có hiệu lực từ ngày {promotion.StartDate:dd/MM/yyyy}." });
                if (promotion.EndDate.HasValue && now > promotion.EndDate.Value)
                    return BadRequest(new { message = "Mã giảm giá đã hết hạn sử dụng." });
                if (promotion.UsageLimit.HasValue && promotion.UsageLimit.Value > 0 && promotion.UsedCount >= promotion.UsageLimit.Value)
                    return BadRequest(new { message = "Mã giảm giá đã hết lượt sử dụng." });

                var reqBookingCode = string.IsNullOrWhiteSpace(dto.BookingCode) ? null : dto.BookingCode.Trim();
                var alreadyUsed = await _context.Bookings
                    .AnyAsync(b => b.UserId == userId && b.PromotionId == promotion.PromotionId && b.Status != "Cancelled"
                        && (reqBookingCode == null || b.BookingCode != reqBookingCode));
                if (alreadyUsed)
                    return BadRequest(new { message = "Bạn đã sử dụng mã ưu đãi này ở một đơn trước đó." });

                appliedPromotionId = promotion.PromotionId;
                finalTotal = rawTotal - (rawTotal * promotion.DiscountPercent / 100m);
            }

            string bookingCode = !string.IsNullOrWhiteSpace(dto.BookingCode)
                ? dto.BookingCode.Trim()
                : "HTL" + DateTime.Now.ToString("yyyyMMddHHmmss") + new Random().Next(100, 999);

            var booking = new Booking
            {
                BookingCode = bookingCode,
                BookingType = "Hotel",
                UserId = userId,
                ProductId = roomType.Hotel.ProductId,
                HotelRoomTypeId = roomType.HotelRoomTypeId,
                CheckInDate = checkIn,
                CheckOutDate = checkOut,
                Nights = nights,
                NumberOfRooms = dto.NumberOfRooms,
                NumberOfGuests = dto.NumberOfGuests,
                ContactName = dto.ContactName.Trim(),
                ContactPhone = dto.ContactPhone.Trim(),
                ContactEmail = dto.ContactEmail.Trim(),
                Note = dto.Note ?? "",
                TotalPrice = finalTotal,
                PromotionId = appliedPromotionId,
                Status = "Pending",
                CreatedAt = DateTime.Now
            };

            _context.Bookings.Add(booking);
            await _context.SaveChangesAsync();

            return Ok(new
            {
                Message = "Đặt phòng khách sạn thành công",
                BookingId = booking.BookingId,
                BookingCode = bookingCode,
                TotalPrice = finalTotal,
                Nights = nights
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Lỗi server: " + ex.Message });
        }
    }

    public class CartCheckoutCruiseItemDto
    {
        public int ScheduleId { get; set; }
        public int CabinTypeId { get; set; }
        public int NumberOfRooms { get; set; } = 1;
        public int NumberOfGuests { get; set; } = 2;
    }

    public class CartCheckoutHotelItemDto
    {
        public int HotelRoomTypeId { get; set; }
        public string CheckInDate { get; set; } = string.Empty;
        public string CheckOutDate { get; set; } = string.Empty;
        public int NumberOfRooms { get; set; } = 1;
        public int NumberOfGuests { get; set; } = 2;
    }

    public class CartCheckoutRequestDto
    {
        public string? BookingCode { get; set; }
        public string ContactName { get; set; } = string.Empty;
        public string ContactPhone { get; set; } = string.Empty;
        public string ContactEmail { get; set; } = string.Empty;
        public string? Note { get; set; }
        public string? PromotionCode { get; set; }
        public List<CartCheckoutCruiseItemDto> CruiseItems { get; set; } = new();
        public List<CartCheckoutHotelItemDto> HotelItems { get; set; } = new();
    }

    /// <summary>
    /// Thanh toán nguyên tử toàn bộ Sổ Hải Trình (Du thuyền + Khách sạn) trong 1 Transaction Serializable:
    /// Chống bán vượt phòng (race condition), chống đơn mồ côi khi 1 mục lỗi, kiểm tra ngày quá khứ & chỉ trừ 1 lượt Voucher.
    /// </summary>
    [HttpPost("CheckoutCart")]
    public async Task<IActionResult> CheckoutCart([FromBody] CartCheckoutRequestDto dto)
    {
        if (dto == null) return BadRequest(new { message = "Dữ liệu thanh toán không hợp lệ." });

        var cruiseItems = dto.CruiseItems ?? new List<CartCheckoutCruiseItemDto>();
        var hotelItems = dto.HotelItems ?? new List<CartCheckoutHotelItemDto>();
        if (!cruiseItems.Any() && !hotelItems.Any())
            return BadRequest(new { message = "Vui lòng chọn ít nhất 1 mục trong Sổ Hải Trình để thanh toán." });

        if (string.IsNullOrWhiteSpace(dto.ContactName) || string.IsNullOrWhiteSpace(dto.ContactPhone) || string.IsNullOrWhiteSpace(dto.ContactEmail))
            return BadRequest(new { message = "Vui lòng nhập đầy đủ Họ tên, Số điện thoại và Email liên hệ." });

        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var sharedBookingCode = !string.IsNullOrWhiteSpace(dto.BookingCode)
            ? dto.BookingCode.Trim()
            : "CART" + DateTime.Now.ToString("yyyyMMddHHmmss") + new Random().Next(100, 999);

        await using var transaction = await _context.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        try
        {
            Promotion? promotion = null;
            if (!string.IsNullOrWhiteSpace(dto.PromotionCode))
            {
                var promoCodeUpper = dto.PromotionCode.Trim().ToUpper();
                promotion = await _context.Promotions
                    .FirstOrDefaultAsync(p => p.Code.ToUpper() == promoCodeUpper && p.IsActive);

                if (promotion == null)
                    return BadRequest(new { message = "Mã giảm giá không tồn tại hoặc đã bị khóa." });

                var now = DateTime.Now;
                if (now < promotion.StartDate)
                    return BadRequest(new { message = $"Mã giảm giá chỉ có hiệu lực từ ngày {promotion.StartDate:dd/MM/yyyy}." });
                if (promotion.EndDate.HasValue && now > promotion.EndDate.Value)
                    return BadRequest(new { message = "Mã giảm giá này đã hết hạn sử dụng." });
                if (promotion.UsageLimit.HasValue && promotion.UsageLimit.Value > 0 && promotion.UsedCount >= promotion.UsageLimit.Value)
                    return BadRequest(new { message = "Mã giảm giá này đã hết lượt sử dụng." });

                var alreadyUsed = await _context.Bookings.AnyAsync(b =>
                    b.UserId == userId && b.PromotionId == promotion.PromotionId && b.Status != "Cancelled");
                if (alreadyUsed)
                    return BadRequest(new { message = "Bạn đã sử dụng mã giảm giá này ở một đơn trước đó." });
            }

            var createdBookings = new List<Booking>();
            var today = DateTime.Today;

            // 1. Xử lý các mục Du thuyền (trừ tồn kho nguyên tử)
            foreach (var item in cruiseItems)
            {
                if (item.NumberOfRooms <= 0 || item.NumberOfGuests <= 0)
                    return BadRequest(new { message = "Số lượng cabin và số khách phải lớn hơn 0." });

                var schedule = await _context.Schedules
                    .Include(s => s.Cruise)
                    .FirstOrDefaultAsync(s => s.ScheduleId == item.ScheduleId);
                var cabin = await _context.CabinTypes
                    .FirstOrDefaultAsync(c => c.CabinTypeId == item.CabinTypeId);

                if (schedule == null || cabin == null || cabin.CruiseId != schedule.CruiseId)
                    return BadRequest(new { message = "Lịch trình hoặc hạng cabin du thuyền không hợp lệ." });

                if (schedule.DepartureDate.Date < today)
                    return BadRequest(new { message = $"Chuyến khởi hành của {schedule.Cruise?.Name ?? "du thuyền"} ({schedule.DepartureDate:dd/MM/yyyy}) đã qua ngày. Vui lòng chọn lịch mới." });

                int maxAllowedGuests = Math.Max(1, cabin.MaxOccupancy) * item.NumberOfRooms;
                int effectiveGuests = Math.Min(maxAllowedGuests, Math.Max(1, item.NumberOfGuests));

                var inventory = await _context.ScheduleCabinInventories
                    .FirstOrDefaultAsync(i => i.ScheduleId == item.ScheduleId && i.CabinTypeId == item.CabinTypeId);

                if (inventory != null)
                {
                    var affected = await _context.Database.ExecuteSqlInterpolatedAsync(
                        $"UPDATE ScheduleCabinInventory SET AvailableRooms = AvailableRooms - {item.NumberOfRooms} WHERE ScheduleCabinId = {inventory.ScheduleCabinId} AND AvailableRooms >= {item.NumberOfRooms}");

                    if (affected == 0)
                    {
                        await _context.Entry(inventory).ReloadAsync();
                        return BadRequest(new { message = $"Hạng phòng \"{cabin.Name}\" ({schedule.Cruise?.Name}) chỉ còn {inventory.AvailableRooms} phòng trống. Vui lòng điều chỉnh số lượng." });
                    }
                }

                decimal unitPrice = inventory?.PriceOverride ?? cabin.BasePrice;
                decimal rawTotal = unitPrice * item.NumberOfRooms;
                decimal finalTotal = promotion != null
                    ? Math.Round(rawTotal - (rawTotal * promotion.DiscountPercent / 100m), 0)
                    : rawTotal;

                var booking = new Booking
                {
                    BookingCode = sharedBookingCode,
                    BookingType = "Cruise",
                    UserId = userId,
                    ProductId = schedule.Cruise?.ProductId,
                    ScheduleId = item.ScheduleId,
                    CabinTypeId = item.CabinTypeId,
                    NumberOfRooms = item.NumberOfRooms,
                    NumberOfGuests = effectiveGuests,
                    ContactName = dto.ContactName.Trim(),
                    ContactPhone = dto.ContactPhone.Trim(),
                    ContactEmail = dto.ContactEmail.Trim(),
                    Note = dto.Note ?? "",
                    TotalPrice = finalTotal,
                    PromotionId = promotion?.PromotionId,
                    Status = "Pending",
                    CreatedAt = DateTime.Now
                };
                createdBookings.Add(booking);
                _context.Bookings.Add(booking);
            }

            // 2. Xử lý các mục Khách sạn (kiểm tra trùng ngày trong cùng Transaction Serializable)
            foreach (var item in hotelItems)
            {
                if (item.NumberOfRooms <= 0 || item.NumberOfGuests <= 0)
                    return BadRequest(new { message = "Số phòng khách sạn và số khách phải lớn hơn 0." });

                if (!DateTime.TryParse(item.CheckInDate, out var checkIn) || !DateTime.TryParse(item.CheckOutDate, out var checkOut))
                    return BadRequest(new { message = "Ngày nhận phòng hoặc trả phòng không hợp lệ." });

                checkIn = checkIn.Date;
                checkOut = checkOut.Date;
                if (checkIn < today)
                    return BadRequest(new { message = $"Ngày nhận phòng ({checkIn:dd/MM/yyyy}) không được nhỏ hơn ngày hôm nay ({today:dd/MM/yyyy})." });
                if (checkOut <= checkIn)
                    return BadRequest(new { message = "Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm." });
                if ((checkOut - checkIn).Days > 30)
                    return BadRequest(new { message = "Số đêm lưu trú tối đa cho mỗi đơn đặt phòng là 30 đêm." });

                var roomType = await _context.HotelRoomTypes
                    .Include(r => r.Hotel)
                    .FirstOrDefaultAsync(r => r.HotelRoomTypeId == item.HotelRoomTypeId && r.IsActive);

                if (roomType == null || roomType.Hotel == null || roomType.Hotel.IsDeleted || !roomType.Hotel.IsActive)
                    return BadRequest(new { message = "Khách sạn hoặc hạng phòng không còn khả dụng." });

                var overlappingBookedDb = await _context.Bookings
                    .Where(b => b.BookingType == "Hotel"
                        && b.HotelRoomTypeId == item.HotelRoomTypeId
                        && b.Status != "Cancelled"
                        && b.CheckInDate < checkOut
                        && b.CheckOutDate > checkIn)
                    .SumAsync(b => (int?)b.NumberOfRooms) ?? 0;

                // Tính thêm các dòng khách sạn trùng ngày vừa thêm trong cùng giỏ hàng này
                var overlappingInBatch = createdBookings
                    .Where(b => b.BookingType == "Hotel"
                        && b.HotelRoomTypeId == item.HotelRoomTypeId
                        && b.CheckInDate < checkOut
                        && b.CheckOutDate > checkIn)
                    .Sum(b => b.NumberOfRooms);

                int remainingRooms = roomType.TotalRooms - (overlappingBookedDb + overlappingInBatch);
                if (remainingRooms < item.NumberOfRooms)
                    return BadRequest(new { message = $"Phòng \"{roomType.Name}\" ({roomType.Hotel.Name}) chỉ còn {Math.Max(0, remainingRooms)} phòng trống từ {checkIn:dd/MM/yyyy} đến {checkOut:dd/MM/yyyy}." });

                int maxAllowedGuests = Math.Max(1, roomType.MaxOccupancy) * item.NumberOfRooms;
                int effectiveGuests = Math.Min(maxAllowedGuests, Math.Max(1, item.NumberOfGuests));
                int nights = (checkOut - checkIn).Days;
                decimal rawTotal = roomType.PricePerNight * nights * item.NumberOfRooms;
                decimal finalTotal = promotion != null
                    ? Math.Round(rawTotal - (rawTotal * promotion.DiscountPercent / 100m), 0)
                    : rawTotal;

                var booking = new Booking
                {
                    BookingCode = sharedBookingCode,
                    BookingType = "Hotel",
                    UserId = userId,
                    ProductId = roomType.Hotel.ProductId,
                    HotelRoomTypeId = roomType.HotelRoomTypeId,
                    CheckInDate = checkIn,
                    CheckOutDate = checkOut,
                    Nights = nights,
                    NumberOfRooms = item.NumberOfRooms,
                    NumberOfGuests = effectiveGuests,
                    ContactName = dto.ContactName.Trim(),
                    ContactPhone = dto.ContactPhone.Trim(),
                    ContactEmail = dto.ContactEmail.Trim(),
                    Note = dto.Note ?? "",
                    TotalPrice = finalTotal,
                    PromotionId = promotion?.PromotionId,
                    Status = "Pending",
                    CreatedAt = DateTime.Now
                };
                createdBookings.Add(booking);
                _context.Bookings.Add(booking);
            }

            // Chỉ cộng 1 lượt dùng Voucher cho toàn bộ đơn gộp Sổ Hải Trình
            if (promotion != null)
            {
                promotion.UsedCount += 1;
            }

            await _context.SaveChangesAsync();
            await transaction.CommitAsync();

            return Ok(new
            {
                Message = "Khởi tạo đơn hàng Sổ Hải Trình thành công",
                BookingCode = sharedBookingCode,
                BookingCount = createdBookings.Count,
                TotalPrice = createdBookings.Sum(b => b.TotalPrice)
            });
        }
        catch (Exception ex)
        {
            await transaction.RollbackAsync();
            return StatusCode(500, new { message = "Không thể khởi tạo đơn thanh toán: " + ex.Message });
        }
    }
}