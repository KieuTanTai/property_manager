namespace Gateway.Authorization
{
    internal static class RequestHttpMethods
    {
        public static bool IsRead(string method)
        {
            return HttpMethods.IsGet(method) || HttpMethods.IsHead(method);
        }
    }
}
