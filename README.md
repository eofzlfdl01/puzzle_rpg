# 그림자 서약 (가제)

다크 판타지 3매치 퍼즐 RPG. Phaser 3 + TypeScript + Vite.

## 실행

```bash
npm install        # 처음 한 번
npm run dev        # PC 브라우저: http://localhost:5173
npm run host       # 같은 와이파이의 아이폰에서 접속 (터미널에 나오는 Network 주소)
npm test           # 단위 테스트
npm run build      # 배포용 빌드 (dist/)
```

밸런스 시뮬레이션 (AI끼리 300판):

```bash
$env:VITE_SIM=1; npx vitest run tests/balance.sim.test.ts --silent=false
```

## 폴더 구조

| 경로 | 내용 |
|---|---|
| `src/core/` | 게임 규칙 (Phaser 없음, 테스트 대상): 보드·매치·연쇄·합체 줄·전투·AI |
| `src/data/` | **밸런스 수치 JSON** — 여기만 고쳐서 조정 |
| `src/view/` | Phaser 화면: 씬, 보드, 합체 줄, 체력바, 캐릭터, 연출 |
| `src/input/` | 수의 출처 (로컬 입력 / AI / 나중에 원격) |
| `src/assets/manifest.json` | 모든 이미지·사운드 목록 |
| `src/assets/files/` | 실제 이미지·사운드를 넣는 곳 |
| `tests/` | 단위 테스트 |

## 이미지·사운드 교체

`src/assets/manifest.json`의 `file` 경로대로 `src/assets/files/` 아래에 파일을 넣으면
코드로 그린 임시 그래픽/사운드 대신 그 파일이 쓰입니다.
예: `src/assets/files/images/block_sword.png`, `src/assets/files/sounds/hit.mp3`

## 밸런스 JSON

- `balance.json` — 터지는 모양, 새 블록 연쇄 억제율, 합체 배율, 방어 상수, 마법 방어 무시율, 추가 턴 조건, 제한 시간, 스테이지 규칙
- `blocks.json` — 블록별 효과·위력·단계 이름 (해골 위력 = 게이지 충전량)
- `hero.json` — 주인공 기본 능력치와 필살기
- `monsters.json` — 몬스터 능력치, 필살기, AI 실수 확률
- `ultimates.json` — 필살기 효과 (목걸이 6종 포함)
- `chapters/ch1.json` — 1챕터 10스테이지 (몬스터 연전, 능력치 배율, 아이템 레벨, 제한 시간, 보스, 정예 확률)
- `loot.json` — 드랍 확률, 등급 비중, 골드, 정예·보스 보상 (주문서)
- `enhance.json` — 강화 확률표(성공/하락/파괴), 비용, 강화당 능력치 증가, 파괴 시 반환, 아우라 단계
- `shop.json` — 판매·분해 가격, 상점 가격, 물약, 야영지·비밀상점 목록, 비밀상점 확률, 가방 확장
- `items/bases.json` — 아이템 기본형 (부위, 무기 종류, 기본 능력치)
- `items/affixes.json` — 랜덤 옵션 40종 (범위, 붙는 부위, 나올 확률)
- `items/uniques.json`, `items/sets.json` — 유니크 고유 효과, 세트 효과

## GitHub Pages 배포 (아이폰 테스트용)

1. GitHub에서 새 저장소 생성
2. 이 폴더에서:
   ```bash
   git init
   git add .
   git commit -m "first"
   git branch -M main
   git remote add origin https://github.com/<아이디>/<저장소>.git
   git push -u origin main
   ```
3. 저장소 Settings → Pages → Source를 **GitHub Actions**로
4. push할 때마다 자동 배포 → `https://<아이디>.github.io/<저장소>/`
5. 아이폰 사파리로 열고 공유 → **홈 화면에 추가**
