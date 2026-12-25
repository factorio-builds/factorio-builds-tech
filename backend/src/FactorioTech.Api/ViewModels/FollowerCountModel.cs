using System.ComponentModel.DataAnnotations;

namespace FactorioTech.Api.ViewModels;

public class FollowerCountModel
{
    /// <summary>
    ///     The number of users who have added the build to their favorites.
    /// </summary>
    [Required]
    public int Count { get; set; }
}
