using System;
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace DuThuyenVietAPI.Models;

public partial class Product
{
    public int ProductId { get; set; }
    public string ProductType { get; set; } = "Cruise"; // "Cruise" | "Hotel"
    public int DestinationId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public string? ThumbnailUrl { get; set; }
    public decimal StartingPrice { get; set; }
    public decimal AverageRating { get; set; }
    public int ReviewCount { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDeleted { get; set; } = false;

    // SEO Metadata
    public string? MetaTitle { get; set; }
    public string? MetaDescription { get; set; }
    public string? MetaKeywords { get; set; }
    public string? CanonicalUrl { get; set; }
    public string? OgImageUrl { get; set; }

    // Map & Geolocation
    public string? MapUrl { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.Now;
    public DateTime? UpdatedAt { get; set; }

    [JsonIgnore]
    public virtual Destination Destination { get; set; } = null!;

    [JsonIgnore]
    public virtual Cruise? Cruise { get; set; }

    [JsonIgnore]
    public virtual Hotel? Hotel { get; set; }

    [JsonIgnore]
    public virtual ICollection<Booking> Bookings { get; set; } = new List<Booking>();
}

