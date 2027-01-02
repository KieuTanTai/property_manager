namespace Identity.Infrastructure.Authorization
{
    public sealed class AuthorizationCodeSet
    {
        private readonly Lock _sync = new();

        private HashSet<string> _roleCodes = new(StringComparer.OrdinalIgnoreCase);

        private HashSet<string> _permissionCodes = new(StringComparer.OrdinalIgnoreCase);

        public void Initialize(IEnumerable<string> roleCodes, IEnumerable<string> permissionCodes)
        {
            lock (_sync)
            {
                _roleCodes = Normalize(roleCodes);
                _permissionCodes = Normalize(permissionCodes);
            }
        }

        public bool ContainsRole(string? code)
        {
            lock (_sync)
            {
                return !string.IsNullOrWhiteSpace(code) && _roleCodes.Contains(code.Trim());
            }
        }

        public bool ContainsPermission(string? code)
        {
            lock (_sync)
            {
                return !string.IsNullOrWhiteSpace(code) && _permissionCodes.Contains(code.Trim());
            }
        }

        public bool ContainsAllClaims(IEnumerable<string> roleCodes, IEnumerable<string> permissionCodes)
        {
            lock (_sync)
            {
                return roleCodes.All(code => _roleCodes.Contains(code))
                       && permissionCodes.All(code => _permissionCodes.Contains(code));
            }
        }

        public IReadOnlySet<string> GetRoleCodesSnapshot()
        {
            lock (_sync)
            {
                return new HashSet<string>(_roleCodes, StringComparer.OrdinalIgnoreCase);
            }
        }

        public IReadOnlySet<string> GetPermissionCodesSnapshot()
        {
            lock (_sync)
            {
                return new HashSet<string>(_permissionCodes, StringComparer.OrdinalIgnoreCase);
            }
        }

        public void AddRole(string code)
        {
            if (string.IsNullOrWhiteSpace(code))
            {
                return;
            }

            lock (_sync)
            {
                _roleCodes.Add(code.Trim());
            }
        }

        public void RemoveRole(string code)
        {
            lock (_sync)
            {
                _roleCodes.Remove(code);
            }
        }

        public void AddPermission(string code)
        {
            if (string.IsNullOrWhiteSpace(code))
            {
                return;
            }

            lock (_sync)
            {
                _permissionCodes.Add(code.Trim());
            }
        }

        public void RemovePermission(string code)
        {
            lock (_sync)
            {
                _permissionCodes.Remove(code);
            }
        }

        private static HashSet<string> Normalize(IEnumerable<string> codes)
        {
            return codes
                .Where(code => !string.IsNullOrWhiteSpace(code))
                .Select(code => code.Trim())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
        }
    }
}
