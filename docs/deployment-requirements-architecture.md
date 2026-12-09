# 설치 소프트웨어·OpenStack 네트워크·OS 포함 배포 검토

검토 기준: 2026-12-02, 로컬 Community 0.5.0 Preview의 `package.json`, `Containerfile`, `installer/install.py`. 아래 그림은 배포 설계 예시이며 실제 운영망·스위치·IP 조사 결과가 아닙니다. 교육 기능과 Lab Board는 설치 대상이 아닙니다.

## 1. 먼저 선택할 설치 범위

| 상황 | 준비할 것 | 현재 인스톨러의 범위 |
| --- | --- | --- |
| 기존 OpenStack이 있음 | 포털용 Linux 서버/VM, 엔진, 연결 설정 | 포털 앱·전용 PostgreSQL·볼륨·전용 컨테이너 네트워크 |
| OpenStack이 없음 | 별도의 OpenStack 구축, 컴퓨트·네트워크·스토리지 설계 | OpenStack 설치는 수행하지 않음 |
| 빈 서버에 OS부터 설치하고 싶음 | OS 설치 매체 또는 VM 이미지와 초기 설정 마법사 | 아직 제공하지 않는 추가 배포 제품 |

포털은 OpenStack의 관리용 웹앱입니다. 포털 설치만으로 하이퍼바이저·가상 네트워크·클라우드 스토리지가 생기지는 않습니다. 포털 VM을 기존 OpenStack에 올릴 수 있으나, 해당 클라우드 장애 시 관리 포털도 함께 중단되는 의존성을 고려합니다.

## 2. 필요한 소프트웨어

### 호스트: 설치자가 먼저 준비

| 구분 | 소프트웨어·설정 | 설명 |
| --- | --- | --- |
| 필수 | Linux x86_64/amd64 | Linux 컨테이너가 실행되는 배포판. 32비트 x86·ARM64는 현재 지원 대상 아님 |
| 필수 | Python 3.9 이상 | 인스톨러 코드 요구조건. 운영 OS가 보안 지원하는 버전 사용, pip 패키지 설치 불필요 |
| 필수 | Podman 또는 Docker Engine + CLI | 둘 중 하나. 이미지 빌드·전용 네트워크·볼륨·컨테이너 생성 권한 필요. Compose 불필요 |
| 배포 준비 | CA 인증서, curl 또는 wget, unzip, SHA-256 검사 도구 | ZIP·체크섬 다운로드·검증·압축 해제. ZIP 설치에는 Git 불필요 |
| Podman 사용 시 | rootless 사용자 매핑/subuid/subgid, uidmap, 엔진에 맞는 네트워크·스토리지 지원 | 정확한 패키지명과 pasta/slirp4netns·fuse-overlayfs 필요 여부는 OS·Podman 버전에 따름 |
| 자동 기동 시 | systemd, Podman이면 Quadlet·사용자 서비스 설정 | 현재 인스톨러는 Quadlet 파일을 출력하며 자동 활성화는 운영자 작업 |
| 외부 공개 시 | nginx/HAProxy/Caddy 등 TLS 역방향 프록시, DNS·인증서 | 제품 요구사항으로 특정 프록시를 고정하지 않음. WebSocket 전달 필요 |
| 운영 시 | 시간 동기화, 방화벽, 로그 관리, 별도 백업 대상 | OS 제공 chrony/systemd-timesyncd 등 사용. OTP·TLS·인증 시간 유지 |

호스트에 Node.js·npm·PostgreSQL·OpenStack CLI·kubectl을 각각 설치할 필요는 없습니다. 소스를 컨테이너 없이 직접 개발하는 경우에만 별도 Node.js >=22.13.0·npm, PostgreSQL과 네이티브 모듈 빌드 도구를 준비합니다. 현재 ZIP은 오프라인 미디어가 아니므로 설치 중 레지스트리·npm·Debian 패키지 저장소 접근이 필요합니다.

### 컨테이너: 현재 이미지가 준비

