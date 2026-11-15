using DuThuyenVietAPI.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DuThuyenVietAPI.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = "Admin,Manager,Accountant")]
public class AccountingController : ControllerBase
{
    private readonly DuThuyenVietDBContext _context;

    public AccountingController(DuThuyenVietDBContext context)
    {
        _context = context;
    }

    /// <summary>
    /// Tổng hợp doanh thu Du thuyền & Khách sạn theo kỳ và phương thức thanh toán
    /// </summary>
    [HttpGet("Summary")]
    public async Task<IActionResult> GetFinancialSummary([FromQuery] DateTime? from, [FromQuery] DateTime? to)
    {
        var query = _context.Bookings
            .Include(b => b.Payments)
            .Include(b => b.Promotion)
            .AsNoTracking()
            .AsQueryable();

        if (from.HasValue) query = query.Where(b => b.CreatedAt >= from.Value.Date);
        if (to.HasValue) query = query.Where(b => b.CreatedAt < to.Value.Date.AddDays(1));

        var bookings = await query.ToListAsync();

        var confirmed = bookings.Where(b => b.Status == "Confirmed" || b.Status == "Completed").ToList();
        var pending = bookings.Where(b => b.Status == "Pending" || b.Status == "AwaitingConfirmation").ToList();
        var cancelled = bookings.Where(b => b.Status == "Cancelled").ToList();

        decimal totalConfirmedRevenue = confirmed.Sum(b => b.TotalPrice);
        decimal cruiseRevenue = confirmed.Where(b => b.BookingType != "Hotel").Sum(b => b.TotalPrice);
        decimal hotelRevenue = confirmed.Where(b => b.BookingType == "Hotel").Sum(b => b.TotalPrice);
        decimal pendingRevenue = pending.Sum(b => b.TotalPrice);

        var successPayments = await _context.Payments
            .AsNoTracking()
            .Where(p => p.Status == "Success")
            .ToListAsync();

        if (from.HasValue) successPayments = successPayments.Where(p => (p.PaidAt ?? p.CreatedAt) >= from.Value.Date).ToList();
        if (to.HasValue) successPayments = successPayments.Where(p => (p.PaidAt ?? p.CreatedAt) < to.Value.Date.AddDays(1)).ToList();

        var byMethod = successPayments
            .GroupBy(p => p.PaymentMethod)
            .Select(g => new
            {
                Method = g.Key,
                Transactions = g.Count(),
                Amount = g.Sum(x => x.Amount)
            })
            .OrderByDescending(x => x.Amount)
            .ToList();

        var byMonth = confirmed
            .GroupBy(b => new { b.CreatedAt.Year, b.CreatedAt.Month })
            .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
            .Select(g => new
            {
                Period = $"{g.Key.Month:00}/{g.Key.Year}",
                CruiseRevenue = g.Where(x => x.BookingType != "Hotel").Sum(x => x.TotalPrice),
                HotelRevenue = g.Where(x => x.BookingType == "Hotel").Sum(x => x.TotalPrice),
                TotalRevenue = g.Sum(x => x.TotalPrice),
                Orders = g.Count()
            })
            .ToList();

        return Ok(new
        {
            TotalBookings = bookings.Count,
            ConfirmedCount = confirmed.Count,
            PendingCount = pending.Count,
            CancelledCount = cancelled.Count,
            TotalConfirmedRevenue = totalConfirmedRevenue,
            CruiseRevenue = cruiseRevenue,
            HotelRevenue = hotelRevenue,
            PendingRevenue = pendingRevenue,
            PromoUsedOrders = confirmed.Count(b => b.PromotionId.HasValue),
            PaymentMethods = byMethod,
            MonthlyTrend = byMonth
        });
    }

    /// <summary>
    /// Sổ cái chi tiết giao dịch & đối soát thanh toán cho Kế toán
    /// </summary>
    [HttpGet("Ledger")]
    public async Task<IActionResult> GetLedger(
        [FromQuery] string? bookingType = null,
        [FromQuery] string? status = null,
        [FromQuery] string? method = null)
    {
        var query = _context.Bookings
            .Include(b => b.User)
            .Include(b => b.Product)
            .Include(b => b.Schedule).ThenInclude(s => s!.Cruise)
            .Include(b => b.CabinType)
            .Include(b => b.HotelRoomType).ThenInclude(r => r!.Hotel)
            .Include(b => b.Promotion)
            .Include(b => b.Payments)
            .AsNoTracking()
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(bookingType) && !bookingType.Equals("All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(b => b.BookingType == bookingType);

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(b => b.Status == status);

        var list = await query
            .OrderByDescending(b => b.CreatedAt)
            .Select(b => new
            {
                b.BookingId,
                b.BookingCode,
                b.BookingType,
                ProductName = b.Product != null ? b.Product.Name
                    : (b.BookingType == "Hotel"
                        ? (b.HotelRoomType != null && b.HotelRoomType.Hotel != null ? b.HotelRoomType.Hotel.Name : "Khách sạn")
                        : (b.Schedule != null && b.Schedule.Cruise != null ? b.Schedule.Cruise.Name : "Du thuyền")),
                RoomName = b.BookingType == "Hotel"
                    ? (b.HotelRoomType != null ? b.HotelRoomType.Name : "-")
                    : (b.CabinType != null ? b.CabinType.Name : "-"),
                b.ContactName,
                b.ContactPhone,
                b.ContactEmail,
                b.NumberOfRooms,
                b.Nights,
                PromoCode = b.Promotion != null ? b.Promotion.Code : null,
                DiscountPercent = b.Promotion != null ? b.Promotion.DiscountPercent : 0,
                b.TotalPrice,
                b.Status,
                b.CreatedAt,
                LatestPayment = b.Payments
                    .Where(p => p.Status != "Superseded")
                    .OrderByDescending(p => p.PaymentId)
                    .Select(p => new { p.PaymentMethod, p.TransactionCode, p.Status, p.Amount, p.PaidAt })
                    .FirstOrDefault()
            })
            .ToListAsync();

        if (!string.IsNullOrWhiteSpace(method) && !method.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            list = list.Where(x => x.LatestPayment != null && x.LatestPayment.PaymentMethod.Equals(method, StringComparison.OrdinalIgnoreCase)).ToList();
        }

        return Ok(list);
    }
}

