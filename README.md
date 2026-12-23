# 개발 기록

**블로그: https://kjs83036.github.io/**

개발하고 공부하면서 몰랐던 것을 정리하는 기술 블로그의 저장소입니다. 글 하나에 질문 하나를 두고, 어떤 작업에서 궁금해졌는지와 직접 확인한 결과를 함께 적습니다.

**상태:** 운영 중 (2026년 12월 시작)

## 하는 일

- **글 보관:** 글은 `src/content/posts/`에 Markdown으로, 그림은 그 아래 `images/`에 있습니다.
- **예약 발행:** 발행일이 된 글만 사이트에 나옵니다. 매일 오전 9시(한국 시간)에 다시 빌드하도록 예약돼 있습니다.
- **드라이브 발행:** 드라이브의 발행 폴더에 넣어 둔 글을 발행일에 가져와 커밋하고 배포합니다. [설정과 사용법](docs/drive-publish.md)
- **형식 검사:** 제목이나 발행일 같은 필수 항목이 빠지면 빌드가 실패해 배포되지 않습니다.

사이트는 [Astro](https://astro.build/)로 만들고 [GitHub Actions](.github/workflows/deploy.yml)로 GitHub Pages에 배포합니다.

## 빠른 시작

**요구사항:** Git, Node.js 22.23.4 이상. API 키나 데이터베이스는 필요 없습니다.

```bash
git clone https://github.com/kjs83036/kjs83036.github.io.git
cd kjs83036.github.io
npm ci
npm run dev
```

**성공 확인:** 브라우저에서 `http://localhost:4321/`을 열면 글 목록이 보입니다. 포트를 이미 쓰고 있으면 터미널에 나온 주소로 접속합니다.

## 글 추가하기

`src/content/posts/`에 `2026-12-20-hashing-vs-encryption.md`처럼 날짜와 영문 이름으로 파일을 만듭니다. 파일 이름이 글 주소가 됩니다.

```markdown
---
title: "글 제목"
publishDate: "2026-12-20"
category: "보안"
tags: ["태그"]
sourceIds: ["S-0001"]
summary: "목록에 보일 한 줄 요약"
---

본문
```

`category`를 뺀 다섯 항목은 모두 필수입니다. `category`는 [`src/lib/categories.ts`](src/lib/categories.ts)에 있는 이름 가운데 하나만 적고, 맞는 것이 없으면 줄을 뺍니다. 그러면 전체 목록에만 나옵니다. `sourceIds`는 글의 근거 자료에 붙인 번호이며, 자료 자체는 이 저장소에 없습니다. 정확한 규칙은 [`src/content.config.ts`](src/content.config.ts)에 있습니다.

발행일이 오늘(한국 시간)보다 뒤인 글은 로컬에서도 보이지 않습니다. 다만 저장소가 공개라서 원문은 GitHub에서 볼 수 있습니다.

## 검사

```bash
npm test
```

글을 바꿔 가며 사이트를 실제로 빌드해 예약 발행, 필수 항목 검사, 카테고리, 드라이브 가져오기를 확인합니다. 드라이브는 가짜 서버로 대신합니다. 20건이 모두 통과하면 정상입니다.

## 상태와 도움

- **운영:** [kjs83036](https://github.com/kjs83036) (개인 블로그)
- **질문, 오류 제보:** [GitHub Issues](https://github.com/kjs83036/kjs83036.github.io/issues)
- **라이선스:** 아직 정하지 않았습니다.
