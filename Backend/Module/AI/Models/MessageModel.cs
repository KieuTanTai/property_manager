using System.ComponentModel.DataAnnotations;

namespace AI.Models
{
    public sealed class MessageModel
    {
        private MessageModel() { }

        public MessageModel(int conversationId, bool isUserSend, string content)
        {
            MessagesConversationId = conversationId;
            MessagesIsUserSend = isUserSend;
            MessagesContent = content;
            MessagesCreatedAt = DateTime.UtcNow;
        }

        public int MessagesId { get; private set; }
        public int MessagesConversationId { get; private set; }
        public bool MessagesIsUserSend { get; private set; }
        
        [MaxLength(50000)]
        public string MessagesContent { get; private set; } = string.Empty;
        public DateTime MessagesCreatedAt { get; private set; }
    }
}
