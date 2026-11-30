<!-- release-summary: current-version-only; downloads: Latest -->

Windows 업데이트 다운로드가 403으로 거부되면 GitHub의 다른 공식 경로를 시도합니다. Android와 iOS는 확인된 버전에 맞는 패키지를 검증합니다. 검증 정보를 받지 못해도 새 버전 알림과 공식 릴리스 페이지 링크는 유지됩니다.

데스크톱과 모바일에서 생성 경로와 읽기 전용 키 검증을 구분합니다. 중계 경로 오류 시 남은 배치를 일시 정지하며, 결과 이미지 다운로드 실패 시 다시 생성하지 않습니다.

본 사이트 중계 계정은 생성 전에 서버의 포인트 견적을 표시합니다. 미제출이 확인되면 카운트다운 후 수동으로만 재시도합니다.

데스크톱에서 이미지를 생성하는 중에도 오른쪽 기록을 클릭해 이전 이미지를 확대하거나 넘겨 볼 수 있습니다. 새 이미지가 완성되어도 미리보기는 그대로 유지됩니다.

데스크톱에서 중계 API의 경로와 스트림 이미지 처리를 수정했습니다. 계정 확인은 읽기 권한만 검사하며, 처리 여부가 불확실한 게이트웨이 오류가 발생해도 다시 요청하지 않습니다.

기존 사전은 설정의 오프라인 태그 사전에서 언어를 선택하고 ‘사전 업데이트’를 누르세요. 데이터를 지울 필요가 없습니다.

데스크톱 태그 다운로드에 시스템이 신뢰하는 인증서를 사용합니다. 모바일의 4개 언어 사전은 중단 지점부터 자동으로 이어받으며 저장된 진행 상태를 표시합니다. Android 작가 추첨에서 빈 즐겨찾기를 복원할 때 회색 화면이 뜨는 문제도 수정했습니다.

Android는 앱에 포함된 SQLite로 Danbooru 태그 목록을 설치하고 검색합니다. 데스크톱과 모바일 모두 언어 사전을 이어받을 수 있으며, 서버가 잘못된 데이터 범위를 반환하면 진행 상태를 보존하고 다른 경로로 재시도합니다.

V5 이미지 생성과 img2img에서 정밀 참조를 사용할 수 있습니다. 의상 참조 또는 같은 의상 우선 옵션을 선택할 수 있으며, 참조 이미지는 원본 비율을 유지하고 필요한 부분에 흰색 여백을 추가합니다. 데스크톱에서는 참조 강도를 직접 입력할 수 있습니다. 분위기 전송은 참조 패널에서 V4.5로 전환해 사용합니다.

인페인팅 영역을 확정하면 기존 마스크에서 영역 밖의 부분이 지워집니다. 브러시와 지우개는 영역 안에서만 작동하며, 선택을 해제하거나 넓혀도 지운 부분은 복원되지 않습니다.

데스크톱 영감 캡슐은 추천 태그와 전체 태그의 분류를 따로 유지합니다. 소분류를 펼치거나 접을 수 있고, 전체 태그 카드에서 사용 횟수를 볼 수 있습니다.

데스크톱과 모바일의 변환, 이미지 분석, 에이전트는 OpenCode Go의 같은 세션에서 ID를 재사용합니다. 다른 API에는 이 헤더를 보내지 않습니다.

모바일 캐릭터 카드에서 캡슐 태그를 고르고 일괄 입력을 미리 본 뒤, 이름을 붙인 캐릭터 조합을 저장하고 적용할 수 있습니다. 목록에 없는 캐릭터는 직접 삭제를 선택하지 않으면 유지됩니다.

데스크톱 MCP에 작품, 즐겨찾기, 프롬프트 및 참조 이미지 일괄 관리 도구 17개를 추가했습니다. 프리셋 저장과 적용은 별개이며, 영구 삭제는 데스크톱에서 확인해야 합니다.

데스크톱 MCP에서 화풍 프리셋을 일괄 정리하고 표지와 예시 이미지를 설정할 수 있습니다. 용도를 명시한 이미지만 작업대에 참조 이미지로 추가됩니다.

영감 캡슐에서 태그를 대분류와 소분류로 탐색할 수 있습니다. 검색은 선택한 사전 전체를 대상으로 하며, 검색어를 지우면 이전 소분류로 돌아갑니다.
# Langbai NovelAI Studio

모바일에서 가져온 이미지의 용도를 선택할 수 있습니다. 마지막으로 선택한 항목을 기억하고 값은 새 이미지에서 읽습니다.

