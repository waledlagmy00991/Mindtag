namespace Mindtag.Infrastructure.Utils;

public static class GeoUtils
{
    /// <summary>
    /// Calculates distance between two GPS coordinates in meters using the Haversine formula.
    /// </summary>
    public static double CalculateDistanceInMeters(double lat1, double lon1, double lat2, double lon2)
    {
        if (!double.IsFinite(lat1) || !double.IsFinite(lon1) || !double.IsFinite(lat2) || !double.IsFinite(lon2)
            || lat1 is < -90 or > 90 || lat2 is < -90 or > 90
            || lon1 is < -180 or > 180 || lon2 is < -180 or > 180)
            throw new ArgumentOutOfRangeException(nameof(lat1), "Coordinates must be finite values within valid latitude and longitude ranges.");

        var R = 6371e3; // Earth's radius in meters
        var phi1 = lat1 * Math.PI / 180;
        var phi2 = lat2 * Math.PI / 180;
        var deltaPhi = (lat2 - lat1) * Math.PI / 180;
        var deltaLambda = (lon2 - lon1) * Math.PI / 180;

        var a = Math.Sin(deltaPhi / 2) * Math.Sin(deltaPhi / 2) +
                Math.Cos(phi1) * Math.Cos(phi2) *
                Math.Sin(deltaLambda / 2) * Math.Sin(deltaLambda / 2);
        
        a = Math.Clamp(a, 0d, 1d);
        var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));

        return R * c; 
    }
}
