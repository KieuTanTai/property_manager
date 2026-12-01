using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Identity.Infrastructure.Credentials.Models;
using Identity.Interfaces.Credentials;
using Microsoft.Extensions.Options;
using Shared.Persistence.Record.Auth;

namespace Identity.Infrastructure.Credentials
{
    public sealed class JwtTokenService(
        IOptions<JwtOptions> options,
        IRsaSigningKeyProvider signingKeyProvider) : IJwtTokenService
    {
        private readonly JwtOptions _options = options.Value;

        private readonly IRsaSigningKeyProvider _signingKeyProvider = signingKeyProvider;

        public string GenerateAccessToken(RecordAuthResponse account)
        {
            var now = DateTime.UtcNow;
            var key = _signingKeyProvider.GetCurrentSigningKey();
            List<Claim> claims =
            [
                new(JwtRegisteredClaimNames.Sub, account.AccountId.ToString()),
                new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
                new(JwtRegisteredClaimNames.Iat, new DateTimeOffset(now).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture), ClaimValueTypes.Integer64),
                new("version", _options.Version.ToString(CultureInfo.InvariantCulture), ClaimValueTypes.Integer32),
                .. account.RoleCodes.Select(role => new Claim("roles", role)),
                .. account.RolePermissionCodes
                    .Concat(account.AdditionalPermissionCodes)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Select(permission => new Claim("permissions", permission))

            ];

            var token = new JwtSecurityToken(
                _options.Issuer,
                _options.Audience,
                claims,
                now,
                now.AddHours(_options.ExpirationHours),
                key.SigningCredentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}