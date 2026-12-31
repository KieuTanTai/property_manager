using System.Text.Json.Serialization;
using Gateway.Infrastructure.DIContainer;
using Gateway.Middleware;

var builder = WebApplication.CreateBuilder(args);

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
                     ?? ["http://localhost:8443", "https://localhost:8443", "https://property-manager.amplify.app"];
builder.Services.AddCors(options => options.AddPolicy("Frontend", policy =>
    policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));
if (builder.Environment.IsDevelopment())
{
    builder.Services.AddOpenApi();
    builder.Services.AddSwaggerGen();
}

builder.Services.AddHttpContextAccessor();
builder.Services.AddProxyMapping(builder.Environment);
builder.Services.AddGatewayCollection(builder.Configuration, builder.Environment);
builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new { status = "ok" }));

// TLS terminates at the AWS load balancer in production. The load balancer must enforce HTTPS.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseRouting();
app.UseCors("Frontend");
app.UseMiddleware<RequestDeadlineMiddleware>();
app.UseWebSockets();
app.UseRateLimiter();
app.UseMiddleware<IdentityTokenAuthorizationMiddleware>();
app.UseMiddleware<NotificationHubProxyMiddleware>();
app.MapControllers();
app.Run();
