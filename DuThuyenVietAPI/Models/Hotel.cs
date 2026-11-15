using System;
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace DuThuyenVietAPI.Models;

public partial class Hotel
{
    public int HotelId { get; set; }
    public int ProductId { get; set; }
    public int DestinationId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public int StarRating { get; set; } = 5;
    public string Address { get; set; } = string.Empty;
    public string? District { get; set; }
    public string CheckInTime { get; set; } = "14:00";
    public string CheckOutTime { get; set; } = "12:00";
    public decimal? DistanceToBayKm { get; set; }
    public int TotalRooms { get; set; } = 20;
    public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public string? ThumbnailUrl { get; set; }
    public decimal AverageRating { get; set; }
    public int ReviewCount { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDeleted { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime? UpdatedAt { get; set; }

    [JsonIgnore]
    public virtual Product Product { get; set; } = null!;

    [JsonIgnore]
    public virtual Destination Destination { get; set; } = null!;

    public virtual ICollection<HotelRoomType> RoomTypes { get; set; } = new List<HotelRoomType>();
    public virtual ICollection<HotelImage> HotelImages { get; set; } = new List<HotelImage>();
    public virtual ICollection<Amenity> Amenities { get; set; } = new List<Amenity>();
}

