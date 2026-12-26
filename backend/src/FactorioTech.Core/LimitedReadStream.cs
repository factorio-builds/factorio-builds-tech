namespace FactorioTech.Core;

/// <summary>
/// Throws once more than <c>limit</c> bytes have been read. Protects against inputs that inflate to an
/// unreasonable size.
/// </summary>
public sealed class LimitedReadStream : Stream
{
    private readonly Stream inner;
    private readonly long limit;
    private long total;

    public LimitedReadStream(Stream inner, long limit)
    {
        this.inner = inner;
        this.limit = limit;
    }

    public override int Read(byte[] buffer, int offset, int count) =>
        Count(inner.Read(buffer, offset, count));

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
        Count(await inner.ReadAsync(buffer, cancellationToken));

    private int Count(int read)
    {
        total += read;
        return total <= limit
            ? read
            : throw new InvalidDataException($"The decompressed data exceeds the limit of {limit} bytes.");
    }

    public override bool CanRead => true;
    public override bool CanSeek => false;
    public override bool CanWrite => false;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
    public override void Flush() { }
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing)
            inner.Dispose();

        base.Dispose(disposing);
    }
}