데스크톱에서는 클래식과 새 UI를 언제든지 전환할 수 있습니다. 새 UI의 기록·소재 패널은 캔버스를 밀지 않고 열리며, NAX 비교 이미지는 원래 비율로 표시하고 현재 태그를 복사할 수 있습니다.

모바일에서 생성 결과를 넘겨도 미리보기만 바뀌며 이미지 투 이미지의 원본은 바뀌지 않습니다. 캐릭터 카드에서 단일 캐릭터용 긍정 프리셋을 선택하면 현재 캐릭터에 적용됩니다.

V5는 기본 프롬프트와 활성화된 캐릭터 프롬프트의 따옴표 안에서 이미지에 넣을 문구를 추출합니다. 직접 입력한 `Text:` 블록이 있으면 중복 추가하지 않습니다.

> 현재 배포 파일과 릴리스 설명은 [Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest)를 확인하세요. 설치 방법과 제한은 아래 다운로드 영역에 안내되어 있습니다.

[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)



데스크톱 프롬프트 도구 모음에는 사용자 지정 도구를 최대 5개 배치하고 더 보기 메뉴와 교체할 수 있습니다. 번역 전으로 복원하면 원래 프롬프트를 되찾을 수 있습니다.

### 하나의 아이디어에서 여러 작품으로.

중국어 간체·번체, 영어, 일본어, 한국어 UI를 지원하는 NovelAI 이미지 제작 작업 공간입니다.

![홍보용 팬아트. 그림 속 UI는 시각적 예시입니다](./docs/assets/readme/furina-workbench.png)

