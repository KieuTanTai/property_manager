namespace Shared.Messaging
{
    public interface IRabbitMqPublisher
    {
        void Publish(string exchange, string routingKey, object message, string? messageId = null);
    }
}
