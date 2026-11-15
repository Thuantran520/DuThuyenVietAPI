using System.Collections.Generic;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Identity;

namespace DuThuyenVietAPI.Models;

public class ApplicationUser : IdentityUser
{
    public string? FullName { get; set; }
    public string? AvatarUrl { get; set; }

    [JsonIgnore]
    public virtual ICollection<Booking> Bookings { get; set; } = new List<Booking>();

    [JsonIgnore]
    public virtual ICollection<Review> Reviews { get; set; } = new List<Review>();

    [JsonIgnore]
    public virtual ICollection<Review> StaffReplies { get; set; } = new List<Review>();

    [JsonIgnore]
    public virtual ICollection<BlogPost> BlogPosts { get; set; } = new List<BlogPost>();

    [JsonIgnore]
    public virtual ICollection<ChatConversation> ChatConversations { get; set; } = new List<ChatConversation>();

    [JsonIgnore]
    public virtual ICollection<ChatConversation> AssignedChatConversations { get; set; } = new List<ChatConversation>();
}
