using Microsoft.EntityFrameworkCore;
using Premise.Infrastructure.Options;
using Premise.Infrastructure.Persistence.DbContext;
using Premise.Infrastructure.Repository;
using Premise.Infrastructure.Repository.PremiseRepository;
using Premise.Infrastructure.Services;
using Premise.Interfaces.IRepository.BusinessType;
using Premise.Interfaces.IRepository.Location;
using Premise.Interfaces.IRepository.Premise;
using Premise.Interfaces.IRepository.Product;
using Premise.Interfaces.Services;
using Shared.DIContainer;
using Shared.Interfaces;
using Shared.Logging;

namespace Premise.Infrastructure.DIContainer
{
    public static class CollectionPremiseInfrastructure
    {
        public static IServiceCollection AddPremiseInfrastructureCollection(this IServiceCollection services,
            IConfiguration configuration, IHostEnvironment environment)
        {
            #region CONFIG

            var connectionString = configuration["IdentityTest"]
                                   ?? throw new InvalidOperationException(
                                       "Connection string 'IdentityTest' was not found.");

            services.AddDbContext<PremiseDbContext>(options => {
                options.UseMySQL(connectionString);

                // options.EnableServiceProviderCaching();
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

            services.AddSharedHybridCache(configuration);

            #endregion

            #region LOGGING

            services.AddSingleton<ILogPool, LogPool>();
            services.AddOptions<InternalApiOptions>()
                .Bind(configuration.GetSection(InternalApiOptions.SectionName))
                .Configure(options => options.Key =
                    Environment.GetEnvironmentVariable("INTERNAL_GATEWAY_API_KEY") ?? options.Key);
            services.AddOptions<ChatbotCacheOptions>()
                .Bind(configuration.GetSection(ChatbotCacheOptions.SectionName));
            services.AddHttpClient<IChatbotPremiseCacheInvalidator, ChatbotPremiseCacheInvalidator>(client =>
                client.Timeout = TimeSpan.FromSeconds(5));

            #endregion

            #region REPOSITORY

            services.AddScoped<IUnitOfWork, EfPremiseUnitOfWork>();
            services.AddScoped<ILocationRepository, LocationRepository>();
            services.AddScoped<IPremiseRepository, PremiseRepository>();
            services.AddScoped<IPremiseMediaRepository, PremiseMediaRepository>();
            services.AddScoped<IBusinessTypeRepository, BusinessTypeRepository>();
            services.AddScoped<IPremiseBusinessTypeRepository, PremiseBusinessTypeRepository>();
            services.AddScoped<IRentedPremiseRepository, RentedPremiseRepository>();
            services.AddScoped<IWhitelistProductRepository, WhitelistProductRepository>();
            services.AddScoped<IProductBusinessTypeRepository, ProductBusinessTypeRepository>();

            #endregion

            return services;
        }
    }
}
