using System.ComponentModel.DataAnnotations;

namespace AI.Models
{
    public sealed class ConversationModel
    {
        private ConversationModel() { }

        public ConversationModel(string accountId, string title)
        {
            ConversationsAccountId = Guid.Parse(accountId);
            ConversationsName = title;
            ConversationsTitle = title;
            ConversationsCreatedAt = DateTime.UtcNow;
        }

        public int ConversationsId { get; private set; }
        public Guid ConversationsAccountId { get; private set; }
        
        [MaxLength(255)]
        public string ConversationsName { get; private set; } = string.Empty;
        
        [MaxLength(255)]
        public string ConversationsTitle { get; private set; } = string.Empty;
        public DateTime ConversationsCreatedAt { get; private set; }
    }
}
