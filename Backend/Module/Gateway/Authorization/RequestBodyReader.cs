using System.Text.Json;

namespace Gateway.Authorization
{
    internal static class RequestBodyReader
    {
        public static async Task<JsonDocument?> ReadJsonAsync(HttpRequest request)
        {
            request.EnableBuffering();
            try
            {
                var document = await JsonDocument.ParseAsync(request.Body,
                    cancellationToken: request.HttpContext.RequestAborted);
                request.Body.Position = 0;
                return document;
            }
            catch (JsonException)
            {
                request.Body.Position = 0;
                return null;
            }
        }

        public static bool TryGetStringProperty(JsonElement element, string propertyName, out string? value)
        {
            if (element.ValueKind != JsonValueKind.Object)
            {
                value = null;
                return false;
            }

            foreach (var property in element.EnumerateObject().Where(property => property.Name.Equals(propertyName, StringComparison.OrdinalIgnoreCase)
                                                                                 && property.Value.ValueKind == JsonValueKind.String))
            {
                value = property.Value.GetString();
                return true;
            }

            value = null;
            return false;
        }
    }
}
