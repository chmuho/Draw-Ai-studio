const state = {
  mode: "realistic",
  primaryImage: "",
  poseImage: ""
};

const modeTitles = {
  realistic: "2D/사진 실사화",
  figure: "캐릭터 피규어화",
  pose: "사진 + 포즈 합성",
  cinematic3d: "입체적 3D 렌더",
  turnaround: "멀티뷰 턴어라운드",
  model3d: "3D 모델 제작용 시트"
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const elements = {
  modeGrid: $("#modeGrid"),
  modeTitle: $("#modeTitle"),
  primaryImage: $("#primaryImage"),
  poseImage: $("#poseImage"),
  primaryPreview: $("#primaryPreview"),
  posePreview: $("#posePreview"),
  prompt: $("#prompt"),
  style: $("#style"),
  size: $("#size"),
  realism: $("#realism"),
  fidelity: $("#fidelity"),
  realismValue: $("#realismValue"),
  fidelityValue: $("#fidelityValue"),
  generateBtn: $("#generateBtn"),
  status: $("#status"),
  resultFrame: $("#resultFrame"),
  resultImage: $("#resultImage"),
  promptOutput: $("#promptOutput"),
  copyPrompt: $("#copyPrompt")
};

function setStatus(text, tone = "idle") {
  elements.status.textContent = text;
  elements.status.style.color = tone === "error" ? "var(--danger)" : tone === "done" ? "var(--accent-2)" : "var(--muted)";
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("이미지를 읽지 못했습니다."));
    reader.readAsDataURL(file);
  });
}

async function handleImageInput(input, preview, key) {
  const file = input.files?.[0];
  if (!file) return;

  const dataUrl = await readFileAsDataUrl(file);
  state[key] = dataUrl;
  preview.src = dataUrl;
  preview.parentElement.classList.add("has-image");
}

function collectPayload() {
  return {
    mode: state.mode,
    primaryImage: state.primaryImage,
    poseImage: state.poseImage,
    prompt: elements.prompt.value,
    style: elements.style.value,
    size: elements.size.value,
    realism: elements.realism.value,
    fidelity: elements.fidelity.value,
    quality: "medium",
    output: state.mode === "model3d" ? "blueprint" : "image"
  };
}

function validate(payload) {
  if (!payload.primaryImage && payload.mode !== "realistic") {
    return "대상 이미지를 먼저 업로드해 주세요.";
  }

  if (payload.mode === "pose" && !payload.poseImage) {
    return "포즈 합성은 포즈 이미지가 하나 더 필요합니다.";
  }

  return "";
}

async function generate() {
  const payload = collectPayload();
  const problem = validate(payload);

  if (problem) {
    setStatus(problem, "error");
    return;
  }

  elements.generateBtn.disabled = true;
  elements.generateBtn.textContent = "생성 중...";
  setStatus("생성 중");

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.message || "생성에 실패했습니다.");
    }

    elements.promptOutput.textContent = result.prompt || "지시문 없음";

    if (result.image) {
      elements.resultImage.src = result.image;
      elements.resultFrame.classList.add("has-result");
      setStatus("완료", "done");
    } else {
      elements.resultFrame.classList.remove("has-result");
      setStatus(result.demo ? "미리보기" : "완료", result.demo ? "idle" : "done");
    }
  } catch (error) {
    setStatus(error.message, "error");
  } finally {
    elements.generateBtn.disabled = false;
    elements.generateBtn.textContent = "생성하기";
  }
}

elements.modeGrid.addEventListener("click", (event) => {
  const button = event.target.closest(".mode");
  if (!button) return;

  state.mode = button.dataset.mode;
  $$(".mode").forEach((mode) => mode.classList.toggle("active", mode === button));
  elements.modeTitle.textContent = modeTitles[state.mode];
});

elements.primaryImage.addEventListener("change", () => {
  handleImageInput(elements.primaryImage, elements.primaryPreview, "primaryImage");
});

elements.poseImage.addEventListener("change", () => {
  handleImageInput(elements.poseImage, elements.posePreview, "poseImage");
});

elements.realism.addEventListener("input", () => {
  elements.realismValue.textContent = elements.realism.value;
});

elements.fidelity.addEventListener("input", () => {
  elements.fidelityValue.textContent = elements.fidelity.value;
});

elements.generateBtn.addEventListener("click", generate);

elements.copyPrompt.addEventListener("click", async () => {
  await navigator.clipboard.writeText(elements.promptOutput.textContent);
  elements.copyPrompt.textContent = "복사됨";
  setTimeout(() => {
    elements.copyPrompt.textContent = "복사";
  }, 1200);
});
