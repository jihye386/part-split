# 모임 정산 & 미니게임 + 캐릭터 채팅방 + 회의 자막 보드

회식·모임 영수증을 1/N로 나누고, 술 안 마신 사람을 빼고 정산하며, 룰렛·사다리타기·폭탄 돌리기 미니게임과 카톡 공유 링크를 담은 모바일 웹 프로토타입입니다.
같은 저장소에 팀원용 미니 웹앱 두 개가 더 있습니다.

- 정산 & 미니게임: https://jihye386.github.io/part-split/
- 귀여운 캐릭터 채팅방: https://jihye386.github.io/part-split/chat/
- 실시간 회의 자막 보드: https://jihye386.github.io/part-split/meeting/

## 캐릭터 채팅방 (`/chat/`)
설치·가입 없이 링크로 들어와 닉네임과 캐릭터(8종)를 고르면 대화할 수 있는 실시간 채팅 라운지입니다.
- WebRTC P2P(PeerJS)로 기기끼리 직접 연결하고, 같은 브라우저 탭끼리는 BroadcastChannel로도 동기화합니다.
- PeerJS 라이브러리는 CDN 없이 `chat/index.html` 안에 포함되어 있습니다.
- 방 만들기 → `?room=XXXXXX` 초대 링크 복사 → 링크로 들어온 사람은 자동으로 같은 방에 연결됩니다.

모든 페이지는 단일 HTML 파일(정산 앱은 외부 라이브러리 없음, 채팅방은 PeerJS 포함)로 동작합니다.
