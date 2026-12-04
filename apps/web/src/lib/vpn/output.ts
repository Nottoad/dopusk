import encodeQR from "qr";

export function vpnProfileQrSource(profile: string): string {
  const svg = encodeQR(profile, "svg", { border: 4, optimize: true });
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function downloadVpnProfile(profile: string): void {
  const url = URL.createObjectURL(new Blob([profile], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = "vpn-profile.conf";
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
