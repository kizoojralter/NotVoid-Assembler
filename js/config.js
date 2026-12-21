// Site settings. Edit these after you publish the site.
export const CONFIG = {
  // The address of the published site, ending in "/" (for example "https://yourname.github.io/notvoid-assembler/").
  // Used for KakaoTalk preview images. Empty = worked out from the page address.
  siteUrl: "https://kizoojralter.github.io/NotVoid-Assembler/",
  // Kakao Developers > My Application > App Keys > JavaScript key. Empty = the KakaoTalk button falls back to the
  // phone's share sheet (which also lists KakaoTalk) or copies the link.
  kakaoJsKey: "",
  // The link-preview server (the Cloudflare Worker in worker/), ending in "/", for example
  // "https://notvoid-share.yourname.workers.dev/". Empty = links point straight at the site, with no per-build preview.
  shareBase: "",
};
