# 차트분석 개발 상태

개발 브랜치의 별도 화면은 `/chart/`에 있다. 기존 차트 복기 노트와 별개다.
사이드바는 기본 숨김이다. `chart/public-key.mjs`가 null이면 사진을 전송하지 않는다.

## 검증

- `npm run build && npm run check`로 번들, 기존 데이터와 신규 차트 테스트를 확인한다.
- `PYTHONPATH=scripts/chart python3 -m unittest discover tests/chart`로 Pillow 기반 가상 차트를 검사한다.
- Playwright 환경에서 `node tests/chart/ui.cjs`로 네 가지 화면 폭, 암호화 요청, 기록 조회와 삭제를 검증한다. 시스템 Chromium은 CHROME 환경 변수로 지정한다. 외부 분석은 모의 응답으로 대체한다.
- [숫자와 방향 판독](https://github.com/ruy911-png/stock-DASHBB/actions/runs/48907659192)과 [일회용 키를 쓴 보고서 왕복](https://github.com/ruy911-png/stock-DASHBB/actions/runs/48908511003)이 통과했다. 후자는 실제 Claude와 Checks API를 사용하고 dispatch 이벤트 파일을 가상으로 생성했다. 재실행은 수동으로만 한다.
- 원본과 개발 브랜치의 기존 6개 화면을 1180·940·600px에서 비교했다. 18개 PNG와 텍스트 잘림 경고가 모두 동일했다.

## 운영 전 확인

1. 소유자가 전송 방식을 선택한다. 현재 구현은 브라우저의 일회용 P-256 키와 서버 공개키로 AES-GCM 암호화를 수행한다. 원본은 Git에 저장하지 않는다. GitHub에 요청과 응답의 암호문, 시각, 실행자 정보가 남을 수 있다. 서버 비밀키가 유출되면 과거 암호문도 위험하다.
2. 이 방식을 채택하면 신뢰할 수 있는 환경에서 Web Crypto ECDH P-256 키 쌍을 생성한다. 비공개 JWK는 저장소 Actions Secret `CHART_PRIVATE_KEY`로만 설정하고 공개 JWK만 `chart/public-key.mjs`의 publicKey에 넣는다. 비공개 키를 로그나 파일, 채팅에 쓰지 않는다.
3. 워크플로는 기본 브랜치 등록이 필요하다. 소유자 계정의 Actions 실행 및 조회, Checks 조회 권한으로 가상 차트를 먼저 dispatch한다. 실행 중 탭을 닫으면 응답을 열 수 없다. Claude 사용량과 Actions 대기 시간은 기존 기능과 공유한다.
4. GitHub 실행기에서 복호화한 축소 이미지를 Claude에 보낸다. 서비스 차원의 보존 정책은 별도다. 사진에는 계좌 정보 등을 포함하지 않는다. 브라우저의 결과 20건은 평문 로컬 저장이다. 공용 기기에서 사용하지 않는다.
5. 사용자 동의를 받은 비식별 실차트 20건으로 가격·지표 누락과 오판, 압축 후 가독성, 호출 시간과 비용을 평가한다. 모르는 정보는 null인지 원본과 대조한다. 메뉴 활성화는 검증 후 별도로 결정한다.
