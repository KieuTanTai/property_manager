using Identity.Application;
using Identity.Interfaces;
using Identity.Interfaces.Credentials;
using Identity.Interfaces.IApplication;
using Identity.Interfaces.IRepository;
using Identity.Models.Account;
using Identity.Models.Profile;
using Identity.Models.Role;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Moq;
using Shared.Interfaces;
using Shared.Logging;
using Shared.Persistence.Record.Auth;

namespace UnitTestBackend;

[TestFixture]
public sealed class IdentityApplicationTests
{
    private Mock<IUnitOfWork> _unitOfWork = null!;
    private Mock<IAccountRepository> _accounts = null!;
    private Mock<IIdentityHelper<AccountModel>> _helper = null!;
    private Mock<IMappingHelper> _mapper = null!;
    private Mock<IJwtTokenService> _tokens = null!;
    private AccountApplication _sut = null!;

    [SetUp]
    public void SetUp()
    {
        _unitOfWork = new Mock<IUnitOfWork>();
        _accounts = new Mock<IAccountRepository>();
        _helper = new Mock<IIdentityHelper<AccountModel>>();
        _mapper = new Mock<IMappingHelper>();
        _tokens = new Mock<IJwtTokenService>();
        _unitOfWork.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        _accounts.Setup(x => x.GetAccountByEmailAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync((AccountModel?)null!);
        _accounts.Setup(x => x.GetTrackedAccountByEmailAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync((string email, CancellationToken _) => new AccountModel(Guid.NewGuid(), email, "hash", true));
        _accounts.Setup(x => x.GetAccountAndNavigationByEmailAsync(It.IsAny<string>(), It.IsAny<bool>(), It.IsAny<bool>(), It.IsAny<bool>(), It.IsAny<CancellationToken>())).ReturnsAsync((string email, bool _, bool _, bool _, CancellationToken _) => new AccountModel(Guid.NewGuid(), email, "hash", true));
        _helper.Setup(x => x.GetHashPassword(It.IsAny<AccountModel>(), It.IsAny<string>())).Returns("hashed");
        _helper.Setup(x => x.VerifyPassword(It.IsAny<AccountModel>(), It.IsAny<string>(), It.IsAny<string>())).Returns(true);
        _mapper.Setup(x => x.MappingAuthResult(It.IsAny<AccountModel>())).Returns((AccountModel a) => new RecordAuthResponse(a.AccountId, a.AccountEmail, a.AccountIsActive, [], [], [], a.AccountCreatedAt, a.AccountUpdatedAt));
        _tokens.Setup(x => x.GenerateAccessToken(It.IsAny<RecordAuthResponse>())).Returns("access-token");
        var noop = new Mock<ILogPool>();
        _sut = new AccountApplication(_unitOfWork.Object, _accounts.Object, Mock.Of<IAccountRoleRepository>(), Mock.Of<IAuthorizationApplication>(), _helper.Object, _mapper.Object, Mock.Of<IGoogleIdentityTokenValidator>(), _tokens.Object, new MemoryCache(new MemoryCacheOptions()), Mock.Of<ILogger<AccountApplication>>(), noop.Object);
    }

    [Test]
    public async Task RegisterAsync_HashesPasswordAndPersistsAccount()
    {
        AccountModel? saved = null;
        _accounts.Setup(x => x.AddAsync(It.IsAny<AccountModel>(), It.IsAny<CancellationToken>())).Callback<AccountModel, CancellationToken>((a, _) => saved = a).Returns(Task.CompletedTask);
        var account = await _sut.RegisterAsync("a@example.com", "plain");
        Assert.That(account, Is.SameAs(saved));
        Assert.That(account.AccountPassword, Is.EqualTo("hashed"));
        _unitOfWork.Verify(x => x.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Test]
    public void RegisterAsync_RejectsDuplicateEmail()
    {
        _accounts.Setup(x => x.GetAccountByEmailAsync("a@example.com", It.IsAny<CancellationToken>())).ReturnsAsync(new AccountModel(Guid.NewGuid(), "a@example.com", "hash", true));
        Assert.ThrowsAsync<ArgumentException>(() => _sut.RegisterAsync("a@example.com", "plain"));
    }

    [Test]
    public void RegisterAsync_RejectsWhenPersistenceWritesNothing()
    {
        _unitOfWork.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(0);
        Assert.ThrowsAsync<InvalidOperationException>(() => _sut.RegisterAsync("a@example.com", "plain"));
    }

    [Test]
    public async Task LoginAsync_ReturnsTokenForValidCredentials()
    {
        var response = await _sut.LoginAsync("a@example.com", "plain");
        Assert.That(response.AccessToken, Is.EqualTo("access-token"));
        Assert.That(response.HasPassword, Is.True);
        _tokens.Verify(x => x.GenerateAccessToken(It.IsAny<RecordAuthResponse>()), Times.Once);
    }

    [TestCase(false, "Account is not active.")]
    [TestCase(true, "Account password is invalid.")]
    public void LoginAsync_RejectsInactiveOrBadPassword(bool active, string expected)
    {
        var account = new AccountModel(Guid.NewGuid(), "a@example.com", "hash", active);
        _accounts.Setup(x => x.GetAccountAndNavigationByEmailAsync(It.IsAny<string>(), true, true, true, It.IsAny<CancellationToken>())).ReturnsAsync(account);
        if (active) _helper.Setup(x => x.VerifyPassword(account, "bad", "hash")).Returns(false);
        Assert.That(Assert.ThrowsAsync<InvalidOperationException>(() => _sut.LoginAsync("a@example.com", active ? "bad" : "plain"))!.Message, Is.EqualTo(expected));
    }

    [Test]
    public async Task ChangePassword_UpdatesHash()
    {
        var affected = await _sut.ChangePasswordAsync("a@example.com", "old", "new");
        Assert.That(affected, Is.EqualTo(1));
        _accounts.Verify(x => x.UpdateAsync(It.Is<AccountModel>(a => a.AccountPassword == "hashed"), It.IsAny<CancellationToken>()), Times.Once);
    }

    [TestCase(null, "Current password is required.")]
    [TestCase("wrong", "Current password is incorrect.")]
    public void ChangePassword_RejectsInvalidOldPassword(string? oldPassword, string expected)
    {
        _helper.Setup(x => x.VerifyPassword(It.IsAny<AccountModel>(), It.IsAny<string>(), It.IsAny<string>())).Returns(false);
        Assert.That(Assert.ThrowsAsync<InvalidOperationException>(() => _sut.ChangePasswordAsync("a@example.com", oldPassword, "new"))!.Message, Is.EqualTo(expected));
    }

    [Test]
    public async Task InactiveAccount_ChangesActiveState()
    {
        Assert.That(await _sut.InactiveAccountAsync("a@example.com", "plain"), Is.EqualTo(1));
        _accounts.Verify(x => x.UpdateAsync(It.Is<AccountModel>(a => !a.AccountIsActive), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Test]
    public async Task GetAccountByEmail_CachesReadResult()
    {
        var account = new AccountModel(Guid.NewGuid(), "a@example.com", "hash", true);
        _accounts.Setup(x => x.GetAccountAndNavigationByEmailAsync("a@example.com", true, true, true, It.IsAny<CancellationToken>())).ReturnsAsync(account);
        Assert.That(await _sut.GetAccountByEmailAsync("a@example.com"), Is.SameAs(account));
        Assert.That(await _sut.GetAccountByEmailAsync("a@example.com"), Is.SameAs(account));
        _accounts.Verify(x => x.GetAccountAndNavigationByEmailAsync("a@example.com", true, true, true, It.IsAny<CancellationToken>()), Times.Once);
    }
}

[TestFixture]
public sealed class UserProfileApplicationTests
{
    [Test]
    public async Task CreateBaseProfile_SavesAndCanBeReadFromCache()
    {
        var repo = new Mock<IUserProfileRepository>();
        var uow = new Mock<IUnitOfWork>();
        uow.Setup(x => x.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);
        var sut = new UserProfileApplication(uow.Object, repo.Object, new MemoryCache(new MemoryCacheOptions()), Mock.Of<ILogger<UserProfileApplication>>(), Mock.Of<ILogPool>());
        var profile = await sut.CreateBaseProfileInfoAsync("identity1234", Guid.NewGuid());
        Assert.That(await sut.GetProfileInfoAsync(profile.UserProfileAccountId), Is.SameAs(profile));
        repo.Verify(x => x.AddAsync(It.IsAny<UserProfileModel>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Test]
    public void GetProfileInfo_ThrowsWhenMissing()
    {
        var repo = new Mock<IUserProfileRepository>();
        repo.Setup(x => x.GetByIdAsync("missing", It.IsAny<CancellationToken>())).ReturnsAsync((UserProfileModel?)null);
        var sut = new UserProfileApplication(Mock.Of<IUnitOfWork>(), repo.Object, new MemoryCache(new MemoryCacheOptions()), Mock.Of<ILogger<UserProfileApplication>>(), Mock.Of<ILogPool>());
        Assert.ThrowsAsync<InvalidOperationException>(() => sut.GetProfileInfoAsync("missing"));
    }
}
