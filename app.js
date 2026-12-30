const OFFICIAL_BASE = "https://www.pokemon-card.com";

// よく使うHTML要素をまとめて取得
const $ = (id) => document.getElementById(id);
const deckForm = $("deck-form");
const codeInput = $("deck-code-input");
const clearBtn = $("clear-btn");
const loadBtn = $("load-btn");
const demoBtn = $("demo-btn");
const loadingBox = $("loading-box");
const loadingDetail = $("loading-detail");
const errorBox = $("error-box");
const errorTitle = $("error-title");
const errorMessage = $("error-message");
const resultSection = $("result-section");
const displayCode = $("display-code");
const uniqueCountEl = $("unique-count");
const totalCountEl = $("total-count");
const cardsGrid = $("cards-grid");
const modeGroupedBtn = $("mode-grouped-btn");
const modeExpandedBtn = $("mode-expanded-btn");
const statusDot = $("status-dot");
const statusText = $("status-text");

// モーダル要素
const modal = $("modal");
const closeModalBtn = $("close-modal-btn");
const modalTitle = $("modal-title");
const modalImg = $("modal-img");
const modalId = $("modal-id");
const modalCount = $("modal-count");
const modalUrl = $("modal-url");

// 現在のデッキデータと表示モード（"grouped" = まとめて表示 / "expanded" = 全枚数展開）
let currentCards = [];
let viewMode = "grouped";

// 右上のステータス表示を更新する関数
function setStatus(state, text) {
  statusText.textContent = text;
  statusDot.className = "dot";
  if (state === "loading") statusDot.classList.add("is-loading");
  if (state === "error") statusDot.classList.add("is-error");
}

// タイムアウト付きで fetch する関数（いつまでも待たないようにする）
async function fetchWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// 公開プロキシ経由で公式デッキページのHTMLを取得する関数
async function fetchDeckHtml(deckCode) {
  const cleanCode = deckCode.replace(/[^a-zA-Z0-9-]/g, "");
  const targetUrl = `${OFFICIAL_BASE}/deck/confirm.html/deckID/${cleanCode}/`;

  const proxies = [
    {
      name: "CodeTabs",
      url: `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
      read: (res) => res.text()
    },
    {
      name: "AllOrigins",
      url: `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
      read: (res) => res.text()
    },
    {
      name: "CorsProxy",
      url: `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
      read: (res) => res.text()
    }
  ];

  for (const proxy of proxies) {
    loadingDetail.textContent = `${proxy.name} 経由で取得中...`;
    try {
      const res = await fetchWithTimeout(proxy.url);
      if (!res.ok) continue;
      const html = await proxy.read(res);
      if (html && (html.includes("PCGDECK") || html.includes("deck_pke"))) {
        return html;
      }
    } catch {
      // 失敗したら次のプロキシを試す
    }
  }

  throw new Error(
    "デッキデータを取得できませんでした。コードが正しいか確認するか、「デモデータ表示」をお試しください。"
  );
}

// 取得したHTMLからカード名・画像URL・枚数を取り出す関数
function parseDeckHtml(html) {
  const names = {};
  const picts = {};
  const counts = {};

  // カード名と画像パスを正規表現で抽出
  for (const m of html.matchAll(/PCGDECK\.searchItemName\[(\d+)\]\s*=\s*["']([^"']+)["']/g)) {
    names[m[1]] = m[2];
  }
  for (const m of html.matchAll(/PCGDECK\.searchItemCardPict\[(\d+)\]\s*=\s*["']([^"']+)["']/g)) {
    picts[m[1]] = m[2];
  }

  // hidden input から枚数を集計
  const doc = new DOMParser().parseFromString(html, "text/html");
  const fields = ["deck_pke", "deck_gds", "deck_tool", "deck_sup", "deck_sta", "deck_ene", "deck_tech", "deck_ajs"];

  for (const name of fields) {
    const val = doc.querySelector(`input[name="${name}"]`)?.value || "";
    if (!val) continue;
    for (const item of val.split("-")) {
      const [id, num] = item.split("_");
      if (id) {
        counts[id] = (counts[id] || 0) + (parseInt(num, 10) || 1);
      }
    }
  }

  const ids = Object.keys(counts).length > 0 ? Object.keys(counts) : Object.keys(picts);

  const cards = ids
    .map((id) => {
      const rawPict = picts[id] || "";
      const imageUrl = rawPict.startsWith("http")
        ? rawPict
        : rawPict
          ? `${OFFICIAL_BASE}${rawPict.startsWith("/") ? "" : "/"}${rawPict}`
          : "";
      return {
        id,
        name: names[id] || `カードID: ${id}`,
        count: counts[id] || 1,
        imageUrl
      };
    })
    .filter((card) => card.imageUrl);

  if (cards.length === 0) {
    throw new Error("カード情報が見つかりませんでした（非公開または存在しないコードの可能性があります）。");
  }

  return cards;
}

// カード一覧を画面に描画する関数
function renderCards() {
  cardsGrid.textContent = "";

  if (currentCards.length === 0) {
    resultSection.classList.add("is-hidden");
    return;
  }

  const total = currentCards.reduce((sum, c) => sum + c.count, 0);
  uniqueCountEl.textContent = currentCards.length;
  totalCountEl.textContent = total;

  // まとめて表示か、全枚数展開かに合わせて配列を作る
  const list = [];
  for (const card of currentCards) {
    const repeat = viewMode === "expanded" ? card.count : 1;
    for (let i = 0; i < repeat; i++) {
      list.push(card);
    }
  }

  const fragment = document.createDocumentFragment();

  for (const card of list) {
    const tile = document.createElement("div");
    tile.className = "card-tile";

    const imgWrap = document.createElement("div");
    imgWrap.className = "card-img-wrap";

    const img = document.createElement("img");
    img.src = card.imageUrl;
    img.alt = card.name;
    img.loading = "lazy";
    img.addEventListener("error", () => {
      img.src = `https://placehold.co/300x418/e2e8f0/475569?text=${encodeURIComponent(card.name)}`;
    }, { once: true });

    imgWrap.appendChild(img);

    if (viewMode === "grouped") {
      const badge = document.createElement("span");
      badge.className = "card-badge";
      badge.textContent = `×${card.count}`;
      imgWrap.appendChild(badge);
    }

    const info = document.createElement("div");
    info.className = "card-info";

    const nameEl = document.createElement("p");
    nameEl.className = "card-name";
    nameEl.textContent = card.name;
    nameEl.title = card.name;

    const idEl = document.createElement("span");
    idEl.className = "card-id mono";
    idEl.textContent = `#${card.id}`;

    info.append(nameEl, idEl);
    tile.append(imgWrap, info);
    tile.addEventListener("click", () => openModal(card));
    fragment.appendChild(tile);
  }

  cardsGrid.appendChild(fragment);
  resultSection.classList.remove("is-hidden");
}

