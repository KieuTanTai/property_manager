using AI.Infrastructure.DIContainer;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddAiCollection(builder.Configuration);

var app = builder.Build();
app.UseAiCollection();
app.Run();
