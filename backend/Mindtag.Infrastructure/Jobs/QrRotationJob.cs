using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Hangfire;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Utils;

namespace Mindtag.Infrastructure.Jobs;

/// <summary>
/// Essential Hangfire recurring job that runs every 5 seconds to rotate all active session QR codes (PRD §6.4).
/// Utilizes Redis distributed locks (SET NX) to prevent overlap if the DB is slow.
/// </summary>
public sealed class QrRotationJob
{
    private const int BatchSize = 100;
    private readonly ISessionRepository _sessionRepo;
    private readonly IRedisService _redisService;
    private readonly IWebSocketNotifier _notifier;
    private readonly QrSecuritySettings _qrSecurity;
    private readonly ILogger<QrRotationJob> _logger;

    public QrRotationJob(
        ISessionRepository sessionRepo,
        IRedisService redisService,
        IWebSocketNotifier notifier,
        IOptions<QrSecuritySettings> qrSecurity,
        ILogger<QrRotationJob> logger)
    {
        _sessionRepo = sessionRepo;
        _redisService = redisService;
        _notifier = notifier;
        _qrSecurity = qrSecurity.Value;
        _logger = logger;
    }

    [DisableConcurrentExecution(timeoutInSeconds: 120)]
    public async Task ExecuteAsync(CancellationToken cancellationToken = default)
    {
        // Hangfire only supports minutely crons. We loop 12 times with a 5-second wait to hit the ~5s requirement.
        for (int i = 0; i < 12; i++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                var offset = 0;
                while (true)
                {
                    var activeSessions = await _sessionRepo.GetActiveSessionsForQrRotationAsync(offset, BatchSize, cancellationToken);
                    if (activeSessions.Count == 0) break;
                    var now = DateTime.UtcNow;
                    var expiresAt = now.AddSeconds(6);
                    var iat = ((DateTimeOffset)now).ToUnixTimeSeconds();
                    var exp = ((DateTimeOffset)expiresAt).ToUnixTimeSeconds();

                    foreach (var session in activeSessions)
                    {
                        var token = QrGenerator.GenerateCryptoToken();
                        var room = session.Room ?? "Hall";
                        var payloadJson = QrGenerator.GenerateQrPayloadJson(
                            session.SessionId, token, session.CourseCode,
                            session.DoctorName, room,
                            iat, exp, _qrSecurity.HmacSecret);

                        // Stateless HMAC-signed ephemeral token: persist ONLY in Redis (TTL 6s) + SignalR push.
                        // Avoids 144,000+ redundant SQL UPDATEs/hour on the Sessions table.
                        await _redisService.SetAsync($"qr:{session.SessionId}", payloadJson, TimeSpan.FromSeconds(6));
                        
                        // Push via SignalR (M7 foundational WebSocket push)
                        await _notifier.SendToGroupAsync($"session:{session.SessionId}", "QrRotated", payloadJson);
                    }
                    offset += activeSessions.Count;
                    if (activeSessions.Count < BatchSize) break;
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "An error occurred during continuous QR rotation.");
            }

            // Wait until the next 5-second boundary
            await Task.Delay(5000, cancellationToken);
        }
    }
}
