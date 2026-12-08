import { randomBytes } from "node:crypto";
import { isIPv4 } from "node:net";

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isPrivateIpv4(address) {
  if (!isIPv4(address)) return false;
  const [first, second] = address.split(".").map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

export function configuredWindowsCloudImage(imageRef, env = process.env) {
  const id = env.OPENSTACK_WINDOWS_CLOUDBASE_IMAGE_ID?.trim().toLowerCase();
  const name = env.OPENSTACK_WINDOWS_CLOUDBASE_IMAGE_NAME?.trim();
  const reference = String(imageRef || "").trim();
  if (!reference || (reference.toLowerCase() !== id && reference !== name)) return null;

  const gatewayIp = env.OPENSTACK_WINDOWS_RDP_GATEWAY_IPV4?.trim() || "";
  if (!uuidPattern.test(id || "") || !isPrivateIpv4(gatewayIp)) {
    throw Object.assign(new Error("Windows 배포 이미지 UUID와 사설 RDP 게이트웨이 주소를 확인하세요."), { statusCode: 503 });
  }
  return { id, gatewayIp };
}

export function createWindowsCloudCredentials() {
  return { username: "lab", password: `Aa7!${randomBytes(20).toString("base64url")}` };
}

export function buildWindowsCloudInit({ username, password, gatewayIp }) {
  if (typeof username !== "string" || !/^[a-z][a-z0-9_-]{0,19}$/.test(username)
      || typeof password !== "string" || !password || !isPrivateIpv4(gatewayIp)) {
    throw new Error("Windows 첫 부팅에 필요한 접속 계정 또는 게이트웨이 정보가 없습니다.");
  }

  const encodedPassword = Buffer.from(password, "utf8").toString("base64");
  return [
    "#ps1_sysnative",
    "$ErrorActionPreference = 'Stop'",
    `$username = '${username}'`,
    `$gateway = '${gatewayIp}'`,
    `$password = ConvertTo-SecureString ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedPassword}'))) -AsPlainText -Force`,
    "$rdpGroup = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-555')",
    "$account = Get-LocalUser -Name $username -ErrorAction SilentlyContinue",
    "if (!$account) { $account = New-LocalUser -Name $username -Password $password }",
    "if (!(Get-LocalGroupMember -SID $rdpGroup | Where-Object { $_.SID -eq $account.SID })) {",
    "  Add-LocalGroupMember -SID $rdpGroup -Member $account",
    "}",
    "Get-NetFirewallRule -Name 'RemoteDesktop*' -Direction Inbound -ErrorAction SilentlyContinue | Disable-NetFirewallRule",
    "$ruleName = 'TerminalLab-RdpGateway'",
    "if (Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue) {",
    "  Set-NetFirewallRule -Name $ruleName -Enabled True -RemoteAddress $gateway",
    "} else {",
    "  New-NetFirewallRule -Name $ruleName -DisplayName 'Terminal Lab private RDP gateway' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3389 -RemoteAddress $gateway | Out-Null",
    "}",
    "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server\\WinStations\\RDP-Tcp' -Name UserAuthentication -Value 1",
    "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Terminal Server' -Name fDenyTSConnections -Value 0",
    "",
  ].join("\r\n");
}
