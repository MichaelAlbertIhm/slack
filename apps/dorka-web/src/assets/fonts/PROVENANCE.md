# Bundled UI fonts

The default UI uses the Noto Sans family (Noto Sans KR for Korean and Latin text).
Code, URLs, model IDs and compact technical labels use Intel One Mono, with Noto Sans KR
fallback for Korean glyphs. Both WOFF2 files are embedded by Vite into offline review CSS.
There is no runtime CDN request. The native source now selects installed Noto Sans KR;
native font bundling and a refreshed executable package are not part of this web change.

- NotoSansKR.woff2: unchanged copy from the local design-review font cache (`docs/t3-review/fonts/NotoSansKR.woff2`).
  The research report/cache is not distributed; the runtime font and its license are bundled here.
  Variable weight 100–900; accompanying license copied as `NotoSansKR-OFL.txt`.
  SHA256 `7a2969c1c4a3ec3ac1dc157fb18f8704443b7b24f74f14b0ddc6f227f568d9fc`.
- IntelOneMono-Regular.woff2: unchanged file from [Intel's official repository](https://github.com/intel/intel-one-mono),
  commit `40cd758a4a4f0178ef22d1f98837734325c4ab07`,
  `fonts/intel-one-mono-woff2/IntelOneMono-Regular.woff2`.
  Regular 400, license `IntelOneMono-OFL.txt` copied from that commit's `OFL.txt`.
  SHA256 `e79690bc3b711d34cebc6a967d9bf9db9e6ad1c4b9a9627323d5130a3d927b64`.

The regular mono font is used at weight 400. Do not imply additional bundled weights
or italic variants. Keep both license files with distributions containing these fonts.

The HTTP build loads a 641-codepoint UI subset of Noto Sans KR first. It is
generated locally from the bundled original by `build-ui-font.py` with
fontTools 4.62.1 and Brotli. It keeps the original variable weights. The full
face is still available for characters outside this subset. Both are shipped
with NotoSansKR-OFL.txt. No user messages or imported records are inputs.
