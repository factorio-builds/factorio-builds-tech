using FluentAssertions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using NSubstitute;
using Serilog;
using Serilog.AspNetCore;
using Serilog.Core;
using Serilog.Events;
using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace FactorioTech.Tests.Api;

/// <summary>
///     Runs the real API, without a database, and records what it logs.
/// </summary>
[Trait("Type", "Fast")]
public sealed class RequestLoggingTests : IDisposable
{
    private readonly LogRecorder log = new();
    private readonly WebApplicationFactory<FactorioTech.Api.Program> factory;
    private readonly HttpClient client;

    public RequestLoggingTests()
    {
        factory = new WebApplicationFactory<FactorioTech.Api.Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production");
            builder.ConfigureTestServices(services =>
            {
                // the static logger, which is used by default, is replaced by any other test that starts an app
                services.AddSerilog((provider, config) =>
                {
                    FactorioTech.Api.Program.ConfigureLogger(CreateContext("Production"), provider, config);
                    config.WriteTo.Sink(log);
                }, preserveStaticLogger: true);
                services.AddOptions<RequestLoggingOptions>()
                    .Configure<ILogger>((options, logger) => options.Logger = logger);
                services.AddSingleton<IStartupFilter, TestRoutes>();
            });
        });
        client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://api.test") });
        log.Events.Clear();
    }

    public void Dispose() => factory.Dispose();

    [Fact]
    public async Task Request_ShouldWriteOneLine()
    {
        var response = await client.PostAsJsonAsync("/rpc/validate-username", "not valid");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var line = log.Events.Should().ContainSingle().Subject;
        line.Level.Should().Be(LogEventLevel.Information);
        line.RenderMessage().Should().Match("HTTP \"POST\" \"/rpc/validate-username\" responded 200 in * ms");
    }

    [Fact]
    public async Task UnhandledException_ShouldBeLoggedWithTheRequest()
    {
        var response = await client.GetAsync("/test/throw");

        response.StatusCode.Should().Be(HttpStatusCode.InternalServerError);
        log.Events.Should().HaveCount(2).And.OnlyContain(e => e.Level == LogEventLevel.Error);
        log.Events.First().Exception.Should().BeOfType<InvalidOperationException>();
        log.Events.Last().RenderMessage().Should().Match("HTTP \"GET\" \"/test/throw\" responded 500 in * ms");
    }

    [Fact]
    public async Task ClientAbort_ShouldNotBeAnError()
    {
        using var abort = new CancellationTokenSource();
        var request = client.GetAsync("/test/wait", abort.Token);
        await TestRoutes.Waiting.Task;

        await abort.CancelAsync();
        await FluentActions.Awaiting(() => request).Should().ThrowAsync<OperationCanceledException>();

        (await log.Completed.Task.WaitAsync(TimeSpan.FromSeconds(30))).Level.Should().Be(LogEventLevel.Information);
    }

    [Theory]
    [InlineData("Production", "Microsoft.EntityFrameworkCore.Database.Command", LogEventLevel.Information, false)]
    [InlineData("Production", "Microsoft.EntityFrameworkCore.Database.Command", LogEventLevel.Error, true)]
    [InlineData("Production", "Microsoft.AspNetCore.Hosting.Diagnostics", LogEventLevel.Information, false)]
    [InlineData("Production", "Microsoft.Hosting.Lifetime", LogEventLevel.Information, true)]
    [InlineData("Production", "System.Net.Http.HttpClient.Default.ClientHandler", LogEventLevel.Information, false)]
    [InlineData("Production", "SixLabors.ImageSharp.Web.Middleware.ImageSharpMiddleware", LogEventLevel.Information, false)]
    [InlineData("Production", "FactorioTech.Core.Services.BuildService", LogEventLevel.Debug, true)]
    [InlineData("Development", "Microsoft.EntityFrameworkCore.Database.Command", LogEventLevel.Information, true)]
    public void Logger_ShouldDropDetailsOfLibraries_OutsideDevelopment(
        string environment, string category, LogEventLevel level, bool expected)
    {
        var config = new LoggerConfiguration();
        FactorioTech.Api.Program.ConfigureLogger(CreateContext(environment), null, config);
        using var logger = config.CreateLogger();

        logger.ForContext(Constants.SourceContextPropertyName, category).IsEnabled(level).Should().Be(expected);
    }

    private static HostBuilderContext CreateContext(string environment)
    {
        var hostingEnvironment = Substitute.For<IHostEnvironment>();
        hostingEnvironment.EnvironmentName.Returns(environment);
        return new HostBuilderContext(new Dictionary<object, object>()) { HostingEnvironment = hostingEnvironment };
    }

    private sealed class LogRecorder : ILogEventSink
    {
        public ConcurrentQueue<LogEvent> Events { get; } = new();

        /// <summary>
        ///     The line that is written at the end of a request.
        /// </summary>
        public TaskCompletionSource<LogEvent> Completed { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public void Emit(LogEvent logEvent)
        {
            Events.Enqueue(logEvent);
            if (logEvent.Properties.ContainsKey("StatusCode"))
            {
                Completed.TrySetResult(logEvent);
            }
        }
    }

    /// <summary>
    ///     Adds routes that fail or never answer behind the middleware of the app.
    /// </summary>
    private sealed class TestRoutes : IStartupFilter
    {
        public static TaskCompletionSource Waiting { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            next(app);
            app.Map("/test/throw", route => route.Run(_ => throw new InvalidOperationException("test")));
            app.Map("/test/wait", route => route.Run(context =>
            {
                Waiting.SetResult();
                return Task.Delay(Timeout.Infinite, context.RequestAborted);
            }));
        };
    }
}
