using Microsoft.IdentityModel.Tokens;
using System.Security.Cryptography;

namespace FactorioTech.Identity.Configuration;

public static class ServerKeys
{
    /// <summary>
    ///     Reads a private key, or creates it on the first start. Delete the file to replace the key.
    /// </summary>
    public static RsaSecurityKey LoadOrCreate(string directory, string name)
    {
        var path = Path.Join(directory, $"{name}.pem");
        var rsa = RSA.Create(2048);

        if (File.Exists(path))
        {
            rsa.ImportFromPem(File.ReadAllText(path));
            return new RsaSecurityKey(rsa);
        }

        Directory.CreateDirectory(directory);
        var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows())
        {
            options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        }

        using var writer = new StreamWriter(path, options);
        writer.Write(rsa.ExportPkcs8PrivateKeyPem());

        return new RsaSecurityKey(rsa);
    }
}