// 拡大モーダルを開く・閉じる
function openModal(card) {
  modalTitle.textContent = card.name;
  modalImg.src = card.imageUrl;
  modalId.textContent = card.id;
  modalCount.textContent = `${card.count} 枚`;
  modalUrl.textContent = card.imageUrl;
  modalUrl.href = card.imageUrl;
  modal.classList.remove("is-hidden");
}

function closeModal() {
  modal.classList.add("is-hidden");
}

function showError(title, msg) {
  errorTitle.textContent = title;
  errorMessage.textContent = msg;
  errorBox.classList.remove("is-hidden");
}

// デッキ読み込みのメイン処理
async function loadDeck(rawCode) {
  const code = rawCode.trim();
  if (!code) return;

  errorBox.classList.add("is-hidden");
  resultSection.classList.add("is-hidden");
  loadingBox.classList.remove("is-hidden");
  loadBtn.disabled = true;
  setStatus("loading", "取得中...");

  try {
    const html = await fetchDeckHtml(code);
    currentCards = parseDeckHtml(html);
    displayCode.textContent = code;
    renderCards();
    setStatus("ok", `${currentCards.length}種 / ${currentCards.reduce((s, c) => s + c.count, 0)}枚`);
  } catch (err) {
    setStatus("error", "取得エラー");
    showError("読み込みに失敗しました", err.message);
  } finally {
    loadingBox.classList.add("is-hidden");
    loadBtn.disabled = false;
  }
}

// 通信なしでもすぐ試せるデモデータ
function showDemoDeck() {
  errorBox.classList.add("is-hidden");
  const demoCode = "DEMO-SAMPLE";
  codeInput.value = demoCode;
  clearBtn.classList.remove("is-hidden");

  currentCards = [
    {
      id: "45201",
      name: "リザードンex",
      count: 3,
      imageUrl: "https://www.pokemon-card.com/assets/images/card_images/large/SV3/043934_P_RIZARDONEX.jpg"
    },
    {
      id: "45200",
      name: "ヒトカゲ",
      count: 4,
      imageUrl: "https://www.pokemon-card.com/assets/images/card_images/large/SV3/043932_P_HITOKAGE.jpg"
    },
    {
      id: "45235",
      name: "ピジョットex",
      count: 2,
      imageUrl: "https://www.pokemon-card.com/assets/images/card_images/large/SV3/044006_P_PIJOTTOEX.jpg"
    },
    {
      id: "44901",
      name: "なかよしポフィン",
      count: 4,
      imageUrl: "https://www.pokemon-card.com/assets/images/card_images/large/SV5K/045158_T_NAKAYOSHIPOFIN.jpg"
    },
    {
      id: "44920",
      name: "ナンジャモ",
      count: 4,
      imageUrl: "https://www.pokemon-card.com/assets/images/card_images/large/SV2D/043381_T_NANJAMO.jpg"
    }
  ];

  displayCode.textContent = demoCode;
  setStatus("ok", "デモ表示中");
  renderCards();
}

// イベント登録
deckForm.addEventListener("submit", (e) => {
  e.preventDefault();
  loadDeck(codeInput.value);
});

codeInput.addEventListener("input", () => {
  clearBtn.classList.toggle("is-hidden", codeInput.value.length === 0);
});

clearBtn.addEventListener("click", () => {
  codeInput.value = "";
  clearBtn.classList.add("is-hidden");
  codeInput.focus();
});

document.querySelectorAll(".sample-btn[data-sample]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const code = btn.dataset.sample;
    codeInput.value = code;
    clearBtn.classList.remove("is-hidden");
    loadDeck(code);
  });
});

demoBtn.addEventListener("click", showDemoDeck);

modeGroupedBtn.addEventListener("click", () => {
  viewMode = "grouped";
  modeGroupedBtn.classList.add("is-active");
  modeExpandedBtn.classList.remove("is-active");
  renderCards();
});

modeExpandedBtn.addEventListener("click", () => {
  viewMode = "expanded";
  modeExpandedBtn.classList.add("is-active");
  modeGroupedBtn.classList.remove("is-active");
  renderCards();
});

closeModalBtn.addEventListener("click", closeModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});