| 위치 | 포함 소프트웨어 | 용도 |
| --- | --- | --- |
| 앱 빌드 단계 | Node.js 22/Bookworm, npm ci, Python 3·make·g++ | 웹 자산·네이티브 모듈 빌드. 빌드 도구 전부를 호스트에 요구하지 않음 |
| 앱 실행 이미지 | Node.js 22, Python 3, ca-certificates, openssh-client, netcat-openbsd, iproute2, skopeo, fonts-nanum | API·SSH·네트워크 도구·이미지 미러링·화면 글꼴 |
| 앱 실행 이미지 | React·Express·xterm/noVNC 등 package-lock 고정 의존성 | 별도 수동 설치 없이 이미지 빌드에 포함 |
| 앱 실행 이미지 | kubectl v1.30.14 | 현재 코드 고정값. 대상 관리 클러스터의 지원 버전과 호환성 재검토 필요; 새 OS 이미지 기준으로 무조건 채택하지 않음 |
| DB 컨테이너 | PostgreSQL 17 Bookworm | 앱 전용 DB. 호스트 5432 공개 없음 |

현재 소스 인스톨러는 대상 서버에서 이미지를 빌드합니다. 향후 OS 이미지에는 검증한 사전 빌드 OCI 이미지를 넣으면 설치 시간·메모리·네트워크 의존성을 줄일 수 있습니다. 이는 현재 구현된 기능이 아니라 제안입니다.

### 기존 OpenStack: 기능에 따라 준비

| 범위 | 서비스·구성 |
| --- | --- |
| 기본 자원 관리 | Keystone, Nova, Glance, Neutron, 사용할 이미지·Flavor·네트워크·쿼터·정책 |
| 볼륨·볼륨 부팅 | Cinder와 스토리지 백엔드 |
| 템플릿·PoC 자원 | Heat, 템플릿과 실제 환경에 맞는 이미지·네트워크 |
| Floating IP·SSH·콘솔 | 외부 네트워크/주소 풀, 허용된 경로, VM:22·Nova 콘솔 접근 |
| 선택 기능 | 기능별 Octavia·Manila·Blazar·Aodh·Designate·Zun·Trove, 관리 Kubernetes/CAPO 등 |
| 연결 자격증명 | 서버에만 보관하는 clouds.yaml, 필요한 권한을 가진 서비스 계정, 사설 CA 사용 시 인증서 |
| 외부 연동 | 활성화할 경우만 SSO 공급자 등록, SMTP, LLM, Jenkins·레지스트리 등 |

SSO·OTP·게시판·관리자 기능은 유지합니다. 모든 선택 OpenStack 서비스·LLM·Jenkins를 기본 설치의 필수 패키지로 취급하지 않습니다. OpenStack 제어 노드 내부의 DB·메시지 큐·가상 스위치 구성은 해당 OpenStack 배포 도구가 관리하며, 포털의 PostgreSQL과 별개입니다.

## 3. 구성도

![포털 요청 흐름과 물리 네트워크 역할 구성도](images/kikios-infrastructure-0.5.0-preview.png)

[SVG 원본](images/kikios-infrastructure-0.5.0-preview.svg)은 확대·인쇄할 수 있습니다. 상단은 요청/세션 흐름, 하단은 물리 연결 역할입니다. 선이 연결되었다고 모든 VLAN 사이의 통신이 허용되는 것은 아닙니다. OpenStack 서비스 역할을 표현한 것으로 특정 노드 수·HA 구성·Neutron 백엔드를 확정하는 그림이 아닙니다.

### 네트워크 분리

| 논리망 | 연결 대상 | 운영자가 정할 사항 |
| --- | --- | --- |
| 관리/API | 포털, OpenStack Controller/API, 관리 인터페이스 | VLAN·CIDR·서비스 카탈로그 접근 경로·ACL |
| 테넌트 오버레이 전송망 | Compute 및 사용하는 네트워크/게이트웨이 역할 | OVN/OVS 등 백엔드, Geneve/VXLAN 등 실제 캡슐화, 전 구간 MTU |
| 스토리지 | 선택 Cinder/Ceph·스토리지 노드·Compute | 필요 대역폭·망 분리·실패 도메인. 기존 백엔드 사용 가능 |
| 외부/provider | Neutron 게이트웨이 또는 provider bridge, 라우터/방화벽 | VLAN/flat 매핑·허용 trunk·주소 풀·L3/NAT 경계 |
| 장비 관리/OOB | 스위치 관리, BMC 등 | 가능하면 별도 접근 통제. 포털의 공개 사용자 경로와 분리 |
| 앱 내부망 | 포털 앱·전용 PostgreSQL | 컨테이너 엔진 전용 브리지. OpenStack 테넌트 VLAN과 별개 |

