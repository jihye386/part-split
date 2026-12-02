# 🐾 픽셀펫챗 (PixelPetChat)

작업표시줄 바로 위, **화면 가로 폭 전체**에 **픽셀 도트 동물 친구들이 떠 있는 데스크톱 채팅 오버레이**입니다.
투명 배경 · 프레임 없는 창이라 엑셀·브라우저·카톡을 쓰는 동안에도 캐릭터들이 화면 아래에 살랑살랑 있습니다.

- 캐릭터를 클릭하거나 `Ctrl + Shift + Space`(`/` 도 됨)를 누르면 **그때만** 작은 입력 도크가 잠깐 열립니다.
- 말풍선이 캐릭터 머리 위에 크게 떠서 **소리 없이도** 대화가 보입니다(청각장애 동료 배려). 새 메시지는 **말풍선 자체의 팝 + 민트색 링 + 반짝임**과 캐릭터의 잔동작으로 알려 주고, **투명 창 테두리에는 아무것도 그리지 않습니다**(네모난 창 깜빡임 없음).
- **평소에는 화면 아래에 입력창이 전혀 없습니다.** 작업표시줄 위에는 픽셀 친구들과 말풍선만 깔끔하게 떠 있습니다.
- 여백은 마우스가 그대로 뒤 창으로 통과합니다(클릭 통과).
- 캐릭터는 80px 크기로 작업표시줄 위를 좌우로(무대 4~96%) 조금씩 걸어 다닙니다.
- 7종 캐릭터 모두 키가 같은 캔버스(32×38 도트, 위쪽 여백 6줄)를 쓰므로 **누가 말해도 말풍선이 같은 높이**에 뜹니다. 토끼·여우의 긴 귀는 점프해도 잘리지 않습니다.
- 입력 도크는 메시지를 보내거나 `Esc`, 바깥 클릭, 다른 앱으로 넘어가면 **자동으로 다시 숨습니다**. 캐릭터/기록/방 패널을 열어 둔 동안에만 남아 있습니다.
- 6자리 코드로 방을 만들고, 코드를 넣으면 친구와 P2P(PeerJS WebRTC)로 연결됩니다. 서버·회원가입 없음.
- 혼자일 때는 봇 친구 **몽글이**가 말을 걸어 줍니다(데모 모드).
- **듀얼 모니터 지원**: 캐릭터 우클릭 `🖥️ 다른 모니터로 옮기기` 또는 트레이 `🖥️ 모니터 옮기기`로 캐릭터를 다른 모니터 작업표시줄 위로 옮깁니다. 고른 모니터는 기억해 다음 실행에도 그 모니터에 뜨고, 모니터를 뽑으면 주 모니터로 돌아갑니다.

## 실행 (개발)

```bash
npm install
npm run vendor   # PeerJS 브라우저 빌드를 renderer/vendor 로 복사
npm run icon     # 트레이 아이콘(assets/icon.png, icon.ico) 생성
npm start        # Electron 실행
```

웹 미리보기(오버레이 기능 없이 UI만): `npm run preview` → http://127.0.0.1:4173

## Windows 포터블 exe 만들기

```bash
npm run dist:win      # dist/PixelPetChat-1.0.0-portable-x64.exe (단일 실행 파일)
```

- Windows에서는 그대로 빌드됩니다.
- Linux/macOS에서 만들 때는 wine이 없으면 `npx electron-builder --win portable --x64 -c.win.signAndEditExecutable=false` 로 빌드하세요. 이 경우 exe 아이콘·버전 정보만 기본값으로 남습니다(동작은 동일).
- 빌드 결과는 설치 없이 실행되는 **포터블 단일 exe** 입니다.

## 조작

| 동작 | 방법 |
| --- | --- |
| 말 걸기(입력창 열기) | 캐릭터 클릭 · `Ctrl+Shift+Space` · `/` · 트레이 메뉴 `입력창 열기` |
| 입력창 닫기 | `Esc` · 바깥 클릭 · 메시지 전송(자동) · 다른 앱으로 전환 |
| 메뉴(캐릭터·기록·방) | 캐릭터 **우클릭** 메뉴 또는 트레이 아이콘 |
| 모니터 옮기기 | 캐릭터 우클릭 `🖥️ 다른 모니터로 옮기기` · 트레이 `🖥️ 모니터 옮기기` |
| 빠른 리액션 | 입력 도크의 👋 😂 👏 🙋 ❤️ ☕ 버튼 |
| 대화 기록 | 입력 도크 `💬 기록` · 캐릭터 우클릭 `💬 대화 기록` (숨겨진 말풍선 다시 보기) |
| 캐릭터 바꾸기 | 입력 도크 `🐾 캐릭터` · 우클릭 메뉴 (고양이·강아지·토끼·곰·병아리·판다·여우) |
| 방 만들기/입장 | 입력 도크 `🚪 방` · 우클릭 `🚪 방 정보` → 6자리 코드 |
| 숨기기/보이기 | 트레이 아이콘 우클릭 메뉴 |
| 종료 | 트레이 메뉴 → 종료 |

## 구조

```
main.js               # 투명·항상 위·클릭 통과 창, 트레이, 전역 단축키, 모니터 선택/이동
preload.js            # contextBridge (petAPI)
renderer/
  index.html          # 오버레이 UI
  styles.css          # 픽셀 감성 스타일, 말풍선/도크/패널
  characters.js       # 32x38 도트 그리드로 동물 7종을 그리는 엔진 (이미지 파일 없음, 위쪽 6줄 여백)
  net.js              # PeerJS 방 연결 + 혼자 데모용 봇
  app.js              # 화면 상태·애니메이션·말풍선·리액션·방 UI
  vendor/peerjs.min.js
scripts/
  make-icon.js        # PNG/ICO 아이콘을 코드로 생성
  serve.js            # 정적 미리보기 서버
assets/icon.png|ico   # make-icon.js가 생성
.github/workflows/build-win.yml  # GitHub Actions 자동 빌드 (아래 안내 참고)
```

## 창 메모 (투명 오버레이)
- Windows에서 창 테두리나 불투명 배경이 잠깐씩 보이지 않도록, 창을 `frame:false · transparent:true · hasShadow:false · thickFrame:false · roundedCorners:false · backgroundColor:'#00000000' · show:false` 로 만들고 `ready-to-show` 뒤에 `showInactive()` 로 띄웁니다.
- `html, body` 는 `background: transparent !important` 로 고정되어 있습니다.

## 네트워크 메모
- 시그널링은 PeerJS 무료 클라우드(`0.peerjs.com`), 미디어 없이 DataChannel만 씁니다.
- STUN만 쓰므로, 회사·학교처럼 막힌 망에서는 연결이 안 될 수 있습니다. 그때는 TURN 서버를 `window.PIXELPET_ICE` 로 넣어 주면 됩니다(renderer/net.js 상단 참고).
- 연결이 안 되면 앱은 조용히 혼자 데모로 돌아갑니다.
