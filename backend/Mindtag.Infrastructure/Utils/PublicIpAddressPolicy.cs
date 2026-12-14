using System.Net;
using System.Net.Sockets;

namespace Mindtag.Infrastructure.Utils;

public static class PublicIpAddressPolicy
{
    public static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address) || address.Equals(IPAddress.Any) || address.Equals(IPAddress.IPv6Any))
            return false;

        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = address.GetAddressBytes();
            return !(b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] >= 224 ||
                (b[0] == 100 && b[1] is >= 64 and <= 127) ||
                (b[0] == 169 && b[1] == 254) ||
                (b[0] == 172 && b[1] is >= 16 and <= 31) ||
                (b[0] == 192 && (b[1] == 0 || b[1] == 168 || (b[1] == 88 && b[2] == 99))) ||
                (b[0] == 198 && b[1] is 18 or 19));
        }

        if (address.AddressFamily != AddressFamily.InterNetworkV6) return false;

        var bytes = address.GetAddressBytes();
        // Allow only global-unicast 2000::/3; this excludes ULA, link-local,
        // multicast, NAT64, documentation, and other special-use IPv6 ranges.
        if ((bytes[0] & 0xE0) != 0x20) return false;

        // 2001:db8::/32 is reserved for documentation.
        if (bytes[0] == 0x20 && bytes[1] == 0x01 && bytes[2] == 0x0D && bytes[3] == 0xB8)
            return false;
        // 2001::/23 is allocated for IETF protocol assignments, not providers.
        if (bytes[0] == 0x20 && bytes[1] == 0x01 && (bytes[2] & 0xFE) == 0x00)
            return false;
        // 2002::/16 embeds IPv4 addresses through 6to4.
        if (bytes[0] == 0x20 && bytes[1] == 0x02)
            return false;

        return true;
    }
}
