using System.Diagnostics;

namespace DuThuyenVietAPI.Services;

/// <summary>
/// Tự động bật/tắt Cloudflare Tunnel đồng bộ với vòng đời ứng dụng (bấm Run/F5 trong Visual Studio là online, bấm Stop là tắt).
/// Cấu hình chỉ đọc từ appsettings.Secrets.json (đã bị .gitignore chặn khỏi GitHub) nên bảo mật hoàn toàn tên miền riêng.
/// </summary>
public class CloudflareTunnelHostedService : IHostedService, IDisposable
{
    private readonly IConfiguration _config;
    private readonly ILogger<CloudflareTunnelHostedService> _logger;
    private readonly IHostApplicationLifetime _lifetime;
    private Process? _tunnelProcess;

    public CloudflareTunnelHostedService(
        IConfiguration config,
        ILogger<CloudflareTunnelHostedService> logger,
        IHostApplicationLifetime lifetime)
    {
        _config = config;
        _logger = logger;
        _lifetime = lifetime;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        var enabled = _config.GetValue<bool>("Tunnel:Enabled", false);
        if (!enabled)
        {
            return Task.CompletedTask;
        }

        // Chờ Kestrel bind xong cổng trước khi khởi chạy Tunnel
        _lifetime.ApplicationStarted.Register(StartTunnelProcess);
        _lifetime.ApplicationStopping.Register(StopTunnelProcess);
        return Task.CompletedTask;
    }

    private void StartTunnelProcess()
    {
        try
        {
            var exePath = _config["Tunnel:ExecutablePath"];
            if (string.IsNullOrWhiteSpace(exePath))
            {
                var candidates = new[]
                {
                    @"C:\Program Files (x86)\cloudflared\cloudflared.exe",
                    @"C:\Program Files\cloudflared\cloudflared.exe",
                    "cloudflared.exe"
                };
                exePath = candidates.FirstOrDefault(p => p == "cloudflared.exe" || File.Exists(p)) ?? "cloudflared.exe";
            }

            if (exePath != "cloudflared.exe" && !File.Exists(exePath))
            {
                _logger.LogWarning("[CloudflareTunnel] Không tìm thấy cloudflared tại {Path}. Bỏ qua tự động mở tunnel.", exePath);
                return;
            }

            // Nếu đã có cloudflared chạy sẵn bên ngoài thì không mở trùng
            if (Process.GetProcessesByName("cloudflared").Length > 0)
            {
                _logger.LogInformation("[CloudflareTunnel] Phát hiện cloudflared đang chạy sẵn, giữ nguyên kết nối hiện tại.");
                return;
            }

            var tunnelName = _config["Tunnel:Name"]?.Trim();
            var localUrl = _config["Tunnel:LocalUrl"]?.Trim();
            if (string.IsNullOrWhiteSpace(localUrl)) localUrl = "https://localhost:7137";

            var arguments = !string.IsNullOrWhiteSpace(tunnelName)
                ? $"tunnel run {tunnelName}"
                : $"tunnel --url {localUrl} --no-tls-verify";

            var psi = new ProcessStartInfo
            {
                FileName = exePath,
                Arguments = arguments,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };

            _tunnelProcess = new Process { StartInfo = psi, EnableRaisingEvents = true };
            _tunnelProcess.ErrorDataReceived += (_, e) =>
            {
                if (!string.IsNullOrWhiteSpace(e.Data) &&
                    (e.Data.Contains("Registered tunnel connection") || e.Data.Contains("trycloudflare.com") || e.Data.Contains("ERR")))
                {
                    _logger.LogInformation("[CloudflareTunnel] {Line}", e.Data);
                }
            };

            if (_tunnelProcess.Start())
            {
                _tunnelProcess.BeginOutputReadLine();
                _tunnelProcess.BeginErrorReadLine();
                var publicUrl = _config["Site:PublicBaseUrl"];
                if (!string.IsNullOrWhiteSpace(publicUrl))
                {
                    _logger.LogInformation("[CloudflareTunnel] Đã khởi động tunnel '{Name}' → {Url}", tunnelName ?? "quick", publicUrl);
                }
                else
                {
                    _logger.LogInformation("[CloudflareTunnel] Đã khởi động tunnel ({Args}).", arguments);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "[CloudflareTunnel] Không thể khởi động tunnel tự động.");
        }
    }

    private void StopTunnelProcess()
    {
        try
        {
            if (_tunnelProcess != null && !_tunnelProcess.HasExited)
            {
                _tunnelProcess.Kill(entireProcessTree: true);
                _tunnelProcess.WaitForExit(2000);
                _logger.LogInformation("[CloudflareTunnel] Đã tắt tunnel an toàn theo ứng dụng.");
            }
        }
        catch { }
        finally
        {
            _tunnelProcess?.Dispose();
            _tunnelProcess = null;
        }
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        StopTunnelProcess();
        return Task.CompletedTask;
    }

    public void Dispose()
    {
        StopTunnelProcess();
    }
}

