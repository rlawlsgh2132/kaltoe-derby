# 칼퇴배 경마

가짜 돈으로 하는 브라우저 경마 게임입니다. 혼자 하거나, 초대 링크로 친구들과 같은 경주에 걸 수 있습니다.

## 여는 법

GitHub Pages로 올리면 됩니다. 저장소 Settings → Pages에서 Source를 `Deploy from a branch`, 브랜치를 `main` / `(root)`로 고릅니다. 빌드 과정은 없습니다.

## 파일

- `index.html`: 게임 전체 (화면, 경주 모델, 방 진행)
- `net.js`: 친구와 같이 하기의 통신
- `mqtt.min.js`: [MQTT.js](https://github.com/mqttjs/MQTT.js) 5.10.1 (MIT, `mqtt.LICENSE.md`)

## 같이 하기

방 상태는 무료 공개 MQTT 중계(`broker.emqx.io`, `broker.hivemq.com`)를 거칩니다. 별명과 게임 상태만 오가며 암호화된 비밀 공간이 아니니 별명에 개인정보를 쓰지 마세요. 공개 중계라 가끔 느리거나 멈출 수 있고, 주소는 `net.js`의 `BROKERS`에서 바꿀 수 있습니다.
