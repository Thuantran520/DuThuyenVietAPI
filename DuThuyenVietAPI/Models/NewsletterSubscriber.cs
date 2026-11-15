using System;
using System.ComponentModel.DataAnnotations;

namespace DuThuyenVietAPI.Models;

public class NewsletterSubscriber
{
    [Key]
    public int SubscriberId { get; set; }

    [Required]
    [MaxLength(255)]
    public string Email { get; set; } = string.Empty;

    [MaxLength(150)]
    public string? FullName { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime SubscribedAt { get; set; } = DateTime.Now;
}

