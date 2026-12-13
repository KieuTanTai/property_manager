namespace Shared.Messaging
{
    public sealed class RabbitMqOptions
    {
        public const string SectionName = "RabbitMQ";

        public bool Enabled { get; set; }
        public string HostName { get; set; } = "localhost";
        public int Port { get; set; } = 5672;
        public string UserName { get; set; } = "guest";
        public string Password { get; set; } = "guest";
        public string VirtualHost { get; set; } = "/";
        public string Exchange { get; set; } = "tickets.events";
        public string DeadLetterExchange { get; set; } = "tickets.events.dlx";
        public string TicketQueue { get; set; } = "tickets.events.worker";
        public string TicketDeadLetterQueue { get; set; } = "tickets.events.dead-queue";
        public string InvoicePaymentQueue { get; set; } = "invoice.payment.confirmations";
        public string InvoicePaymentDeadLetterQueue { get; set; } = "invoice.payment.confirmations.dead-queue";
    }
}