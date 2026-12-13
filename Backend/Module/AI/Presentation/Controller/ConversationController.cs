using AI.Application;
using AI.Application.Exceptions;
using AI.Application.Records;
using AI.Interfaces.IApplication;
using AI.Interfaces.Services;
using AI.Presentation.Records;
using Microsoft.AspNetCore.Mvc;

namespace AI.Presentation.Controller
{
    [ApiController]
    [Route("api/conversations")]
    [Route("chatbot-api/api/conversations")]
    public sealed class ConversationController(
    IChatApplication chatApplication,
        IIdentityAccountResolver accountResolver) : ControllerBase
    {
        private readonly IChatApplication _chatApplication = chatApplication;
        private readonly IIdentityAccountResolver _accountResolver = accountResolver;

        [HttpGet]
        public async Task<IActionResult> GetConversations(CancellationToken cancellationToken)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            return error ?? Ok(await _chatApplication.GetConversationsAsync(accountId!, cancellationToken));
        }

        [HttpPost]
        public async Task<IActionResult> CreateConversation([FromBody] CreateConversationRequest? request,
            CancellationToken cancellationToken)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            if (error is not null)
            {
                return error;
            }
            var response = await _chatApplication.CreateConversationAsync(accountId!, request?.Title, cancellationToken);
            return StatusCode(StatusCodes.Status201Created, response);
        }

        [HttpGet("{conversationId:int}")]
        public async Task<IActionResult> GetConversation(int conversationId, CancellationToken cancellationToken)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            if (error is not null)
            {
                return error;
            }
            var conversation = await _chatApplication.GetConversationAsync(conversationId, accountId!, cancellationToken);
            return conversation is null ? NotFound(new { error = "Conversation not found" }) : Ok(conversation);
        }

        [HttpGet("{conversationId:int}/status")]
        public async Task<IActionResult> GetConversationStatus(int conversationId, CancellationToken cancellationToken)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            if (error is not null)
            {
                return error;
            }
            var status = await _chatApplication.GetConversationStatusAsync(conversationId, accountId!, cancellationToken);
            return status is null ? NotFound(new { error = "Conversation not found" }) : Ok(status);
        }

        [HttpGet("{conversationId:int}/messages")]
        public async Task<IActionResult> GetMessages(int conversationId, [FromQuery] int limit = 50,
            [FromQuery] int offset = 0, CancellationToken cancellationToken = default)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            if (error is not null)
            {
                return error;
            }
            var messages = await _chatApplication.GetMessagesAsync(
                conversationId, accountId!, limit, offset, cancellationToken);
            return messages is null ? NotFound(new { error = "Conversation not found" }) : Ok(messages);
        }

        [HttpPost("{conversationId:int}/messages")]
        public async Task<IActionResult> SendMessage(int conversationId, [FromBody] SendMessageRequest request,
            CancellationToken cancellationToken)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            if (error is not null)
            {
                return error;
            }

            try
            {
                var result = await _chatApplication.SendMessageAsync(conversationId, accountId!,
                new SendMessageCommand(request.UserInput, request.Content), cancellationToken);
                return Ok(result);
            }
            catch (ChatRequestException exception)
            {
                return StatusCode(exception.StatusCode, new { code = exception.Code, error = exception.Message });
            }
        }

        [HttpPost("flush")]
        public async Task<IActionResult> FlushPendingMessages(CancellationToken cancellationToken)
        {
            var (accountId, error) = await ResolveAccountAsync(cancellationToken);
            if (error is not null)
            {
                return error;
            }

            await _chatApplication.FlushPendingMessagesAsync(accountId!, cancellationToken);
            return NoContent();
        }

        private async Task<(string? AccountId, IActionResult? Error)> ResolveAccountAsync(
            CancellationToken cancellationToken)
        {
            var resolution = await _accountResolver.ResolveAsync(Request.Headers.Authorization, cancellationToken);
            if (resolution.IsSuccess)
            {
                return (resolution.AccountId, null);
            }
            return (null, StatusCode(resolution.ErrorStatus ?? StatusCodes.Status503ServiceUnavailable,
                new { code = resolution.ErrorCode ?? "AUTHENTICATION_UNAVAILABLE", error = resolution.ErrorMessage }));
        }
    }
}
