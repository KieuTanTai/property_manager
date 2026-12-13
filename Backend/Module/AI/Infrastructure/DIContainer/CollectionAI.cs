using System.Text.Json;
using AI.Application;
using AI.Application.Options;
using AI.Application.Services;
using AI.Infrastructure.Options;
using AI.Infrastructure.Persistence.DbContext;
using AI.Infrastructure.Repository;
using AI.Infrastructure.Services;
using AI.Interfaces.IApplication;
using AI.Interfaces.IRepository;
using AI.Interfaces.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Shared.Logging;

namespace AI.Infrastructure.DIContainer
{
    public static class CollectionAi
    {
        public static IServiceCollection AddAiCollection(this IServiceCollection services,
            IConfiguration configuration)
        {
            var chatbotConnectionString = configuration["ChatbotDatabase"]
                                          ?? BuildChatbotConnectionString(configuration);
            services.AddDbContext<AiDbContext>(options => options.UseMySQL(chatbotConnectionString));

            var premiseConnectionString = configuration["PremiseDatabase"]
                                          ?? Environment.GetEnvironmentVariable("PREMISE_DATABASE");
            if (string.IsNullOrWhiteSpace(premiseConnectionString))
            {
                throw new InvalidOperationException("Configure PremiseDatabase to connect to the premises database.");
            }
            services.AddDbContextFactory<PremiseDbContext>(options => options.UseMySQL(premiseConnectionString));

            var internalApiKey = Environment.GetEnvironmentVariable("INTERNAL_GATEWAY_API_KEY")
                                 ?? configuration[$"{InternalApiOptions.SectionName}:Key"]
                                 ?? string.Empty;
            services.AddOptions<InternalApiOptions>()
                .Bind(configuration.GetSection(InternalApiOptions.SectionName))
                .Configure(options => options.Key = internalApiKey);

            services.AddOptions<GeminiOptions>()
                .Bind(configuration.GetSection(GeminiOptions.SectionName))
                .Validate(options => !string.IsNullOrWhiteSpace(options.ApiKey),
                    "Gemini:ApiKey must be configured.")
                .Validate(options => !string.IsNullOrWhiteSpace(options.Model),
                    "Gemini:Model must be configured.")
                .Validate(options => !string.IsNullOrWhiteSpace(options.EmbeddingModel),
                    "Gemini:EmbeddingModel must be configured.")
                .Validate(options => options.TimeoutSeconds > 0,
                    "Gemini:TimeoutSeconds must be greater than zero.")
                .ValidateOnStart();
            services.AddOptions<PremiseCacheOptions>()
                .Bind(configuration.GetSection(PremiseCacheOptions.SectionName));
            services.Configure<MessageBatchOptions>(configuration);

            services.AddOptions<IdentityAuthorizationOptions>()
                .Bind(configuration.GetSection(IdentityAuthorizationOptions.SectionName))
                .Configure(options =>
                {
                    options.AuthorizeUrl = Environment.GetEnvironmentVariable("IDENTITY_INTERNAL_AUTHORIZATION_URL")
                                           ?? options.AuthorizeUrl;
                    options.ApiKey = internalApiKey;
                    options.SkipTlsValidation = options.SkipTlsValidation
                                                || Environment.GetEnvironmentVariable("IDENTITY_TLS_SKIP_VERIFY") == "1";
                });

            services.AddControllers()
                .AddJsonOptions(options =>
                    options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower);
            services.AddEndpointsApiExplorer();
            services.AddSwaggerGen();
            services.AddSingleton<ILogPool, LogPool>();

            services.AddScoped<IChatRepository, ChatRepository>();
            services.AddSingleton<IPremiseRepository, PremiseRepository>();
            services.AddSingleton<ChatMessageBatcher>();
            services.AddSingleton<IChatMessageBatcher>(provider =>
                provider.GetRequiredService<ChatMessageBatcher>());
            services.AddHostedService(provider => provider.GetRequiredService<ChatMessageBatcher>());
            services.AddScoped<IChatApplication, ChatApplication>();
            services.AddSingleton<IPremiseConsultationService, PremiseConsultationService>();

            var geminiTimeout = Math.Max(1, configuration.GetValue("Gemini:TimeoutSeconds", 60));
            services.AddHttpClient<IGeminiClient, GeminiClient>(client =>
                client.Timeout = TimeSpan.FromSeconds(geminiTimeout));
            services.AddHttpClient<IIdentityAccountResolver, IdentityAccountResolver>()
                .ConfigurePrimaryHttpMessageHandler(serviceProvider =>
                {
                    var identityOptions = serviceProvider
                        .GetRequiredService<IOptions<IdentityAuthorizationOptions>>().Value;
                    var handler = new HttpClientHandler();
                    if (identityOptions.SkipTlsValidation)
                    {
                        handler.ServerCertificateCustomValidationCallback =
                            HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
                    }
                    return handler;
                });

            return services;
        }

        public static WebApplication UseAiCollection(this WebApplication app)
        {
            if (app.Environment.IsDevelopment())
            {
                app.UseSwagger();
                app.UseSwaggerUI();
            }

            app.Use(async (context, next) =>
            {
                try
                {
                    await next();
                }
                finally
                {
                    await context.RequestServices.GetRequiredService<ILogPool>()
                        .FlushAsync("AI", "HTTP", CancellationToken.None);
                }
            });

            app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
            app.MapControllers();
            return app;
        }

        private static string BuildChatbotConnectionString(IConfiguration configuration)
        {
            var host = Environment.GetEnvironmentVariable("DB_HOST") ?? configuration["DB_HOST"] ?? "127.0.0.1";
            var port = Environment.GetEnvironmentVariable("DB_PORT") ?? configuration["DB_PORT"] ?? "3306";
            var database = Environment.GetEnvironmentVariable("DB_NAME") ?? configuration["DB_NAME"] ?? "py_smartdocs";
            var user = Environment.GetEnvironmentVariable("DB_USER") ?? configuration["DB_USER"] ?? "root";
            var password = Environment.GetEnvironmentVariable("DB_PASSWORD") ?? configuration["DB_PASSWORD"] ?? string.Empty;
            if (string.IsNullOrWhiteSpace(password))
            {
                throw new InvalidOperationException(
                    "Configure ChatbotDatabase or provide DB_PASSWORD for the chatbot database connection.");
            }

            return $"Server={host};Port={port};Database={database};User={user};Password={password};Character Set=utf8mb4";
        }
    }
}
