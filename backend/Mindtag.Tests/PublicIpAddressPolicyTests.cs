using System.Net;
using Mindtag.Infrastructure.Utils;
using Xunit;

namespace Mindtag.Tests;

public sealed class PublicIpAddressPolicyTests
{
    [Theory]
    [InlineData("8.8.8.8", true)]
    [InlineData("10.0.0.1", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("127.0.0.1", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("192.0.2.1", false)]
    [InlineData("192.168.1.1", false)]
    [InlineData("192.88.99.1", false)]
    [InlineData("198.18.0.1", false)]
    [InlineData("224.0.0.1", false)]
    [InlineData("2001:4860:4860::8888", true)]
    [InlineData("::1", false)]
    [InlineData("fc00::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("2001:db8::1", false)]
    [InlineData("2002:0808:0808::1", false)]
    [InlineData("ff02::1", false)]
    public void Classifies_public_and_special_addresses(string value, bool expected)
    {
        Assert.Equal(expected, PublicIpAddressPolicy.IsPublic(IPAddress.Parse(value)));
    }

    [Fact]
    public void Rejects_ipv4_mapped_loopback()
    {
        Assert.False(PublicIpAddressPolicy.IsPublic(IPAddress.Parse("::ffff:127.0.0.1")));
    }
}
