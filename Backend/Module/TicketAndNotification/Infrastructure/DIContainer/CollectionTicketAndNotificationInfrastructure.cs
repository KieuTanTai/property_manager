using Microsoft.EntityFrameworkCore;
using System.Text.Json.Serialization;
using Shared.DIContainer;
using Shared.Interfaces;
using Shared.Logging;
using Shared.Messaging;
using TicketAndNotification.Infrastructure.Persistence.DbContext;
using TicketAndNotification.Infrastructure.Repository;
using TicketAndNotification.Infrastructure.Repository.NotificationRepository;
using TicketAndNotification.Infrastructure.Repository.TicketRepository;
using TicketAndNotification.Infrastructure.SignalR;
using TicketAndNotification.Infrastructure.Messaging;
using TicketAndNotification.Interfaces.Repository;
using TicketAndNotification.Interfaces.Services;

namespace TicketAndNotification.Infrastructure.DIContainer
{
    public static class CollectionTicketAndNotificationInfrastructure
    {
        public static IServiceCollection AddTicketAndNotificationInfrastructureCollection(
            this IServiceCollection services,
            IConfiguration configuration,
            IHostEnvironment environment)
        {
            #region CONFIG

            var connectionString = configuration["IdentityTest"]
                                   ?? throw new InvalidOperationException(
                                       "Connection string 'IdentityTest' was not found.");

            services.AddDbContext<TicketAndNotificationDbContext>(options => {
                options.UseMySQL(connectionString);
                options.EnableThreadSafetyChecks();

                if (environment.IsDevelopment())
                {
                    options.EnableDetailedErrors()
                        .EnableSensitiveDataLogging()
                        .LogTo(Console.WriteLine, LogLevel.Information);
                }
            });

            #endregion

            #region CACHE

            services.AddSharedHybridCache();
            services.AddSharedRabbitMq(configuration);
            services.AddHttpClient();
            services.AddHostedService<InvoicePaymentEmailWorker>();

            #endregion

            #region LOGGING

            services.AddSingleton<ILogPool, LogPool>();

            #endregion

            #region SIGNALR

            services.AddSignalR().AddJsonProtocol(options =>
                options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
            services.AddScoped<INotificationRealtimePublisher, SignalRNotificationPublisher>();

            #endregion

            #region REPOSITORY

            services.AddScoped<IUnitOfWork, EfTicketAndNotificationUnitOfWork>();
            services.AddScoped<ITicketRepository, TicketRepository>();
            services.AddScoped<ITicketMediaRepository, TicketMediaRepository>();
            services.AddScoped<INotificationRepository, NotificationRepository>();
            services.AddScoped<INotificationRecipientRepository, NotificationRecipientRepository>();

            #endregion

            return services;
        }
    }
}
