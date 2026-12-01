using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Shared.Presentation.Controller
{
    public static class ApiExceptionResponse
    {
        public static ContentResult FromException(Exception exception)
        {
            var (statusCode, code, message) = Describe(exception);
            return new ContentResult
            {
                StatusCode = statusCode,
                ContentType = "text/plain; charset=utf-8",
                Content = $"{code}: {message}"
            };
        }

        public static async Task WriteAsync(HttpContext context, Exception exception)
        {
            var (statusCode, code, message) = Describe(exception);
            context.Response.StatusCode = statusCode;
            context.Response.ContentType = "text/plain; charset=utf-8";
            await context.Response.WriteAsync($"{code}: {message}", context.RequestAborted);
        }

        private static (int StatusCode, string Code, string Message) Describe(Exception exception)
        {
            return exception switch
            {
                OperationCanceledException => (StatusCodes.Status408RequestTimeout, "REQUEST_CANCELLED", "The request was cancelled."),
                HttpRequestException => (StatusCodes.Status503ServiceUnavailable, "DEPENDENCY_UNAVAILABLE", "A required service is temporarily unavailable."),
                UnauthorizedAccessException => (StatusCodes.Status403Forbidden, "FORBIDDEN", "You are not allowed to perform this action."),
                KeyNotFoundException or FileNotFoundException => (StatusCodes.Status404NotFound, "RESOURCE_NOT_FOUND", "The requested resource was not found."),
                ArgumentException => (StatusCodes.Status400BadRequest, "INVALID_REQUEST", "The request contains invalid data."),
                InvalidOperationException => (StatusCodes.Status409Conflict, "OPERATION_CONFLICT", "The request conflicts with the current state."),
                _ => (StatusCodes.Status500InternalServerError, "INTERNAL_SERVER_ERROR", "An unexpected error occurred. Please try again later.")
            };
        }
    }
}
