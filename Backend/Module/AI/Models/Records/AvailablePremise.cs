namespace AI.Models.Records
{
    public sealed record AvailablePremise(
        Guid Id,
        string Name,
        int Floor,
        int Position,
        string Area,
        decimal BasePrice,
        string? Location,
        string? Description,
        IReadOnlyList<string> Media);
}