VLAN 번호·사설 IP·게이트웨이·MTU 값은 자동 기본값으로 제공하지 않습니다. 스위치와 Neutron의 physnet/provider 매핑 및 실제 NIC 이름을 설치 전에 대응표로 작성합니다. provider 방식에 따라 게이트웨이를 거치거나 Compute에서 직접 외부/provider 망에 연결할 수 있으므로 물리 케이블·허용 VLAN을 해당 백엔드에 맞춥니다.

### 스위치·NIC 설계 판단

- 기존 클라우드가 있으면 포털 서버에 새 전용 스위치를 반드시 구매할 필요는 없습니다. 기존 관리/API망과 필요한 VM 접속 경로를 사용할 수 있으면 됩니다.
- 새 클라우드를 만들면 사용할 provider 설계에 맞는 관리형 스위치, 802.1Q VLAN·trunk, 필요한 uplink·포트 수·MTU 설정을 준비합니다. L3 라우팅은 라우터/방화벽 또는 L3 스위치 등 실제 설계에 따릅니다.
- 포털은 단일 NIC 또는 VLAN 인터페이스로 구성할 수 있습니다. OpenStack 노드의 NIC 수는 배포 도구·망 분리·대역폭·이중화 설계에 따르며 포털 요구조건과 구분합니다.
- 1GbE는 소규모 평가의 출발점일 수 있으나 이미지·스토리지 전송 부하가 큰 Compute/Storage는 10GbE 이상 등 별도 용량 검토가 필요합니다. 실측 처리량 보장이나 특정 스위치 구매 권고가 아닙니다.
- 이중 ToR와 이중 NIC는 별도 HA 설계입니다. 독립 스위치 두 대에 LACP만 켜는 것으로 이중화가 완성되지 않습니다. 스택/MLAG·bond 모드·상위 경로와 장애 시 동작을 함께 검증합니다.
- 오버레이 헤더를 고려해 게스트 MTU를 설계하고 NIC→스위치→라우터 전 구간을 점검합니다. Neutron 설정 변경만으로 물리 스위치 MTU가 바뀌지 않습니다.

### 포트·통신 방향

| 흐름 | 허용 범위 |
| --- | --- |
| 사용자 → TLS 프록시 | TCP 443, WebSocket 업그레이드 |
| 같은 호스트 프록시 → 앱 | 기본 127.0.0.1:4080. 다른 서버 프록시는 바인딩·방화벽 별도 설정 |
| 앱 → 전용 PostgreSQL | 내부 TCP 5432만, 외부 공개 금지 |
| 앱 → Keystone·기타 API | clouds.yaml과 서비스 카탈로그의 실제 주소/포트, TLS 검증 |
| 앱 → VM SSH·콘솔 | 필요한 VM:22·Nova 반환 콘솔 URL만. 라우팅·보안 그룹·호스트 키 검증 |
| Neutron → 외부/provider | 사용하는 백엔드·외부 네트워크·주소 풀 설계에 따름 |
| 앱/호스트 → 외부 | 이미지·패키지·DNS·시간 동기화 및 활성화한 OAuth/SMTP/CI/AI만 |

SSH/WebSocket 콘솔은 포털의 관리 세션 경로이며, 일반 VM의 인터넷 데이터 트래픽이 포털을 통과하는 구조가 아닙니다. 포털을 테넌트 라우터·방화벽 대체품으로 사용하지 않습니다.

## 4. OS 포함 인스톨러 판단

**기존 OpenStack에 연결하는 포털 전용 OS 배포부터 추진하는 것이 적절합니다.** 전용 커널이나 자체 Linux 배포판보다 공식 서버 OS 위에 설치 프로파일을 얹는 방식이 범위와 업데이트 책임을 줄입니다.

