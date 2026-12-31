namespace AI.Interfaces.Services.Records
{
    public sealed record AccountResolution(string? AccountId, int? ErrorStatus = null, string? ErrorCode = null,
        string? ErrorMessage = null)
    {
        public bool IsSuccess
        {
            get => AccountId is not null;
            set => throw new NotImplementedException();
        }
    }
}