**[최신 버전 다운로드](https://github.com/2786886095/novelai-image-desktop/releases/latest)** · [시작 안내(중국어)](./docs/guide/GETTING_STARTED.md) · [기능 안내(중국어)](./docs/guide/FEATURES.md)

> 본인의 **NovelAI Persistent API Token**이 필요합니다. 모델 권한과 생성 비용은 NovelAI 계정에 따라 결정됩니다. 이미지 분석, 프롬프트 변환, Tavern AI 등 선택 기능은 별도로 설정해야 합니다.

## 이번 업데이트

예를 들어 `poster "Hello"`를 입력하면 자동 추출을 켠 경우 최종 프롬프트 끝에 `teXt: Hello`가 붙습니다. 끄면 추가되지 않습니다.

데스크톱에서는 생성 화면의 캐릭터 프롬프트 하단에서 **일괄 입력**을 선택하세요. AI 답변을 붙여 넣거나 파일을 가져온 후 미리 보고 적용할 수 있습니다. 기존 캐릭터를 수정하거나 그룹에 이름을 붙여 저장할 수도 있습니다.

[Latest](https://github.com/2786886095/novelai-image-desktop/releases/latest) · [Release notes](./docs/RELEASE_NOTES.md)

## 빠른 시작

1. 릴리스 페이지에서 운영체제에 맞는 패키지를 받으세요. 일반 사용자는 Node.js 설치나 소스 빌드가 필요하지 않습니다.
2. **설정 → API 설정**에서 앱 안내에 따라 Token을 입력하고 검증하거나 잔액을 새로고침하세요.
3. **생성**에서 사용 가능한 모델과 프롬프트를 선택하고 이미지 크기, 장수, 예상 비용을 확인한 후 생성하세요. 데스크톱 결과는 출력 폴더와 기록에 저장됩니다.

```text
1girl, solo, blue hair, blue eyes, white dress, garden, sunlight, smile
```

처음에는 기본 매개변수로 한 장을 생성한 뒤 선택 서비스를 설정하세요. 표시 언어는 설정에서 변경할 수 있습니다. 사용자 프롬프트, 파일 이름, 대화 내용은 번역하지 않습니다.

## 작업별 도구

| 작업 | 기능 | 안내(중국어) |
| --- | --- | --- |
| 이미지 생성과 수정 | 텍스트·이미지 기반 생성, 캐릭터 프롬프트와 위치 | [생성](./docs/guide/FEATURES.md#generation) |
| 대화로 구상하기 | Tavern AI, 확인 후 생성 또는 자동 생성 | [Tavern](./docs/guide/FEATURES.md#tavern) |
| 연속 장면 만들기 | 만화 생성기, 스토리보드, 후보, 선택 이미지 ZIP 내보내기 | [만화](./docs/guide/FEATURES.md#comic) |
| 캐릭터·분위기 참조 재사용 | 정밀 참조, 분위기 전이, 온라인 목록, 프리셋 | [참조](./docs/guide/FEATURES.md#reference) |
| 프롬프트와 화풍 탐색 | 아이디어, 이미지 분석, 변환, 화풍 실험실, 개인 코덱스 | [프롬프트](./docs/guide/FEATURES.md#prompt) |
| 이미지 매개변수 재사용 | 메타데이터 분석, 갤러리, 호환 설정 가져오기 | [재사용](./docs/guide/FEATURES.md#reuse) |
| 결과 정리 | 기록 그룹, 시드 고정 변형, 이름 변경, ZIP 내보내기 | [관리](./docs/guide/FEATURES.md#manage) |

Tavern, 만화, 참조 프리셋은 서로 다른 작업 흐름입니다. 만화는 컷마다 여러 후보를 생성하고 선택한 최종 이미지만 내보낼 수 있습니다. 참조 효과는 모델과 설정에 따라 달라지며 동일한 결과를 보장하지 않습니다.

Windows 로컬 Artist Detective 작업은 현재 **NAI 4.5 Full만** 지원합니다. 전체 로컬 평가 모델에는 최소 8 GB VRAM이 필요합니다. 경량 모델은 저용량 VRAM 환경용이지만 모든 장치에 적용되는 최소 용량은 검증하지 않았습니다. NovelAI는 클라우드에서 이미지를 생성하고 로컬 CUDA는 화풍을 평가합니다. 유사도 점수는 **재현율이 아닙니다**. 모델과 실행 환경은 앱과 별도로 다운로드합니다.

Windows 로컬 Tavern Agent는 사용자 확인 후 검증된 호환 구성 요소를 설치하며 임의의 공식 최신 버전을 바로 설치하지 않습니다. 사용자가 추가하거나 수정한 플러그인은 보존하지만 모든 타사 플러그인 조합의 호환성을 보장하지 않습니다. [업데이트 및 복구 안내(중국어)](./docs/TAVERN_AGENT_UPDATES.md).

## 미리 보기

아래 기존 스크린샷은 **2026-08-30 / v2.0.1**의 레이아웃 예시이며 현재 모든 기능을 보여 주지는 않습니다. 위 홍보 그림은 실제 기능 스크린샷이 아닙니다.

![라이트 테마 작업 공간: 프롬프트, 캔버스, 기록](./docs/assets/readme/workbench-light.png)

<details><summary>설정 화면</summary>

![외관 및 레이아웃 설정](./docs/assets/readme/settings-light.png)

</details>

## 설치 및 업데이트

버전, 지원 플랫폼, 서명 상태와 업데이트 제한은 [Latest 릴리스 페이지](https://github.com/2786886095/novelai-image-desktop/releases/latest)의 최신 설명을 기준으로 확인하세요. 각 링크에서 첨부 파일 목록을 열고 아래 형식에 맞는 패키지를 선택하세요. [소스 코드(main)](https://github.com/2786886095/novelai-image-desktop/tree/main) · [변경 기록(중국어)](./docs/RELEASE_NOTES.md).

| 플랫폼 | Latest에서 선택할 첨부 파일 | 참고 |
| --- | --- | --- |
| Windows x64 | [설치 EXE(Setup)](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 설치판을 선택하세요. 현재 게시자 코드 서명 완료는 확인되지 않았습니다. |
| Windows x64 | [포터블 EXE](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 포터블 패키지를 받아 수동 교체하세요. |
| macOS Intel / Apple silicon | [Universal DMG](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 현재 Apple 서명·공증 완료는 확인되지 않았습니다. 시스템 안내와 설치 가이드를 확인하세요. |
| macOS Intel / Apple silicon | [Universal ZIP](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 공통 ZIP 패키지를 선택하세요. 서명·공증 상태는 Latest 안내를 확인하세요. |
| Linux x64 | [AppImage](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 이번 검증·지원 기준은 Ubuntu 24.04 LTS(x86_64)이며 실제 결과는 동일 소스의 Latest 증거를 확인하세요. Ubuntu 26.04에서 이미지 런타임 멈춤이 관찰되어 현재 지원하지 않으며 다른 배포판은 미검증입니다. 실행 권한을 부여하고 수동 업데이트하세요. |
| Android | [APK](https://github.com/2786886095/novelai-image-desktop/releases/latest) | Latest 첨부 파일에서 APK를 받아 수동 설치하세요. |
| iOS (추가 패키지) | [미서명 IPA](https://github.com/2786886095/novelai-image-desktop/releases/latest) | 직접 서명해야 하며 일반 iPhone에 바로 설치할 수 없습니다. |

**Latest에서 직접 다운로드하여 수동 설치하세요.** GitHub의 Latest 표시만으로 앱 내 자동 업데이트가 가능하다고 판단할 수 없습니다. 업데이트 목록 제공 여부, 버전 인식과 플랫폼별 업데이트 방식은 해당 릴리스 설명을 확인하세요.

검증 자료, 파일 해시와 실행 기록은 [Latest 페이지](https://github.com/2786886095/novelai-image-desktop/releases/latest)가 제공하는 설명 및 첨부 파일을 확인하고 다운로드한 패키지의 해시와 비교하세요. 모든 기종의 전체 실기 검증이 완료된 것은 아닙니다.

Windows 설치판과 포터블은 `%APPDATA%\novelai-image-desktop\`을 공유합니다. 포터블이라고 **모든 데이터가 실행 파일 옆에 저장되는 것은 아닙니다**. 패키지를 교체하기 전에 설정과 작품을 백업하세요. 데스크톱과 모바일의 기능은 같지 않으며 로컬 화풍 반복 작업은 Windows 전용입니다. [플랫폼 차이](./docs/guide/FEATURES.md#platforms).

## 자주 묻는 질문

- **오픈소스면 무료로 생성할 수 있나요?** 아닙니다. NovelAI 계정, 모델 권한, 사용량이 필요합니다. 실제 Anlas 요금은 서비스가 결정하며 앱 표시 금액은 예상치입니다.
- **기본 생성에도 추가 AI API가 필요한가요?** 아닙니다. NovelAI Token부터 설정하세요. 이미지 분석, 변환, 대화 모델은 설정과 요금이 별도입니다.
- **SD / ComfyUI 메타데이터를 읽으면 모델을 실행하나요?** 아닙니다. 메타데이터 도구는 호환 값만 읽고 재사용합니다. 별도의 데스크톱 로컬 ComfyUI 작업 공간은 실제 환경을 준비하고 연결해야 지원 워크플로를 실행할 수 있으며, NovelAI가 해당 모델을 실행하는 것은 아닙니다.
- **모바일은 기본 생성만 지원하나요?** 아닙니다. Tavern, 만화, 참조, 갤러리, 이미지 분석, 메타데이터 도구도 있습니다. 다만 플랫폼별 기능은 다릅니다.

[연결 및 저장 문제 해결(중국어)](./docs/guide/GETTING_STARTED.md#troubleshooting).

## 데이터 및 연결

- NovelAI와 API로 통신하며 브라우저 자동화나 쿠키 추출을 사용하지 않습니다. 데스크톱 요청은 Electron 메인 프로세스에서 처리하고 인증 정보와 설정은 로컬에 저장합니다.
- 생성 시 프롬프트와 필요한 참조 이미지를 NovelAI로 전송합니다. 선택 AI 기능의 입력은 사용자가 설정한 서비스로 보내며 갤러리, 참조, 태그 서비스는 각 데이터 소스에 연결합니다.
- 메타데이터 분석은 로컬에서 수행하며 Anlas를 소비하지 않습니다. 저장된 참조와 사전의 오프라인 열람은 **오프라인 이미지 생성이 아닙니다**.
- Issue를 제출하기 전에 Token, API Key, 개인 대화, 민감한 이미지를 제거하세요. 업스트림 진단 로그는 원문 언어로 표시될 수 있습니다.

## 개발 및 커뮤니티

데스크톱: Electron + React + TypeScript. 모바일: Flutter.

[빌드 안내(중국어)](./docs/guide/DEVELOPMENT.md) · [기여 안내](./CONTRIBUTING.md) · [타사 고지](./THIRD_PARTY_NOTICES.md) · [MIT 코드 라이선스](./LICENSE)

[문제 신고](https://github.com/2786886095/novelai-image-desktop/issues/new) · [기존 Issue](https://github.com/2786886095/novelai-image-desktop/issues) · QQ 그룹: **921985070**

마스코트는 원신의 푸리나입니다. 홍보 이미지는 비공식 AI 생성 팬아트이며 HoYoverse 또는 NovelAI와의 공식 제휴나 승인을 의미하지 않습니다. 코드의 MIT 라이선스는 타사 캐릭터, 상표, 소재의 권리를 부여하지 않습니다. [시각 자료 기록](./docs/assets/readme/ASSETS.md).
