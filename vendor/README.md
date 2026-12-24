# vendor/ — Schematex 번들 (AGPL-3.0-only)

이 폴더의 두 파일은 오픈소스 도표 엔진 **Schematex 1.2.0** 의 `genogram`·`ecomap` 모듈을 브라우저용 IIFE 번들로 묶은 것입니다. 앱은 CDN 없이 이 파일만으로 100% 동작합니다.

| 파일 | 원본 | 크기 |
|---|---|---|
| `schematex.genogram.min.js` | `schematex@1.2.0` → `dist/diagrams/genogram/index.js` (+ 의존 chunk) | 약 100 KB |
| `schematex.ecomap.min.js` | `schematex@1.2.0` → `dist/diagrams/ecomap/index.js` (+ 의존 chunk) | 약 35 KB |

- 패키지: <https://www.npmjs.com/package/schematex> (버전 `1.2.0`, `tarball` integrity `sha512-oaZchLJTQhPy78GGFcNYLJUziqDA3NwoQe5JwZ5MblOe9chHtFbAfyKNbsyM9oxPJBmibqwJOmZgDE/+Fm7zOQ==`)
- 소스 저장소: <https://github.com/SchemaTex/SchemaTex>
- 문서: <https://schematex.js.org>
- 라이선스: **AGPL-3.0-only** — 전문은 저장소 루트의 [`../LICENSE`](../LICENSE) 참고.

## 번들 방법 (재현용)

원본 소스는 수정하지 않았고, 공개 npm 패키지를 esbuild로 묶기만 했습니다.

```js
// entry-genogram.js
import { parseGenogram, layoutGenogram, renderGenogram } from 'schematex/genogram';
globalThis.SchemaTexGenogram = { parseGenogram, layoutGenogram, renderGenogram };

// entry-ecomap.js
import { parseEcomap, layoutEcomap, renderEcomap } from 'schematex/ecomap';
globalThis.SchemaTexEcomap = { parseEcomap, layoutEcomap, renderEcomap };
```

```bash
esbuild entry-genogram.js --bundle --format=iife --minify --legal-comments=inline \
  --banner:js='/*! Schematex 1.2.0 — genogram module. AGPL-3.0-only (see LICENSE). */' \
  --outfile=vendor/schematex.genogram.min.js
esbuild entry-ecomap.js --bundle --format=iife --minify --legal-comments=inline \
  --banner:js='/*! Schematex 1.2.0 — ecomap module. AGPL-3.0-only (see LICENSE). */' \
  --outfile=vendor/schematex.ecomap.min.js
```

## 우리 앱에서의 사용

- `renderer.js` 가 데이터 모델을 Schematex DSL로 만들고 `parseGenogram/layoutGenogram/renderGenogram`, `parseEcomap/layoutEcomap/renderEcomap` 을 호출합니다.
- Schematex가 만든 SVG의 `data-individual-id`, `data-system-id`, `data-from`, `data-to`, `data-relationship-type` 속성을 그대로 이용해 노드·관계선 클릭 편집을 연결합니다.
- 2026·2027 트렌드 색감(Transformative Teal · Warm Coral · Soft Indigo)은 원본 SVG의 기본 스타일 뒤에 앱 테마 CSS를 덧씌워 입힙니다.
- Schematex가 기본으로 그리는 영문 범례(`.schematex-legend`)는 지우고, 한국어 범례를 앱 UI에서 제공합니다.
- 오른쪽 부모만 있는 한부모 가족은 Schematex의 부부선 문법을 그대로 쓰고, 빈 짝(phantom) 노드와 선은 렌더 후 DOM에서 숨겨 한쪽 부모 양육선으로 보이게 했습니다.

## AGPL-3.0 안내

이 앱은 AGPL-3.0에 따른 파생 저작물로, 전체 소스가 공개되어 있습니다:
<https://github.com/phylmh2007-gif/genogram-ecomap>

화면 푸터와 `privacy.html`에도 오픈소스·소스코드 링크와 Schematex(AGPL-3.0) 표기를 넣었습니다.