| 방식 | 포함 범위 | 장점·비용 | 판단 |
| --- | --- | --- | --- |
| 현재 소스 ZIP | 포털 소스·Python 인스톨러 | OS·엔진을 운영자가 준비. 대상 호스트에서 빌드 | 계속 제공 |
| 호스트 준비 스크립트 | 공식 OS에 엔진·필수 도구 설치 후 포털 설치 | OS 포함은 아니지만 가장 작은 다음 단계 | 우선 구현 후보 |
| qcow2/OVA VM appliance | OS·엔진·포털/DB 이미지·첫 부팅 설정 | 기존 가상화/클라우드에 적합. 이미지별 VM 포맷·네트워크 검증 필요 | VM 사용자가 많으면 ISO보다 먼저 |
| 포털 전용 ISO/USB | 공식 OS 자동 설치 프로파일·엔진·검증된 OCI 이미지·초기 설정 | 빈 서버 설치 단순화. UEFI·NIC·디스크·재부팅 검증 필요 | OS 포함 배포의 권장 목표 |
| OS + OpenStack 전체 설치 | OS·Controller/Compute/Storage·망 설정·포털 | 하드웨어·스위치·스토리지·버전 결합과 운영 책임이 크게 늘어남 | 별도 cloud-appliance 프로젝트로 검토 |

기존 OpenStack에 포털 VM을 설치하는 경우 qcow2 기반 배포가 자연스럽습니다. 빈 물리 서버 설치가 주 대상이면 ISO/USB가 맞습니다. OVA는 모든 OpenStack에 바로 가져오는 형식이 아니며, 하이퍼바이저별 이미지·드라이버 검증이 필요합니다.

