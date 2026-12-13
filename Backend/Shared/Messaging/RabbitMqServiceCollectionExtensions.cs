using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Shared.Messaging
{
    public static class RabbitMqServiceCollectionExtensions
    {
        public static IServiceCollection AddSharedRabbitMq(this IServiceCollection services, IConfiguration configuration)
        {
            services.Configure<RabbitMqOptions>(configuration.GetSection(RabbitMqOptions.SectionName));
            if (configuration.GetValue<bool>($"{RabbitMqOptions.SectionName}:Enabled"))
            {
                services.AddSingleton<IRabbitMqPublisher, RabbitMqPublisher>();
            }
            else
            {
                services.AddSingleton<IRabbitMqPublisher, DisabledRabbitMqPublisher>();
            }
            return services;
        }
    }

    internal sealed class DisabledRabbitMqPublisher : IRabbitMqPublisher
    {
        public void Publish(string exchange, string routingKey, object message, string? messageId = null) {}
    }
}