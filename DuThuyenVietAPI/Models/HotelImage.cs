using System.Text.Json.Serialization;

namespace DuThuyenVietAPI.Models;

public partial class HotelImage
{
    public int HotelImageId { get; set; }
    public int HotelId { get; set; }
    public string ImageUrl { get; set; } = string.Empty;
    public string? Caption { get; set; }
    public int DisplayOrder { get; set; } = 0;

    [JsonIgnore]
    public virtual Hotel Hotel { get; set; } = null!;
}

