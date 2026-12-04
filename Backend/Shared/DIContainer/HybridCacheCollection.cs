using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Shared.Caching;
using Shared.Interfaces.Caching;

namespace Shared.DIContainer
{
    public static class HybridCacheCollection
    {
        public static IServiceCollection AddSharedHybridCache(this IServiceCollection services)
        {
            services.AddHybridCache();

            services.TryAddSingleton(typeof(IBaseCacheService<>), typeof(BaseCacheService<>));
            return services;
        }
    }
}
