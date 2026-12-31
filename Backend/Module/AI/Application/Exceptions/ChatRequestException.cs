namespace AI.Application.Exceptions
{
    public sealed class ChatRequestException(int statusCode, string code, string message, Exception? innerException = null)
        : Exception(message, innerException)
    {
        public int StatusCode { get; set; } = statusCode;
        public string Code { get; set; } = code;
    }
}
