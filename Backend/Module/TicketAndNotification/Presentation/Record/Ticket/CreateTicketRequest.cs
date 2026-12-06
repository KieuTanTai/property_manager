using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Shared.Enum;

namespace TicketAndNotification.Presentation.Record.Ticket
{
    public sealed record CreateTicketRequest(
        [Required]
        Guid AccountId,
        [Required]
        [MaxLength(255)]
        string Content,
        [Required]
        [property: JsonPropertyName("type")]
        string? Type);
}
