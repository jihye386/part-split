# 🐾 픽셀펫챗 (PixelPetChat)

작업표시줄 바로 위, **화면 가로 폭 전체**에 **픽셀 도트 동물 친구들이 떠 있는 데스크톱 채팅 오버레이**입니다.
투명 배경 · 프레임 없는 창이라 엑셀·브라우저·카톡을 쓰는 동안에도 캐릭터들이 화면 아래에 살랑살랑 있습니다.

- 캐릭터를 클릭하거나 `Ctrl + Shift + Space` 를 누르면 바로 말을 걸 수 있어요.
- 말풍선이 캐릭터 머리 위에 크게 떠서 **소리 없이도** 대화가 보입니다(청각장애 동료 배려, 화면 테두리 깜빡 알림).
- 여백은 마우스가 그대로 뒤 창으로 통과합니다(클릭 통과).
- 캐릭터는 80px 크기로 작업표시줄 위를 좌우로(무대 4~96%) 조금씩 걸어 다닙니다.
- 입력창과 `캐릭터`·`기록`·`방` 버튼은 화면 아래 중앙 도크에 모여 있어 작업 화면을 가리지 않습니다.
- 6자리 코드로 방을 만들고, 코드를 넣으면 친구와 P2P(PeerJS WebRTC)로 연결됩니다. 서버·회원가입 없음.
- 혼자일 때는 봇 친구 **몽글이**가 말을 걸어 줍니다(데모 모드).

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
| 말 걸기 | 캐릭터 클릭 · `Ctrl+Shift+Space` · 하단 입력창 |
| 빠른 리액션 | 👋 😂 👏 🙋 ❤️ ☕ 버튼 |
| 대화 기록 | 하단 도크 `💬 기록` (놓친 말풍선 다시 보기) |
| 캐릭터 바꾸기 | 하단 도크 `🐾 캐릭터` (고양이·강아지·토끼·곰·병아리·판다·여우) |
| 방 만들기/입장 | 하단 도크 `🚪 방` → 6자리 코드 |
| 숨기기/보이기 | 트레이 아이콘 우클릭 메뉴 |
| 종료 | 트레이 메뉴 → 종료 |

## 구조

```
main.js               # 투명·항상 위·클릭 통과 창, 트레이, 전역 단축키
preload.js            # contextBridge (petAPI)
renderer/
  index.html          # 오버레이 UI
  styles.css          # 픽셀 감성 스타일, 말풍선/도크/패널
  characters.js       # 32x32 도트 그리드로 동물 7종을 그리는 엔진 (이미지 파일 없음)
  net.js              # PeerJS 방 연결 + 혼자 데모용 봇
  app.js              # 화면 상태·애니메이션·말풍선·리액션·방 UI
  vendor/peerjs.min.js
scripts/
  make-icon.js        # PNG/ICO 아이콘을 코드로 생성
  serve.js            # 정적 미리보기 서버
assets/icon.png|ico   # make-icon.js가 생성
.github/workflows/build-win.yml  # GitHub Actions 자동 빌드 (아래 안내 참고)
```

## 네트워크 메모

- 시그널링은 PeerJS 무료 클라우드(`0.peerjs.com`), 미디어 없이 DataChannel만 씁니다.
- STUN만 쓰므로, 회사·학교처럼 막힌 망에서는 연결이 안 될 수 있습니다. 그때는 TURN 서버를 `window.PIXELPET_ICE` 로 넣어 주면 됩니다(renderer/net.js 상단 참고).
- 연결이 안 되면 앱은 조용히 혼자 데모로 돌아갑니다.
