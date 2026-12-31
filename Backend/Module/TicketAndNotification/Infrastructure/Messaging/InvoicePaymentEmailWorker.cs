using System.Globalization;
using System.Text;
using System.Text.Json;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using Shared.Messaging;

namespace TicketAndNotification.Infrastructure.Messaging
{
    public sealed class InvoicePaymentEmailWorker(
        IOptions<RabbitMqOptions> rabbitOptions,
        IConfiguration configuration,
        IHttpClientFactory clients,
        ILogger<InvoicePaymentEmailWorker> logger) : BackgroundService
    {
        private readonly RabbitMqOptions _rabbit = rabbitOptions.Value;

        private IModel? _channel;

        private IConnection? _connection;

        protected override Task ExecuteAsync(CancellationToken stoppingToken)
        {
            if (!_rabbit.Enabled)
            {
                return Task.CompletedTask;
            }
            var factory = new ConnectionFactory
            {
                HostName = Environment.GetEnvironmentVariable("RABBITMQ_HOST") ?? _rabbit.HostName,
                Port = int.TryParse(Environment.GetEnvironmentVariable("RABBITMQ_PORT"), out var port) ? port : _rabbit.Port,
                UserName = Environment.GetEnvironmentVariable("RABBITMQ_USERNAME") ?? _rabbit.UserName,
                Password = Environment.GetEnvironmentVariable("RABBITMQ_PASSWORD") ?? _rabbit.Password,
                VirtualHost = _rabbit.VirtualHost,
                DispatchConsumersAsync = true
            };
            _connection = factory.CreateConnection("TicketAndNotificationEmailWorker");
            _channel = _connection.CreateModel();
            _channel.BasicQos(0, 1, false);
            var consumer = new AsyncEventingBasicConsumer(_channel);
            consumer.Received += async (_, delivery) => {
                try
                {
                    await SendConfirmationAsync(delivery.Body.ToArray(), stoppingToken);
                    _channel.BasicAck(delivery.DeliveryTag, false);
                }
                catch (Exception exception)
                {
                    logger.LogError(exception, "Invoice payment confirmation processing failed; message will be retried.");
                    if (_channel.IsOpen)
                    {
                        var retries = delivery.BasicProperties.Headers is {} headers && headers.TryGetValue("x-retry-count", out var retryValue)
                            ? Convert.ToInt32(Encoding.UTF8.GetString((byte[])retryValue), CultureInfo.InvariantCulture)
                            : 0;
                        if (retries < 2)
                        {
                            var properties = _channel.CreateBasicProperties();
                            properties.Persistent = true;
                            properties.ContentType = "application/json";
                            properties.MessageId = delivery.BasicProperties.MessageId;
                            properties.Headers = new Dictionary<string, object> { ["x-retry-count"] = Encoding.UTF8.GetBytes((retries + 1).ToString(CultureInfo.InvariantCulture)) };
                            _channel.BasicPublish(_rabbit.Exchange, "invoice.payment.succeeded", false, properties, delivery.Body);
                            _channel.BasicAck(delivery.DeliveryTag, false);
                        }
                        else
                        {
                            _channel.BasicNack(delivery.DeliveryTag, false, false);
                        }
                    }
                }
            };
            _channel.BasicConsume(_rabbit.InvoicePaymentQueue, false, consumer);
            logger.LogInformation("Listening for invoice payment confirmations on {Queue}.", _rabbit.InvoicePaymentQueue);
            return Task.CompletedTask;
        }

        private async Task SendConfirmationAsync(byte[] payload, CancellationToken cancellationToken)
        {
            using var json = JsonDocument.Parse(payload);
            var root = json.RootElement;
            var invoiceId = Guid.Parse(Required(root, "invoiceId"));
            var accountId = Guid.Parse(Required(root, "accountId"));
            var amount = decimal.Parse(Required(root, "amount"), CultureInfo.InvariantCulture);
            var paymentDate = DateTimeOffset.Parse(Required(root, "paymentDate"), CultureInfo.InvariantCulture);
            var identityUrl = configuration["ModuleUrls:Identity"]?.TrimEnd('/')
                              ?? throw new InvalidOperationException("ModuleUrls:Identity is required for payment emails.");
            var internalKey = Environment.GetEnvironmentVariable("INTERNAL_GATEWAY_API_KEY")
                              ?? configuration["INTERNAL_GATEWAY_API_KEY"] ?? string.Empty;
            if (string.IsNullOrWhiteSpace(internalKey))
            {
                throw new InvalidOperationException("INTERNAL_GATEWAY_API_KEY is required for payment emails.");
            }
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{identityUrl}/internal/accounts/{accountId}/email");
            request.Headers.Add("X-Internal-Gateway-Key", internalKey);
            using var response = await clients.CreateClient(nameof(InvoicePaymentEmailWorker))
                .SendAsync(request, cancellationToken);
            response.EnsureSuccessStatusCode();
            var account = await response.Content.ReadFromJsonAsync<AccountEmail>(cancellationToken: cancellationToken)
                          ?? throw new InvalidOperationException("Identity returned an empty email response.");
            if (string.IsNullOrWhiteSpace(account.Email))
            {
                throw new InvalidOperationException("Identity returned no account email.");
            }

            var smtpHost = configuration["EmailSettings:SmtpServer"] ?? "smtp.gmail.com";
            var smtpPort = int.TryParse(configuration["EmailSettings:SmtpPort"], out var configuredPort) ? configuredPort : 587;
            var smtpUser = configuration["EmailSettings:SmtpUsername"] ?? string.Empty;
            var smtpPassword = Environment.GetEnvironmentVariable("CONTRACT_SMTP_PASSWORD")
                               ?? configuration["EmailSettings:SmtpPassword"] ?? string.Empty;
            if (string.IsNullOrWhiteSpace(smtpUser) || string.IsNullOrWhiteSpace(smtpPassword))
            {
                throw new InvalidOperationException("EmailSettings SMTP username and password are required.");
            }
            var from = Environment.GetEnvironmentVariable("CONTRACT_SMTP_FROM") ?? configuration["EmailSettings:From"] ?? smtpUser;
            var reference = Optional(root, "transactionReference");
            var bank = Optional(root, "bankName");
            var message = new MimeMessage();
            message.From.Add(MailboxAddress.Parse(from));
            message.To.Add(MailboxAddress.Parse(account.Email));
            message.Subject = $"Xác nhận thanh toán hóa đơn {invoiceId}";
            message.Body = new TextPart("plain")
            {
                Text = "Xin chào,\n\n"
                       + $"Hệ thống xác nhận hóa đơn {invoiceId} đã được thanh toán thành công.\n"
                       + $"Số tiền: {amount.ToString("N0", CultureInfo.GetCultureInfo("vi-VN"))} VND\n"
                       + $"Thời gian thanh toán: {paymentDate.ToString("dd/MM/yyyy HH:mm:ss zzz", CultureInfo.GetCultureInfo("vi-VN"))}\n"
                       + (string.IsNullOrWhiteSpace(reference) ? string.Empty : $"Mã giao dịch: {reference}\n")
                       + (string.IsNullOrWhiteSpace(bank) ? string.Empty : $"Ngân hàng: {bank}\n")
                       + "\nTrân trọng,\nProperty Manager"
            };
            using var smtp = new SmtpClient();
            await smtp.ConnectAsync(smtpHost, smtpPort, SecureSocketOptions.StartTls, cancellationToken);
            await smtp.AuthenticateAsync(smtpUser, smtpPassword, cancellationToken);
            await smtp.SendAsync(message, cancellationToken);
            await smtp.DisconnectAsync(true, cancellationToken);
            logger.LogInformation("Invoice payment confirmation email sent for invoice {InvoiceId}.", invoiceId);
        }

        private static string Required(JsonElement element, string name)
        {
            return element.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null && !string.IsNullOrWhiteSpace(value.ToString())
                ? value.ToString()
                : throw new InvalidOperationException($"Invoice payment event is missing {name}.");
        }

        private static string Optional(JsonElement element, string name)
        {
            return element.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null ? value.ToString() : string.Empty;
        }

        public override void Dispose()
        {
            _channel?.Dispose();
            _connection?.Dispose();
            base.Dispose();
        }

        private sealed record AccountEmail(string Email);
    }
}