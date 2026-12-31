using Identity.Infrastructure.Credentials;
using Identity.Infrastructure.Credentials.Models;
using Identity.Infrastructure.Authorization;
using Identity.Infrastructure.Persistence.DbContext;
using Identity.Infrastructure.Repository;
using Identity.Infrastructure.Repository.AccountRepository;
using Identity.Infrastructure.Repository.PermissionRepository;
using Identity.Infrastructure.Repository.RoleRepository;
using Identity.Infrastructure.Repository.UserProfileRepository;
using Identity.Interfaces.Credentials;
using Identity.Interfaces.IRepository;
using Identity.Models.Permission;
using Identity.Models.Role;
using Microsoft.EntityFrameworkCore;
using Shared.Interfaces;
using Shared.Logging;

namespace Identity.Infrastructure.DIContainer
{
    public static class CollectionIdentityInfrastructure
    {
        public static IServiceCollection AddIdentityInfrastructureCollection(this IServiceCollection services,
            IConfiguration configuration, IHostEnvironment environment)
        {
            #region CONFIG

            var connectionString = configuration["IdentityTest"]
                                   ?? throw new InvalidOperationException(
                                       "Connection string 'IdentityTest' was not found.");

            services.AddDbContext<IdentityDbContext>(options => {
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

            services.AddHybridCache();

            #endregion

            #region JWT

            services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
            services.AddSingleton<IJwtTokenService, JwtTokenService>();
            services.AddSingleton<RsaSigningKeyRotationService>();
            services.AddSingleton<IRsaSigningKeyProvider>(provider =>
                provider.GetRequiredService<RsaSigningKeyRotationService>());
            services.AddHostedService(provider =>
                provider.GetRequiredService<RsaSigningKeyRotationService>());
            services.AddSingleton<IJwtAccessTokenValidator, JwtAccessTokenValidator>();
            services.AddSingleton<AuthorizationCodeSet>();
            services.AddHostedService<AuthorizationCodeSetInitializer>();
            services.AddHttpClient<IGoogleIdentityTokenValidator, GoogleIdentityTokenValidator>();

            #endregion

            #region LOGGING

            services.AddSingleton<ILogPool, LogPool>();

            #endregion

            #region REPOSITORY

            services.AddScoped<IUnitOfWork, EfIdentityUnitOfWork>();
            services.AddScoped<IAccountRepository, AccountRepository>();
            services.AddScoped<IBaseAuthorizationRepository<RoleModel, string, Guid>, RoleRepository>();
            services.AddScoped<IBaseAuthorizationRepository<PermissionModel, string, Guid>, PermissionRepository>();
            services.AddScoped<IAccountAdditionalPermissionRepository, AccountAdditionalPermissionRepository>();
            services.AddScoped<IAccountRoleRepository, AccountRoleRepository>();
            services.AddScoped<IRolePermissionRepository, RolePermissionRepository>();
            services.AddScoped<IUserProfileRepository, UserProfileRepository>();

            #endregion

            return services;
        }
    }
}