첫 검증 대상은 Rocky Linux 9 x86_64와 rootless Podman입니다. 물리 서버는 공식 ISO에 Anaconda용 Kickstart를 포함하고 디스크와 NIC를 설치자가 확인합니다. OpenStack VM은 Rocky 9 GenericCloud qcow2를 Glance에 등록하고 cloud-init으로 같은 포털 설치 절차를 호출합니다. 첫 부팅 때 고유 키와 클라우드 연결을 설정합니다. [Rocky Kickstart 안내](https://docs.rockylinux.org/latest/guides/automation/kickstart-rocky/) · [공식 클라우드 이미지](https://docs.rockylinux.org/teams/rel_eng/image/)

### 권장 설치 흐름: 아직 구현되지 않은 설계

```text
공식 OS 이미지·설치 프로파일·배포 체크섬 검증
  → 부팅 방식·CPU·디스크·NIC·가상화 환경 사전 검사
  → 대상 디스크와 데이터 삭제 범위 확인, 네트워크/스토리지 대화형 선택
  → OS 설치·보안 업데이트·시간 동기화·컨테이너 엔진 준비
  → 릴리스와 일치하는 OCI 이미지·DB 이미지 검증/로드
  → 첫 부팅: 고유 키 생성, 관리자 등록, DNS/TLS·clouds.yaml 입력
  → API·SSH/콘솔 경로·서비스 권한 검사
  → 포털 health·로그인·자동 기동·재부팅 확인
  → 시험 데이터로 백업/복원·업데이트·실패 복구 확인
```

공통 관리자 비밀번호·운영 clouds.yaml·SSH 개인키·SESSION_SECRET·CREDENTIAL_KEY를 이미지에 넣지 않습니다. 첫 부팅 때 인스턴스마다 생성/입력하고, 이미지 배포 전에 machine-id·SSH 호스트 키 등 복제 시 중복되는 식별자 처리도 검증합니다. 기존 설치에는 OS 재설치가 아니라 기존 상태 경로·키·볼륨을 보존하는 앱 업데이트 경로를 제공합니다.

온라인 ISO와 폐쇄망 ISO는 별도 산출물입니다. 폐쇄망 미디어에는 OS 패키지 의존성·Node/앱/DB/kubectl 이미지·CA·체크섬·라이선스 고지·오프라인 업데이트 경로까지 포함해야 합니다. 단순히 ZIP을 ISO에 넣는 것으로 오프라인 설치가 되지 않습니다. 이미지 재배포 조건·브랜드·라이선스 고지는 포함 구성요소별로 검토해야 하며 포털의 MIT 라이선스만으로 모두 정리되지 않습니다.

### 이전 설치 차단 항목과 남은 검증

2026-12-09에 Community 0.5.0 Preview 소스를 다시 확인했습니다.

| 이전 설치 차단 항목 | 현재 소스에서 확인한 변경 |
| --- | --- |
| 삭제된 교육 파일을 복사하면서 이미지 빌드 실패 | [Containerfile](../Containerfile)에서 해당 파일의 개별 COPY 지시문을 제거했습니다. |
| Podman 네트워크의 소유권 레이블을 읽지 못함 | [인스톨러](../installer/install.py)의 `owned()`가 최상위 `labels`, `Labels`와 `Config.Labels`를 읽고 설치 ID를 대조합니다. |

**실제 Linux 설치 검증은 별도입니다.** OS 포함 배포 전에 Podman과 Docker 각각에서 이미지 빌드, 신규 설치, 재부팅 후 자동 기동, 업데이트 실패 시 복구, DB·앱 파일·설정 키 복원을 시험하고 결과를 기록합니다.

## 5. 용량 계획과 검증 기준

포털+전용 DB의 평가 시작점은 2 vCPU/4GiB RAM/40GiB 여유 공간, 소규모 운영 계획 시작점은 4 vCPU/8GiB/80GiB입니다. 이는 기존 설치 문서의 초기 산정 예시이며 부하 시험으로 보장한 최소 사양이 아닙니다. OpenStack Controller·Compute·스토리지·백업 용량은 별도입니다. ISO/이미지 빌드에는 다운로드·압축 해제·빌드 캐시·임시 VM 디스크가 중복되므로 산출물 크기보다 훨씬 많은 여유 공간이 필요합니다.

실제 설치 대상의 IP/CIDR·VLAN·DNS/NTP·API endpoint·NIC/스위치 포트·MTU·스토리지·HA·온라인/폐쇄망 여부를 입력표로 받고, 아래를 배포별로 기록합니다.

- 새 설치와 재설치 방지, 대상 디스크 선택, 전원 재부팅 후 health/login.
- SSO/OTP·게시판·권한·프로젝트·자원 생성/정리와 선택 서비스의 실제 연결.
- 이전 버전의 계정·게시글·암호화 자격증명·업로드·설치 ID·키·볼륨 보존.
- DB 덤프·앱 파일·설정/키를 묶은 복원과 장애 시 이전 이미지/DB 버전 호환 절차.
- 스위치/링크 단절·MTU 불일치·API 단절·디스크 부족·업데이트 중단 시 복구.

## 6. 근거와 관련 문서

- [설치 절차·환경·사양](installation.md), [기존 인스톨러 범위](../installer/README.md), [개발·검증 범위](development.md).
- 코드 근거: [Containerfile](../Containerfile), [Python 인스톨러](../installer/install.py), [앱 버전·의존성](../package.json).
- [OpenStack 서비스와 예시 아키텍처](https://docs.openstack.org/install-guide/overview.html): 역할 분리의 참고이며 예시 구성을 운영 HA 인증 구성으로 취급하지 않습니다.
- [Neutron 물리 네트워크·MTU](https://docs.openstack.org/neutron/latest/admin/config-mtu.html): 물리 MTU 변경은 스위치/라우터에도 적용해야 합니다.
- [Subiquity Autoinstall 설정](https://canonical-subiquity.readthedocs-hosted.com/en/latest/reference/autoinstall-reference.html): 네트워크·스토리지 등의 대화형 섹션과 디스크 선택 기능을 활용할 수 있습니다.
- [Kolla-Ansible Quick Start](https://docs.openstack.org/kolla-ansible/latest/user/quickstart.html): OpenStack 전체 구축은 포털보다 별도 호스트·NIC·서비스 구성 범위를 가집니다. latest 개발 문서를 배포 버전 고정값으로 사용하지 않습니다.
