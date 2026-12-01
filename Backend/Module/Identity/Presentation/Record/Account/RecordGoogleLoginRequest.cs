using System.ComponentModel.DataAnnotations;

namespace Identity.Presentation.Record.Account
{
    public sealed record RecordGoogleLoginRequest([Required] string Credential);
}
