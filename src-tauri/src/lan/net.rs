//! Small, pure helpers for the shop network (8.2): which addresses may connect, the PC's own address, and a
//! plain name for a device from its browser.

use std::net::{IpAddr, Ipv4Addr, UdpSocket};

/// Only devices on the shop's own network (or this PC) may connect: private, link-local and loopback addresses.
pub fn is_local(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_private() || v4.is_loopback() || v4.is_link_local(),
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_local(IpAddr::V4(v4));
            }
            let first = v6.segments()[0];
            v6.is_loopback() || (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80
        }
    }
}

/// The tablet opens the PC by its address ("192.168.1.20:8787"), never by a name: a request naming a web site is a
/// page trying to reach the PC through the tablet's browser (DNS rebinding), so it is refused.
pub fn host_is_address(host: &str) -> bool {
    let name = if let Some(rest) = host.strip_prefix('[') {
        rest.split(']').next().unwrap_or("")
    } else {
        host.rsplit_once(':').map_or(host, |(h, _)| h)
    };
    name.eq_ignore_ascii_case("localhost") || name.parse::<IpAddr>().is_ok()
}

/// This PC's address on the shop network, to type on a tablet. No packet is sent: connecting a UDP socket only
/// asks the computer which of its addresses it would use.
pub fn pc_address() -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket
        .connect((Ipv4Addr::new(192, 168, 255, 255), 9))
        .ok()?;
    match socket.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() => Some(ip),
        _ => None,
    }
}

/// "Android tablet · Chrome", "iPad · Safari", "Windows PC · Edge" from the browser's User-Agent.
pub fn device_name(user_agent: &str) -> String {
    let ua = user_agent.to_lowercase();
    let kind = if ua.contains("ipad") || (ua.contains("macintosh") && ua.contains("mobile")) {
        "iPad"
    } else if ua.contains("iphone") {
        "iPhone"
    } else if ua.contains("android") {
        if ua.contains("mobile") {
            "Android phone"
        } else {
            "Android tablet"
        }
    } else if ua.contains("windows") {
        "Windows PC"
    } else if ua.contains("mac os") || ua.contains("macintosh") {
        "Mac"
    } else if ua.contains("linux") {
        "Linux PC"
    } else {
        "Device"
    };
    let browser = if ua.contains("edg/") {
        "Edge"
    } else if ua.contains("samsungbrowser") {
        "Samsung Internet"
    } else if ua.contains("firefox") || ua.contains("fxios") {
        "Firefox"
    } else if ua.contains("chrome") || ua.contains("crios") {
        "Chrome"
    } else if ua.contains("safari") {
        "Safari"
    } else {
        "browser"
    };
    format!("{kind} · {browser}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_shop_network_may_connect() {
        for ok in [
            "192.168.1.20",
            "10.0.0.5",
            "172.16.3.4",
            "127.0.0.1",
            "169.254.1.1",
            "fe80::1",
            "fd00::2",
            "::ffff:192.168.1.9",
        ] {
            assert!(is_local(ok.parse().unwrap()), "{ok}");
        }
        for no in ["8.8.8.8", "172.32.0.1", "2001:4860::8888", "::ffff:8.8.8.8"] {
            assert!(!is_local(no.parse().unwrap()), "{no}");
        }
    }

    #[test]
    fn only_an_address_may_name_the_pc() {
        for ok in [
            "192.168.1.20:8787",
            "192.168.1.20",
            "localhost:8787",
            "[fe80::1]:8787",
            "127.0.0.1",
        ] {
            assert!(host_is_address(ok), "{ok}");
        }
        for no in ["evil.example:8787", "evil.example", "", "pc"] {
            assert!(!host_is_address(no), "{no}");
        }
    }

    #[test]
    fn names_devices_plainly() {
        assert_eq!(
            device_name(
                "Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/120 Safari/537.36"
            ),
            "Android tablet · Chrome"
        );
        assert_eq!(
            device_name(
                "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605 Version/17 Mobile Safari/604"
            ),
            "iPad · Safari"
        );
        assert_eq!(device_name(""), "Device · browser");
    }
}
