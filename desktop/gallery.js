const $ = (id) => document.getElementById(id);
const examples = Array.from(document.querySelectorAll("article"));
const picked = new Set();
const reset = $("reset"),
  query = $("query"),
  category = $("category"),
  attribute = $("attribute"),
  empty = $("empty"),
  pair = $("pair");
const popup = document.querySelector("dialog"),
  display = $("display");
function inspect(cards) {
  $("inspect").textContent = cards.length === 2 ? "두 간판 비교" : "간판 자세히 보기";
  display.replaceChildren();
  for (const card of cards) {
    const group = document.createElement("section");
    const photo = card.querySelector(".photo").cloneNode(true);
    const title = document.createElement("h3");
    title.textContent = card.dataset.name;
    group.append(
      title,
      card.querySelector(".meta").cloneNode(true),
      photo,
      ...Array.from(card.querySelector(".detail").children, (v) => v.cloneNode(true))
    );
    display.append(group);
  }
  popup.showModal();
  popup.scrollTop = 0;
}
function state() {
  for (const card of examples) {
    const button = card.querySelector(".pick");
    button.setAttribute("aria-pressed", String(picked.has(card)));
    button.disabled = picked.size === 2 && !picked.has(card);
  }
  empty.hidden = !picked.size;
  pair.disabled = picked.size !== 2;
  pair.textContent = picked.size ? "비교하기 (" + picked.size + "/2)" : "두 간판 비교";
}
function filter() {
  const term = query.value.normalize("NFC").toLowerCase().trim();
  let count = 0;
  for (const item of examples) {
    const d = item.dataset;
    item.hidden =
      (category.value && category.value !== d.category) ||
      (attribute.value && !d.tags.split("|").includes(attribute.value)) ||
      ![d.name, d.category, d.tags].join(" ").normalize("NFC").toLowerCase().includes(term);
    if (!item.hidden) count++;
  }
  $("count").textContent = count ? count + "건" : "검색 결과가 없습니다";
}
function clearFilters() {
  query.value = category.value = attribute.value = "";
  filter();
}
for (const c of examples) {
  c.querySelector(".open").onclick = () => inspect([c]);
  c.querySelector(".pick").onclick = () => {
    if (picked.has(c)) picked.delete(c);
    else if (picked.size < 2) picked.add(c);
    state();
  };
}
query.oninput = filter;
category.onchange = attribute.onchange = filter;
reset.onclick = () => {
  clearFilters();
  picked.clear();
  state();
  query.focus();
};
pair.onclick = () => {
  if (picked.size === 2) inspect([...picked]);
};
empty.onclick = () => {
  picked.clear();
  state();
  query.focus();
};
$("done").onclick = () => popup.close();
$("showBounds").onchange = () => {
  display.classList.toggle("bounds", $("showBounds").checked);
};
$("walls").onclick = () => {
  query.value = "";
  category.value = "치과";
  attribute.value = "벽면 간판";
  filter();
};
popup.onclose = () => display.replaceChildren();
