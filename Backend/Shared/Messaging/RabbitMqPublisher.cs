using System.Text.Json;
using Microsoft.Extensions.Options;
using RabbitMQ.Client;

namespace Shared.Messaging
{
    public sealed class RabbitMqPublisher : IRabbitMqPublisher, IDisposable
    {
        private readonly IModel? _channel;

        private readonly IConnection? _connection;

        private readonly RabbitMqOptions _options;

        public RabbitMqPublisher(IOptions<RabbitMqOptions> options)
        {
            _options = options.Value;
            if (!_options.Enabled)
            {
                return;
            }
            var factory = new ConnectionFactory
            {
                HostName = Environment.GetEnvironmentVariable("RABBITMQ_HOST") ?? _options.HostName,
                Port = int.TryParse(Environment.GetEnvironmentVariable("RABBITMQ_PORT"), out var port) ? port : _options.Port,
                UserName = Environment.GetEnvironmentVariable("RABBITMQ_USERNAME") ?? _options.UserName,
                Password = Environment.GetEnvironmentVariable("RABBITMQ_PASSWORD") ?? _options.Password,
                VirtualHost = _options.VirtualHost,
                DispatchConsumersAsync = true
            };
            _connection = factory.CreateConnection("SharedMessagingClient");
            _channel = _connection.CreateModel();
            _channel.ExchangeDeclare(_options.Exchange, ExchangeType.Topic, true);
            _channel.ExchangeDeclare(_options.DeadLetterExchange, ExchangeType.Topic, true);
            DeclareQueue(_options.TicketQueue, "tickets.events.dead");
            DeclareQueue(_options.InvoicePaymentQueue, "invoice.payment.confirmation.dead");
            _channel.QueueDeclare(_options.TicketDeadLetterQueue, true, false, false);
            _channel.QueueBind(_options.TicketDeadLetterQueue, _options.DeadLetterExchange, "tickets.events.dead");
            _channel.QueueDeclare(_options.InvoicePaymentDeadLetterQueue, true, false, false);
            _channel.QueueBind(_options.InvoicePaymentDeadLetterQueue, _options.DeadLetterExchange, "invoice.payment.confirmation.dead");
            _channel.QueueBind(_options.TicketQueue, _options.Exchange, "ticket.event.#");
            _channel.QueueBind(_options.TicketQueue, _options.Exchange, "notification.event.#");
            _channel.QueueBind(_options.InvoicePaymentQueue, _options.Exchange, "invoice.payment.succeeded");
        }

        public void Dispose()
        {
            _channel?.Dispose();
            _connection?.Dispose();
        }

        public void Publish(string exchange, string routingKey, object message, string? messageId = null)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(exchange);
            ArgumentException.ThrowIfNullOrWhiteSpace(routingKey);
            ArgumentNullException.ThrowIfNull(message);
            if (!_options.Enabled || _channel is null)
            {
                throw new InvalidOperationException("RabbitMQ publishing is disabled.");
            }
            if (!string.Equals(exchange, _options.Exchange, StringComparison.Ordinal))
            {
                throw new InvalidOperationException($"RabbitMQ exchange '{exchange}' is not configured.");
            }
            var properties = _channel.CreateBasicProperties();
            properties.Persistent = true;
            properties.ContentType = "application/json";
            properties.MessageId = messageId;
            _channel.BasicPublish(exchange, routingKey, false, properties,
                JsonSerializer.SerializeToUtf8Bytes(message));
        }

        private void DeclareQueue(string name, string deadLetterKey)
        {
            _channel!.QueueDeclare(name, true, false, false, new Dictionary<string, object>
            {
                ["x-dead-letter-exchange"] = _options.DeadLetterExchange,
                ["x-dead-letter-routing-key"] = deadLetterKey
            });
        }
    }
}