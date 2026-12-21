# NotVoid 조립실

NotVoid의 모든 우주선 파츠(몸통 24, 헤드 25, 윙 24, 제네레이터 12)로 우주선을 조립해 보는 웹 페이지입니다.

- 파츠를 고르면 게임과 같은 방식으로 그린 우주선이 바로 바뀝니다.
- 주색·보조색은 몸통·헤드·윙마다 따로(또는 전체를 한 번에) 게임 도색 팔레트 48색이나 원하는 색으로 칠할 수 있습니다.
- 스탯은 게임의 `ShipStats.Calculate`와 같은 식으로 계산합니다. 중량 제한 없이 조립할 수 있고, 한도를 넘으면 경고만 보여 줍니다.
- 파츠 위에 마우스를 올리면 바꿨을 때의 스탯 변화가 보이고, 고른 뒤에는 바꾸기 전과 비교해 보여 줍니다.
- 우주선 이름을 붙여 이미지로 저장하거나 카카오톡, X, Threads, Bluesky, Facebook, Reddit, LINE, Telegram, 휴대폰 공유창으로 보낼 수 있습니다. 디스코드 버튼은 이미지를 복사해 채팅창에 붙여 넣게 합니다. 링크에 조립 상태가 담겨 있어서, 받은 사람이 링크를 열면 같은 우주선이 보입니다.

빌드 도구 없이 바로 열리는 정적 사이트입니다.

## GitHub Pages로 올리기

1. GitHub에서 새 저장소를 만듭니다(예: `notvoid-assembler`, Public).
2. 이 폴더의 파일을 모두 저장소에 올립니다. `index.html`이 저장소 맨 위에 있어야 합니다.
   - 웹에서 올릴 때: 저장소 첫 화면의 **uploading an existing file**을 누르고 폴더 안의 내용을 끌어다 놓습니다.
3. 저장소의 **Settings → Pages**에서 **Source**를 **Deploy from a branch**로, 브랜치를 `main`, 폴더를 `/ (root)`로 정하고 저장합니다.
4. 1~2분 뒤 `https://<GitHub 아이디>.github.io/<저장소 이름>/`에 사이트가 열립니다. 저장소 이름은 대소문자까지 그대로 써야 합니다.

### 올린 뒤 바꿀 것

- `index.html`의 `og:url` 값을 사이트 주소로 바꿉니다. 링크 미리보기 이미지는 일부러 두지 않았습니다. 공유의 중심은 조립 결과 이미지이고, 링크는 글에 텍스트로 붙습니다.
- `js/config.js`의 `siteUrl`에 사이트 주소를 넣습니다(끝에 `/`).

## 카카오톡 공유 켜기 (선택)

키가 없으면 카카오톡 버튼은 휴대폰 공유창을 엽니다(목록에 카카오톡이 있습니다). 공유창이 없는 PC에서는 링크를 복사합니다.
카카오톡 공유 카드를 바로 보내려면:

1. [Kakao Developers](https://developers.kakao.com)에서 애플리케이션을 만듭니다.
2. **앱 설정 → 플랫폼 → Web**에 사이트 도메인(`https://<아이디>.github.io`)을 등록합니다.
3. **앱 키**의 **JavaScript 키**를 `js/config.js`의 `kakaoJsKey`에 넣습니다.

## 게임 데이터가 바뀌었을 때

파츠를 고치거나 새로 만들었으면 `data/parts.json`을 다시 만듭니다.

```
pip install pyyaml
python tools/export_parts.py "C:/UnityProject/VOID/Assets/VOID" data/parts.json
```

이 도구는 파츠 에셋(`Data/Parts`)의 스탯·외곽선·도색 면·특수 능력, `Data` 번역 표의 이름·설명(한국어·영어·일본어·중국어 간체), 도색 팔레트, 비행 기본값(`GameSettings`)을 읽습니다. 일본어·중국어 표에 아직 없는 문장(특수 능력, 도색 이름)은 `tools/extra_text.json`에서 채우고, 게임 표에 들어오면 게임 쪽 문장을 씁니다. 그래도 없으면 영어로 보입니다. 타이틀 로고가 바뀌었으면 `python tools/make_logo.py "C:/UnityProject/VOID/Assets/VOID/Data/View/TitleLogoLook.asset" logo.svg`로 다시 만듭니다.

## 게임과 다른 점

- 주무기·보조무기·모듈·대장간 강화는 빠져 있습니다. 장비 중량에는 제네레이터만 들어갑니다.
- 특수 능력 중 표시되는 스탯을 바꾸는 것은 다이스(에너지 회복 -10%)뿐이라 그것만 계산에 넣었습니다. 나머지는 설명으로만 보여 줍니다.
- 우주선 그림은 게임의 그리기 순서(외곽선 → 도색 면 → 장식선 → 외곽선)를 따르지만, 면 높이에 따른 명암과 재질 질감은 그림자로만 흉내 냈습니다.

## 파일

| 파일 | 내용 |
| --- | --- |
| `index.html`, `css/style.css` | 페이지 |
| `js/render.js` | 파츠를 SVG로 그림 (게임의 `ShipGeometry`·`ShipPainter`를 옮김) |
| `js/stats.js` | 스탯 계산 (게임의 `ShipStats.Calculate`를 옮김) |
| `js/share.js` | 공유 이미지와 공유 버튼 |
| `js/i18n.js` | 한국어·영어·일본어·중국어 간체 문구 |
| `tools/extra_text.json` | 게임 표에 아직 없는 일본어·중국어 특수 능력·도색 이름 |
| `js/config.js` | 사이트 주소, 카카오 키 |
| `js/icons.js` | 공유 버튼 아이콘 ([Simple Icons](https://simpleicons.org), CC0; 각 상표는 해당 회사의 것) |
| `logo.svg` | 게임 타이틀 로고 (`TitleLogoLook`에서 만듦) |
| `data/parts.json` | 게임에서 뽑은 파츠 데이터 |
| `fonts/` | Pretendard 글꼴 (SIL Open Font License, `fonts/OFL.txt`) |
| `tools/` | 데이터·미리보기 이미지를 만드는 도구 |

## 링크 미리보기 서버 (`worker/`)

공유 링크를 SNS에 붙였을 때 그 기체의 결과 이미지가 미리보기로 뜨게 하는 Cloudflare Worker입니다(무료 요금제로 동작).

- 공유할 때 사이트가 만든 결과 이미지(1200×675 JPEG)를 서버에 올리고, 서버는 그 링크의 미리보기로 그 이미지를 보여 줍니다. 사람이 링크를 누르면 조립 사이트의 같은 세팅으로 넘어갑니다.
- 서버는 이 사이트 주소에서 온, 크기가 정확히 맞는 JPEG만 받습니다. 같은 기체 링크의 이미지는 덮어쓰지 않고, 1년 뒤 지워집니다.
- 배포: Cloudflare 대시보드 > Workers & Pages > 만들기 > 저장소 가져오기에서 이 저장소를 고르고, 루트 디렉터리를 `worker`로 둡니다. 이후 저장소에 올리면 자동으로 다시 배포됩니다.
- 배포 뒤 `js/config.js`의 `shareBase`에 Worker 주소(끝에 `/`)를 넣으면 공유 링크가 미리보기 서버를 거칩니다. 비워 두면 예전처럼 사이트로 바로 갑니다.
