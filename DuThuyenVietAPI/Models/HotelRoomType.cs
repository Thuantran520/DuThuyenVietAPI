using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace DuThuyenVietAPI.Models;

public partial class HotelRoomType
{
    public int HotelRoomTypeId { get; set; }
    public int HotelId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? BedType { get; set; }
    public int? AreaSqm { get; set; }
    public int MaxOccupancy { get; set; } = 2;
    public decimal PricePerNight { get; set; }
    public int TotalRooms { get; set; } = 5;
    public bool BreakfastIncluded { get; set; } = true;
    public bool SeaView { get; set; } = false;
    public string? ImageUrl { get; set; }
    public bool IsActive { get; set; } = true;

    [JsonIgnore]
    public virtual Hotel Hotel { get; set; } = null!;

    [JsonIgnore]
    public virtual ICollection<Booking> Bookings { get; set; } = new List<Booking>();
}

